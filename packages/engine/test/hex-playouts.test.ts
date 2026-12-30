import { afterAll, describe, expect, it } from "vitest";

import { setImmutabilityGuard } from "../src/index.js";
import { randomPlayoutFrom, start } from "./hexFixtures.js";

declare const performance: { now(): number };
declare const console: { info(...values: unknown[]): void };

// Disable before any game is initialized; guarded scenarios freeze shared rule data.
setImmutabilityGuard(false);
afterAll(() => setImmutabilityGuard(true));

describe("4.3 Hex random playouts", () => {
  it("4.3 ends with one winner on both boards and reports steps per second", () => {
    for (const size of [7, 11]) {
      let steps = 0;
      let elapsed = 0;
      for (let seed = 1; seed <= 3; seed += 1) {
        const initial = start(size, seed, `board-${size}`);
        const started = performance.now();
        const result = randomPlayoutFrom(initial.state, seed, size * size + 2);
        elapsed += performance.now() - started;
        steps += result.steps;
        expect(Object.values(result.state.results ?? {}).filter((entry) => entry === "win"))
          .toHaveLength(1);
      }
      console.info(
        `Hex ${size}x${size}: ${steps} steps in ${elapsed.toFixed(1)} ms, ` +
        `${(steps * 1000 / elapsed).toFixed(0)} steps/s`,
      );
    }
  }, 120000);
});
