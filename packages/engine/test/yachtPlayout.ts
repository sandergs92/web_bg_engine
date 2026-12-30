// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { expect } from "vitest";

import {
  apply,
  createGenerator,
  initializeGame,
  possibleMoves,
  randomInteger,
  randomSelection,
} from "../src/index.js";
import type { DerivedValuesMode, GameState, Project } from "../src/index.js";
import { expectedSeat } from "./yachtHeuristics.js";
import { makeSeats } from "./yachtFixtures.js";

const sample = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/yacht.json", import.meta.url),
    "utf8",
  ),
) as Project;
const layoutId = sample.layouts[0]!.id;

/** Play random legal choices, retrying any refused offered choice. */
export function randomPlayout(seats: number, seed: number, values: DerivedValuesMode): GameState {
  let state = initializeGame(sample, layoutId, makeSeats(seats), seed).state;
  let random = createGenerator(seed);
  for (let ply = 0; ply < 1000 && state.status !== "ended"; ply += 1) {
    const actor = expectedSeat(state);
    const offered = possibleMoves(state, actor);
    let advanced = false;
    while (offered.length > 0) {
      const choice = randomInteger(random, 0, offered.length - 1);
      const selected = randomSelection(offered[choice.value]!, choice.state);
      random = selected.state;
      const result = apply(state, selected.move, { values });
      if (
        result.events.some(
          (event) => event.type === "move.rejected" || event.type === "move.cancelled",
        )
      ) {
        offered.splice(choice.value, 1);
        continue;
      }
      state = result.state;
      advanced = true;
      break;
    }
    if (!advanced && state.status !== "ended") {
      throw new Error(`No move left for ${actor}; a refused offered move was not retried.`);
    }
  }
  expect(state.status).toBe("ended");
  return state;
}
