// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import process from "node:process";
import { afterAll, describe, expect, it } from "vitest";

import { initializeGame, setImmutabilityGuard, valuesRulesNotice } from "../src/index.js";
import type { Project } from "../src/index.js";
import { makeSeats, randomPlayoutFrom } from "./hexFixtures.js";

declare const performance: { now(): number };
declare const console: { info(...values: unknown[]): void };

const sample = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/hex.json", import.meta.url),
    "utf8",
  ),
) as Project;
const count = Number(process.env.HEX_PLAYOUT_COUNT ?? "10");
if (!Number.isSafeInteger(count) || count < 1) {
  throw new Error("HEX_PLAYOUT_COUNT must be a positive whole number.");
}

// Disable before any game is initialized; guarded scenarios freeze shared rule data.
setImmutabilityGuard(false);
afterAll(() => setImmutabilityGuard(true));

describe("4.3 Hex random playouts", () => {
  it("ends with one winner on both boards and reports steps per second", () => {
    expect(valuesRulesNotice(sample).has("winningChainPieces")).toBe(false);
    for (const size of [7, 11]) {
      const layout = sample.layouts.find((candidate) => candidate.name === `${size} by ${size}`);
      if (layout === undefined) throw new Error(`Missing Hex layout ${size}.`);
      let steps = 0;
      let elapsed = 0;
      for (let seed = 1; seed <= count; seed += 1) {
        const initial = initializeGame(sample, layout.id, makeSeats(), seed);
        const started = performance.now();
        const result = randomPlayoutFrom(initial.state, seed, size * size + 2);
        elapsed += performance.now() - started;
        steps += result.steps;
        expect(
          Object.values(result.state.results ?? {}).filter((entry) => entry === "win"),
        ).toHaveLength(1);
      }
      console.info(
        `Hex ${size}x${size}: ${count} playouts, ${steps} steps in ` +
          `${elapsed.toFixed(1)} ms, ${((steps * 1000) / elapsed).toFixed(0)} steps/s`,
      );
    }
  }, 120000);
});
