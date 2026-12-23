import { apply } from "./apply.js";
import { initializeGame } from "./state.js";
import type {
  ApplyResult,
  EntityId,
  GameEvent,
  GameState,
  Move,
  Project,
  Seat,
} from "./types.js";

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Compare JSON values without depending on object property order. */
function jsonEquals(first: unknown, second: unknown): boolean {
  if (first === second) return true;
  if (typeof first !== "object" || typeof second !== "object" || first === null || second === null) {
    return false;
  }
  if (Array.isArray(first) || Array.isArray(second)) {
    if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) {
      return false;
    }
    return first.every((item, index) => jsonEquals(item, second[index]));
  }
  if (!isRecord(first) || !isRecord(second)) return false;
  const firstKeys = Object.keys(first).sort();
  const secondKeys = Object.keys(second).sort();
  return firstKeys.length === secondKeys.length && firstKeys.every((key, index) =>
    key === secondKeys[index] && jsonEquals(first[key], second[key]),
  );
}

function checkExpected(events: readonly GameEvent[], expected: readonly GameEvent[] | undefined): void {
  if (expected === undefined) return;
  if (expected.length !== events.length) {
    throw new Error(`Replay event length mismatch: expected ${expected.length}, actual ${events.length}.`);
  }
  const index = events.findIndex((event, eventIndex) => !jsonEquals(event, expected[eventIndex]));
  if (index !== -1) throw new Error(`Replay event mismatch at index ${index}.`);
}

function run(initialState: GameState, moves: readonly Move[]): ApplyResult {
  let state = cloneJson(initialState);
  const events: GameEvent[] = [];
  for (const move of moves) {
    const result = apply(state, move);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

/** Replay moves from a cloned state and optionally verify the move event stream. */
export function replayMoves(
  initialState: GameState,
  moves: readonly Move[],
  expectedEvents?: readonly GameEvent[],
): ApplyResult {
  const result = run(initialState, moves);
  checkExpected(result.events, expectedEvents);
  return result;
}

/** Initialize a layout, then replay moves and verify the full event stream. */
export function replayGame(
  project: Project,
  layoutId: EntityId,
  seats: Seat[],
  seed: number,
  moves: readonly Move[],
  expectedEvents?: readonly GameEvent[],
): ApplyResult {
  const initialized = initializeGame(project, layoutId, seats, seed);
  const replayed = run(initialized.state, moves);
  const result: ApplyResult = {
    state: replayed.state,
    events: [...initialized.events, ...replayed.events],
  };
  checkExpected(result.events, expectedEvents);
  return result;
}
