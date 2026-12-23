import type {
  GeneratorState,
  IntegerStep,
  RandomStep,
  ShuffleStep,
  UInt32Step,
} from "./types.js";

const UINT32_SIZE = 0x100000000;
const MAX_UINT32 = 0xffffffff;
const MULBERRY32_INCREMENT = 0x6d2b79f5;

function checkedSeed(seed: number): number {
  if (!Number.isInteger(seed) || seed < 0 || seed > MAX_UINT32) {
    throw new RangeError("The generator seed must be an unsigned 32-bit integer.");
  }
  // Avoid retaining negative zero, which JSON does not preserve distinctly.
  return seed === 0 ? 0 : seed;
}

/** Advance once and return the raw unsigned 32-bit word. */
export function nextUInt32(state: GeneratorState): UInt32Step {
  const nextState = (state.state + MULBERRY32_INCREMENT) >>> 0;
  let mixed = nextState;
  mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  const word = (mixed ^ (mixed >>> 14)) >>> 0;

  return {
    state: {
      algorithm: state.algorithm,
      seed: state.seed,
      state: nextState,
    },
    value: word,
  };
}

export function createGenerator(seed: number): GeneratorState {
  const normalizedSeed = checkedSeed(seed);
  return {
    algorithm: "mulberry32",
    seed: normalizedSeed,
    state: normalizedSeed,
  };
}

/** Advance once without mutating the supplied generator state. */
export function nextRandom(state: GeneratorState): RandomStep {
  const step = nextUInt32(state);
  return {
    state: step.state,
    value: step.value / UINT32_SIZE,
  };
}

/** Return an inclusive integer in [min, max] and the advanced state. */
export function randomInteger(
  state: GeneratorState,
  min: number,
  max: number,
): IntegerStep {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
    throw new RangeError("Integer bounds must be safe integers with min <= max.");
  }
  const range = max - min + 1;
  if (!Number.isSafeInteger(range) || range > UINT32_SIZE) {
    throw new RangeError("The requested integer range exceeds the generator's range.");
  }

  // Accept only complete cycles of the requested range. Rejected words still
  // advance the generator, and the returned state is after the accepted word.
  const acceptedLimit = UINT32_SIZE - (UINT32_SIZE % range);
  let step = nextUInt32(state);
  while (step.value >= acceptedLimit) {
    step = nextUInt32(step.state);
  }

  return {
    state: step.state,
    value: min + (step.value % range),
  };
}

/** Fisher-Yates shuffle using only the supplied generator state. */
export function shuffle<T>(items: readonly T[], state: GeneratorState): ShuffleStep<T> {
  const result = [...items];
  let currentState = state;

  for (let index = result.length - 1; index > 0; index -= 1) {
    const step = randomInteger(currentState, 0, index);
    currentState = step.state;
    const otherIndex = step.value;
    const value = result[index] as T;
    result[index] = result[otherIndex] as T;
    result[otherIndex] = value;
  }

  return { state: currentState, items: result };
}
