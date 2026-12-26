// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Move } from "../src/index.js";
import { playRegicide } from "./regicidePlayer.js";

type PinnedGame = { seats: number; seed: number; moves: Move[] };
const fixtures = JSON.parse(readFileSync(
  // @ts-expect-error The engine tsconfig does not include Node's ambient types.
  new URL("./fixtures/regicide-games.json", import.meta.url), "utf8",
)) as { win2: PinnedGame };

it("replays the pinned two-seat win", () => {
  const game = playRegicide(2, fixtures.win2.seed);
  expect(game.moves).toEqual(fixtures.win2.moves);
  expect(game.state.endReason).toBe("Victory");
}, 60_000);
