// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import {
  apply,
  immutabilityGuardEnabled,
  initializeGame,
  legalMoves,
  setImmutabilityGuard,
} from "../src/index.js";
import type { ApplyResult, Move, Project, Seat } from "../src/index.js";
import { applyWithBody } from "../src/apply.js";
import type { RunBody } from "../src/transaction.js";

const ticTacToeProject = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/tic-tac-toe.json", import.meta.url), "utf8",
)) as Project;
const regicideProject = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/regicide.json", import.meta.url), "utf8",
)) as Project;
const pinned = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("./fixtures/regicide-games.json", import.meta.url), "utf8",
)) as { win2: { seed: number; moves: Move[] } };

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function seats(count: number): Seat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`, kind: "human", displayName: `Player ${index + 1}`, attributes: [],
  }));
}

function ticTacToe(): ApplyResult {
  return initializeGame(clone(ticTacToeProject), "ttt-layout", seats(2), 7);
}

function regicide(): ApplyResult {
  return initializeGame(clone(regicideProject), "regicide-layout", seats(2), pinned.win2.seed);
}

interface Outcomes {
  initialized: ApplyResult;
  accepted: ApplyResult;
  rejected: ApplyResult;
  suspended: ApplyResult;
}

function outcomes(enabled: boolean): Outcomes {
  setImmutabilityGuard(enabled);
  const initialized = ticTacToe();
  const move = clone(legalMoves(initialized.state, "s1")[0]!);
  const accepted = apply(initialized.state, move);
  const rejected = apply(initialized.state, {
    ...move,
    payload: { ...move.payload, cell: { row: 99, column: 99 } },
  });
  const opening = regicide();
  const suspended = apply(opening.state, clone(pinned.win2.moves[0]!));
  return { initialized, accepted, rejected, suspended };
}

function expectWriteThrows(write: () => void): void {
  expect(write).toThrow(TypeError);
}

function expectFrozen(result: ApplyResult, withContinuation = false): void {
  expectWriteThrows(() => { result.state.components[0]!.position = -1; });
  expectWriteThrows(() => { result.events[0]!.type = "changed"; });
  expectWriteThrows(() => { result.events[0]!.payload.moveType = "changed"; });
  expectWriteThrows(() => { result.state.turnEvents!.push(result.events[0]!); });
  expectWriteThrows(() => { result.state.project.name = "changed"; });
  if (withContinuation) {
    const continuation = result.state.pendingDecision!.continuation!;
    expectWriteThrows(() => { continuation.emittedCount = -1; });
    expectWriteThrows(() => { continuation.originalState.sequence.nextMoveSequence = -1; });
  }
}

function expectNothingFrozen(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  expect(Object.isFrozen(value)).toBe(false);
  for (const child of Object.values(value)) expectNothingFrozen(child);
}

afterEach(() => setImmutabilityGuard(true));

describe("immutability guard", () => {
  it("freezes every public outcome and pending continuations", () => {
    setImmutabilityGuard(true);
    expect(immutabilityGuardEnabled()).toBe(true);
    const results = outcomes(true);
    expect(results.accepted.events.some((event) => event.type === "move.applied")).toBe(true);
    expect(results.accepted.state.pendingDecision).toBeNull();
    expect(results.rejected.events.at(-1)?.type).toBe("move.rejected");
    expect(results.suspended.state.pendingDecision?.continuation).toBeDefined();
    for (const result of Object.values(results)) expectFrozen(result);
    expectFrozen(results.suspended, true);
  });

  it("does not freeze or retain the caller's project, seats, or move", () => {
    setImmutabilityGuard(true);
    const project = clone(ticTacToeProject);
    const callerSeats = seats(2);
    const initial = initializeGame(project, "ttt-layout", callerSeats, 7);
    const initialSnapshot = clone(initial);
    project.name = "caller-project";
    project.layouts[0]!.name = "caller-layout";
    callerSeats[0]!.displayName = "caller-seat";
    expect(initial).toEqual(initialSnapshot);

    const move = clone(legalMoves(initial.state, "s1")[0]!);
    const result = apply(initial.state, move);
    const resultSnapshot = clone(result);
    move.payload.caller = "caller-move";
    expect(result).toEqual(resultSnapshot);
    expect(() => {
      project.name = "still-writable";
      callerSeats[0]!.displayName = "still-writable";
      move.payload.caller = "still-writable";
    }).not.toThrow();
  });

  it("leaves results completely mutable when disabled", () => {
    try {
      const results = outcomes(false);
      expect(immutabilityGuardEnabled()).toBe(false);
      for (const result of Object.values(results)) expectNothingFrozen(result);
    } finally {
      setImmutabilityGuard(true);
    }
  });

  it("lets a write inside the engine surface instead of refusing the move", () => {
    const { suspended } = outcomes(true);
    const answer = clone(suspended.state.pendingDecision!.options[0]!);
    const faulty: RunBody = (run) => { run.state.components[0]!.position = 99; };
    const honest: RunBody = () => { throw new TypeError("Condition must be boolean."); };
    expect(() => applyWithBody(suspended.state, answer, faulty)).toThrow(TypeError);
    expect(applyWithBody(suspended.state, answer, honest).events.at(-1)?.type).toBe("move.rejected");
  });

  it("returns equal results with the guard on and off", () => {
    const guarded = outcomes(true);
    try {
      const unguarded = outcomes(false);
      expect(guarded).toEqual(unguarded);
    } finally {
      setImmutabilityGuard(true);
    }
  });
});
