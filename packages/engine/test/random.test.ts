import { describe, expect, it } from "vitest";

import {
  createGenerator,
  nextRandom,
  nextUInt32,
  randomInteger,
  shuffle,
} from "../src/random.js";
import type { GeneratorState } from "../src/types.js";

function randomSequence(seed: number, count: number): number[] {
  let state = createGenerator(seed);
  const values: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const step = nextRandom(state);
    values.push(step.value);
    state = step.state;
  }
  return values;
}

function throughJson(state: GeneratorState): GeneratorState {
  return JSON.parse(JSON.stringify(state)) as GeneratorState;
}

describe("seeded generator", () => {
  it("reproduces a sequence for the same seed", () => {
    expect(randomSequence(12345, 12)).toEqual(randomSequence(12345, 12));
  });

  it("advances explicit state without mutating the input", () => {
    const initial = createGenerator(7);
    const step = nextRandom(initial);

    expect(initial).toEqual({
      algorithm: "mulberry32",
      seed: 7,
      state: 7,
    });
    expect(step.state).not.toBe(initial);
    expect(step.state.algorithm).toBe("mulberry32");
    expect(step.state.seed).toBe(7);
    expect(step.state.state).not.toBe(initial.state);
    expect(step.value).toBeGreaterThanOrEqual(0);
    expect(step.value).toBeLessThan(1);
  });

  it("reproduces values after a JSON round-trip", () => {
    let original = createGenerator(99);
    let restored = throughJson(original);

    for (let index = 0; index < 8; index += 1) {
      const originalStep = nextRandom(original);
      const restoredStep = nextRandom(restored);
      expect(restoredStep).toEqual(originalStep);
      original = originalStep.state;
      restored = throughJson(originalStep.state);
    }
  });

  it("diverges for different seeds", () => {
    expect(randomSequence(1, 12)).not.toEqual(randomSequence(2, 12));
  });

  it("supports deterministic inclusive integers and shuffles", () => {
    const initial = createGenerator(42);
    const integerStep = randomInteger(initial, 1, 6);
    expect(integerStep.value).toBeGreaterThanOrEqual(1);
    expect(integerStep.value).toBeLessThanOrEqual(6);
    expect(randomInteger(throughJson(initial), 1, 6)).toEqual(integerStep);

    const items = ["a", "b", "c", "d", "e"];
    const shuffled = shuffle(items, initial);
    expect(items).toEqual(["a", "b", "c", "d", "e"]);
    expect([...shuffled.items].sort()).toEqual(items);
    expect(shuffle(items, throughJson(initial))).toEqual(shuffled);
  });

  it("handles the full unsigned 32-bit range", () => {
    const initial = createGenerator(42);
    const word = nextUInt32(initial);

    expect(randomInteger(initial, 0, 0xffffffff)).toEqual({
      state: word.state,
      value: word.value,
    });
  });

  it("keeps inclusive bounds for a single-value range", () => {
    const initial = createGenerator(9);
    const word = nextUInt32(initial);

    expect(randomInteger(initial, 7, 7)).toEqual({
      state: word.state,
      value: 7,
    });
  });

  it("rejects an out-of-range word and returns the accepted final state", () => {
    const initial = createGenerator(1);
    const first = nextUInt32(initial);
    const second = nextUInt32(first.state);
    const range = 0x80000001;
    const acceptedLimit = 0x100000000 - (0x100000000 % range);

    // This fixed fixture rejects the first draw and accepts the second.
    expect(first.value).toBeGreaterThanOrEqual(acceptedLimit);
    expect(second.value).toBeLessThan(acceptedLimit);

    const result = randomInteger(initial, 0, range - 1);
    expect(result).toEqual({
      state: second.state,
      value: second.value,
    });
    expect(initial.state).toBe(1);
    expect(randomInteger(throughJson(initial), 0, range - 1)).toEqual(result);
  });
});
