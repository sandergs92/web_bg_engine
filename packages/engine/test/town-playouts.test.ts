// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import process from "node:process";
import { afterAll, describe, expect, it } from "vitest";

import { initializeGame, setImmutabilityGuard } from "../src/index.js";
import { layoutId, makeProject, makeSeats, randomPlayoutFrom } from "./townFixtures.js";

declare const performance: { now(): number };
declare const console: { info(...values: unknown[]): void };

const count = Number(process.env.TOWN_PLAYOUT_COUNT ?? "50");
if (!Number.isSafeInteger(count) || count < 1) {
  throw new Error("TOWN_PLAYOUT_COUNT must be a positive whole number.");
}

// Freezing shared rule data makes these long scenarios unnecessarily expensive.
setImmutabilityGuard(false);
afterAll(() => setImmutabilityGuard(true));

describe("Dice town random playouts", () => {
  it("reports speed for 50 playouts at each supported player count", () => {
    for (const players of [2, 3, 4]) {
      let steps = 0;
      let ended = 0;
      let elapsed = 0;
      for (let seed = 1; seed <= count; seed += 1) {
        const initial = initializeGame(makeProject(), layoutId, makeSeats(players), seed);
        const started = performance.now();
        const result = randomPlayoutFrom(initial.state, seed, 2000);
        elapsed += performance.now() - started;
        steps += result.steps;
        if (result.ended) ended += 1;
        for (const seat of result.state.seats) {
          const coins = seat.attributes.find((attribute) => attribute.definitionId === "coins");
          expect(coins?.value).toBeGreaterThanOrEqual(0);
        }
      }
      console.info(
        `Dice town ${players} players: ${count} playouts, ${ended} ended, ` +
          `${steps} steps in ${elapsed.toFixed(1)} ms, ` +
          `${((steps * 1000) / elapsed).toFixed(0)} steps/s`,
      );
    }
  }, 300000);
});
