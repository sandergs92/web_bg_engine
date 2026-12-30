// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import {
  apply,
  CollectedReads,
  createGenerator,
  evaluateExpression,
  initializeGame,
  legalMoves,
  possibleMoves,
  randomInteger,
  randomSelection,
  readsPublic,
} from "../src/index.js";
import {
  derivedMemoForState,
  setDerivedMemoEnabled,
} from "../src/derived-memo.js";
import { setComponentIndexEnabled } from "../src/component-index.js";
import { setExpressionCacheEnabled } from "../src/expression-cache.js";
import type {
  GameState,
  Move,
  Project,
  Seat,
} from "../src/types.js";
import {
  layoutId as regicideLayout,
  project as regicideProject,
  seats as regicideSeats,
} from "./regicideFixtures.js";
import { makeSeats as yachtSeats } from "./yachtFixtures.js";
import {
  layoutId as hexLayout,
  makeProject as hexProject,
  makeSeats as hexSeats,
} from "./hex-table.mjs";

function sampleProject(name: string): Project {
  return JSON.parse(readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL(`../../../apps/editor/src/samples/${name}.json`, import.meta.url),
    "utf8",
  )) as Project;
}

const yachtProject = sampleProject("yacht");
const ticTacToeProject = sampleProject("tic-tac-toe");
const ticTacToeSeats: Seat[] = [
  { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
  { id: "s2", kind: "human", displayName: "Player 2", attributes: [] },
];

interface GameSpec {
  project: Project;
  layoutId: string;
  seats: (count: number) => Seat[];
  /** Full legal enumeration is sampled on the slowest uncached board. */
  legalPositions?: number;
}

const specs: Record<string, GameSpec> = {
  "Tic-tac-toe": {
    project: ticTacToeProject,
    layoutId: ticTacToeProject.layouts[0]!.id,
    seats: () => ticTacToeSeats,
  },
  "Regicide 2": {
    project: regicideProject,
    layoutId: regicideLayout,
    seats: regicideSeats,
  },
  "Yacht dice 2": {
    project: yachtProject,
    layoutId: yachtProject.layouts[0]!.id,
    seats: yachtSeats,
  },
  "Hex 7x7": {
    project: hexProject(7, "board-7"),
    layoutId: hexLayout(7, "board-7"),
    seats: hexSeats,
  },
  "Hex 11x11": {
    project: hexProject(11, "board-11"),
    layoutId: hexLayout(11, "board-11"),
    seats: hexSeats,
    legalPositions: 5,
  },
};

function refused(events: readonly { type: string }[]): boolean {
  return events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
}

function offered(state: GameState): Move[] | null {
  const pending = state.pendingDecision;
  if (pending !== null) {
    const moves = possibleMoves(state, pending.seatId);
    if (
      pending.required === false &&
      !moves.some((move) => move.type === "decision.decline")
    ) {
      moves.push({
        id: "decision.decline",
        type: "decision.decline",
        actor: pending.seatId,
        payload: {},
      });
    }
    return moves;
  }
  for (const seat of state.seats) {
    const moves = possibleMoves(state, seat.id);
    if (moves.length > 0) return moves;
  }
  return null;
}

function randomPositions(spec: GameSpec, count: number): GameState[] {
  const positions: GameState[] = [];
  let seed = 41;
  while (positions.length < count) {
    let state = initializeGame(
      spec.project,
      spec.layoutId,
      spec.seats(2),
      seed,
    ).state;
    let random = createGenerator(seed);
    seed += 1;
    for (let ply = 0; ply < 1000 && state.status !== "ended"; ply += 1) {
      const moves = offered(state);
      if (moves === null) break;
      let advanced = false;
      while (moves.length > 0) {
        const choice = randomInteger(random, 0, moves.length - 1);
        random = choice.state;
        const selected = randomSelection(moves[choice.value]!, choice.state);
        random = selected.state;
        const result = apply(state, selected.move, { values: "rules" });
        if (refused(result.events)) {
          moves.splice(choice.value, 1);
          continue;
        }
        positions.push(state);
        state = result.state;
        advanced = true;
        break;
      }
      if (!advanced || positions.length >= count) break;
    }
  }
  return positions;
}

function snapshot(state: GameState, includeLegal: boolean): unknown {
  const values = state.project.derivedValues.flatMap((definition) => {
    const seatIds: Array<string | null> = definition.perSeat === true
      ? state.seats.map((seat) => seat.id)
      : [null];
    return seatIds.map((seatId) => {
      const reads = new CollectedReads();
      let value = null;
      try {
        value = evaluateExpression({
          kind: "derived",
          derivedValueId: definition.id,
          ...(seatId === null ? {} : { seatId: { kind: "literal", value: seatId } }),
        }, { state, reads, derivedMemo: derivedMemoForState(state) }) ?? null;
      } catch {
        value = null;
      }
      return {
        id: definition.id,
        seatId,
        value,
        publicOnly: readsPublic(state, reads),
      };
    });
  });
  return {
    values,
    possible: state.seats.map((seat) => possibleMoves(state, seat.id)),
    ...(includeLegal ? {
      legal: state.seats.map((seat) => legalMoves(state, seat.id)),
    } : {}),
  };
}

function setCaches(enabled: boolean): void {
  setDerivedMemoEnabled(enabled);
  setComponentIndexEnabled(enabled);
  setExpressionCacheEnabled(enabled);
}

function checkPositions(spec: GameSpec): void {
  const positions = randomPositions(spec, 100);
  expect(positions).toHaveLength(100);
  const legalPositions = spec.legalPositions ?? positions.length;
  for (const [index, state] of positions.entries()) {
    const includeLegal = index < legalPositions;
    setCaches(false);
    const expected = snapshot(state, includeLegal);
    setCaches(true);
    const actual = snapshot(state, includeLegal);
    expect(actual, `position ${index}`).toEqual(expected);
  }
}

afterEach(() => setCaches(true));

describe("performance cache equivalence", () => {
  for (const [name, spec] of Object.entries(specs)) {
    it(`matches 100 random ${name} positions`, () => checkPositions(spec), 120_000);
  }
});
