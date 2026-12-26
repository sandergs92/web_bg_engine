import { describe, expect, it } from "vitest";

import { apply, applyWithBody } from "../src/apply.js";
import { legalMoves, legalMovesUsing } from "../src/legal.js";
import { answerDecision, executeRun } from "../src/transaction.js";
import type { RunBody } from "../src/transaction.js";
import { askPrompt } from "../src/prompts.js";
import { createRun, emit, emitRecorded, performMove } from "../src/runtime.js";
import type { Run } from "../src/runtime.js";
import { nextUInt32 } from "../src/random.js";
import type { ContinuationEntry, GameState, Move } from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
function setMove(id: string, value: number, actor = "s1"): Move {
  return { id, type: "attribute.set", actor, payload: { holder: { kind: "game" }, attributeId: "game-round", value } };
}
function originalMove(): Move { return setMove("original", 1); }
function promptState(): GameState {
  const state = expressionState();
  delete state.project.scoring;
  return state;
}
function cause(moveId: string) { return { moveId, clauseId: null, effectId: null, parentSequence: null }; }
function decline(actor = "s1"): Move { return { id: "decline", type: "decision.decline", actor, payload: {} }; }
function value(state: GameState): number { return state.attributes.find((attribute) => attribute.id === "game-round")!.value as number; }

function begin(run: Run): void {
  const move = run.move!;
  const base = cause(move.id);
  const applied = emit(run, {
    type: "move.applied", actor: move.actor, cause: { ...base, parentSequence: null }, payload: { moveType: move.type },
  });
  performMove(run, move, { actor: move.actor, cause: { ...base, parentSequence: applied.sequence } });
}
function perform(run: Run, move: Move): void {
  performMove(run, move, { actor: move.actor, cause: cause(move.id) });
}
function ask(run: Run, seatId: string, options: Move[], required = true): Move | null {
  return askPrompt(run, { seatId, prompt: `Choose for ${seatId}`, required, options, cause: cause(run.move?.id ?? "none") });
}
function basicBody(run: Run): void {
  begin(run);
  const choice = ask(run, "s1", [setMove("good", 3), setMove("bad", 1.5), setMove("other", 4)]);
  if (choice) perform(run, choice);
}
function start(body: RunBody = basicBody) { return executeRun("move", promptState(), originalMove(), [], body); }
function uninterrupted(body: RunBody, entries: ContinuationEntry[]) {
  return executeRun("move", promptState(), originalMove(), entries, body).run.events;
}
function drive(body: RunBody, count: number) {
  const initial = start(body);
  let state = initial.run.state;
  const events = [...initial.run.events];
  const entries: { kind: "answer"; move: Move }[] = [];
  const seats: string[] = [];
  for (let index = 0; index < count; index += 1) {
    seats.push(state.pendingDecision!.seatId);
    const move = state.pendingDecision!.options[0]!;
    entries.push({ kind: "answer", move });
    const result = answerDecision(state, move, body);
    events.push(...result.events);
    state = result.state;
  }
  return { initial, state, events, entries, seats };
}

describe("prompt continuation", () => {
  it("suspends and resumes with detached inputs, JSON round trip, and deep matching", () => {
    const state = promptState();
    const move = originalMove();
    const stateBefore = clone(state);
    const moveBefore = clone(move);
    const first = executeRun("move", state, move, [], basicBody);
    expect(first.suspended).toBe(true);
    expect(state).toEqual(stateBefore);
    expect(move).toEqual(moveBefore);
    const pending = first.run.state.pendingDecision!;
    expect(pending.id).toBe("decision:3");
    expect(pending.continuation!.originalState.pendingDecision?.continuation).toBeUndefined();
    const offered = pending.options[0]!;
    const reordered: Move = {
      id: "different-id", type: offered.type, actor: offered.actor, label: "Different label",
      payload: { value: 3, attributeId: "game-round", holder: { kind: "game" } },
    };
    const suspendedBefore = clone(first.run.state);
    const answerBefore = clone(reordered);
    const resumed = answerDecision(first.run.state, reordered, basicBody);
    expect(first.run.state).toEqual(suspendedBefore);
    expect(reordered).toEqual(answerBefore);
    expect(resumed.state.pendingDecision).toBeNull();
    expect(value(resumed.state)).toBe(3);
    expect(resumed.events.map((event) => event.type)).toEqual(["decision.answered", "attribute.changed"]);
    expect(answerDecision(clone(first.run.state), reordered, basicBody)).toEqual(resumed);
    expect([...first.run.events, ...resumed.events]).toEqual(uninterrupted(basicBody, [{ kind: "answer", move: reordered }]));
  });

  it("resumes prompts in a loop for different seats without duplicate events", () => {
    const body: RunBody = (run) => {
      begin(run);
      for (const [index, seat] of ["s1", "s2"].entries()) {
        const choice = ask(run, seat, [setMove(`option-${index}`, index + 3, seat)]);
        if (choice) perform(run, choice);
      }
    };
    const result = drive(body, 2);
    expect(result.seats).toEqual(["s1", "s2"]);
    expect(result.state.pendingDecision).toBeNull();
    expect(result.events.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(result.events).toEqual(uninterrupted(body, result.entries));
  });

  it("handles optional decline and required decline rollback", () => {
    const optionalBody: RunBody = (run) => {
      begin(run);
      const choice = ask(run, "s1", [setMove("good", 3)], false);
      if (choice) perform(run, choice);
    };
    const optional = start(optionalBody);
    const optionalResult = answerDecision(optional.run.state, decline(), optionalBody);
    expect(optionalResult.state.pendingDecision).toBeNull();
    expect(value(optionalResult.state)).toBe(1);
    expect(optionalResult.events).toHaveLength(1);
    expect(optionalResult.events[0]!.payload.declined).toBe(true);

    const required = start();
    const requiredResult = answerDecision(required.run.state, decline(), basicBody);
    expect(requiredResult.state.pendingDecision).toBeNull();
    expect(value(requiredResult.state)).toBe(2);
    expect(requiredResult.events).toHaveLength(1);
    expect(requiredResult.events[0]).toMatchObject({
      type: "move.rejected", cause: { moveId: "original" }, payload: { reason: "Required choice refused." },
    });
    expect(requiredResult.state.sequence).toEqual({ nextEventSequence: 5, nextMoveSequence: 3 });
    expect(requiredResult.state.turnEvents?.map((event) => event.sequence)).toEqual([1, 2, 3, 4]);
  });

  it("records wrong seats, wrong options, and failing options, then accepts a correct answer", () => {
    const initial = start();
    let current = initial.run.state;
    const published = [...initial.run.events];
    for (const answer of [setMove("wrong-seat", 3, "s2"), setMove("wrong-option", 99), setMove("bad", 1.5)]) {
      const result = answerDecision(current, answer, basicBody);
      expect(result.events).toHaveLength(1);
      expect(result.events[0]!.type).toBe("move.rejected");
      expect(result.state.pendingDecision!.id).toBe(current.pendingDecision!.id);
      published.push(...result.events);
      current = result.state;
    }
    const good = setMove("good", 3);
    const finished = answerDecision(current, good, basicBody);
    published.push(...finished.events);
    expect(finished.state.pendingDecision).toBeNull();
    expect(finished.state.sequence.nextMoveSequence).toBe(6);
    expect(published.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const entries = [...current.pendingDecision!.continuation!.entries, { kind: "answer" as const, move: good }];
    expect(published).toEqual(uninterrupted(basicBody, entries));
  });

  it("keeps pre-prompt random draws stable across resume", () => {
    const body: RunBody = (run) => {
      const step = nextUInt32(run.state.generator);
      run.state.generator = step.state;
      emit(run, { type: "random.drawn", actor: null, cause: cause("random"), payload: { value: step.value } });
      basicBody(run);
    };
    const result = drive(body, 1);
    const full = uninterrupted(body, result.entries);
    expect(result.initial.run.events[0]!.payload.value).toBe(full[0]!.payload.value);
    expect(result.state.generator).toEqual(executeRun("move", expressionState(), originalMove(), result.entries, body).run.state.generator);
    expect(result.events).toEqual(full);
  });

  it("handles empty options without emitting events", () => {
    const run = createRun("move", expressionState(), originalMove(), []);
    expect(() => askPrompt(run, { seatId: "s1", prompt: "required", required: true, options: [], cause: cause("original") })).toThrow(/no legal option/);
    const optional = createRun("move", expressionState(), originalMove(), []);
    expect(askPrompt(optional, { seatId: "s1", prompt: "optional", required: false, options: [], cause: cause("original") })).toBeNull();
    expect(optional.answer).toEqual({ declined: true });
    expect(optional.events).toHaveLength(0);
  });

  it("records malformed and unknown-actor apply rejections before a valid resume", () => {
    const initial = start();
    let current = initial.run.state;
    const published = [...initial.run.events];
    const malformed = { ...setMove("malformed", 3), payload: null } as unknown as Move;
    const unknownActor = setMove("unknown-actor", 3, "nobody");

    for (const answer of [malformed, unknownActor]) {
      const result = apply(current, answer);
      expect(result.events).toHaveLength(1);
      expect(result.events[0]).toMatchObject({
        type: "move.rejected",
        payload: { reason: "Invalid move structure or actor." },
      });
      expect(result.state.pendingDecision?.continuation?.entries.at(-1)).toMatchObject({ kind: "rejected" });
      published.push(...result.events);
      current = result.state;
    }

    const valid = current.pendingDecision!.options[0]!;
    const entries: ContinuationEntry[] = [
      ...current.pendingDecision!.continuation!.entries,
      { kind: "answer", move: valid },
    ];
    const finished = applyWithBody(current, valid, basicBody);
    published.push(...finished.events);
    expect(published.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(published).toEqual(uninterrupted(basicBody, entries));
  });

  it("treats continuation answers as legal unless apply rejects them", () => {
    const body: RunBody = (run) => {
      begin(run);
      const first = ask(run, "s1", [setMove("first", 3), setMove("bad", 1.5)]);
      if (first) perform(run, first);
      const second = ask(run, "s2", [setMove("second", 4, "s2")]);
      if (second) perform(run, second);
    };
    const initial = start(body);
    const next = applyWithBody(initial.run.state, initial.run.state.pendingDecision!.options[0]!, body);
    expect(next.events[0]?.type).toBe("decision.answered");
    expect(next.state.pendingDecision?.seatId).toBe("s2");
    const applyMove = (state: GameState, move: Move) => applyWithBody(state, move, body);
    expect(legalMovesUsing(applyMove, initial.run.state, "s1").map((move) => move.id)).toEqual(["first"]);
    // The registered move body never asks this question, so no answer can be accepted.
    const ignored = apply(initial.run.state, initial.run.state.pendingDecision!.options[0]!);
    expect(ignored.events[0]?.type).toBe("move.rejected");
    expect(legalMoves(initial.run.state, "s1")).toEqual([]);

    const legacy = expressionState();
    // Free manual moves exist only without phases.
    legacy.project.phases = [];
    legacy.phasePointer = null;
    const legacyPending = clone(initial.run.state.pendingDecision!);
    delete legacyPending.continuation;
    legacyPending.options = [setMove("good", 3), setMove("bad", 1.5)];
    legacy.pendingDecision = legacyPending;
    expect(legalMoves(legacy, "s1").map((move) => move.id)).toEqual(["good"]);
  });

  it("appends recorded events through runtime with detached copies", () => {
    const run = createRun("move", expressionState(), originalMove(), []);
    const first = emit(run, { type: "first", actor: null, cause: cause("first"), payload: {} });
    const recorded = clone(first);
    recorded.sequence = 2;
    recorded.type = "recorded";
    emitRecorded(run, recorded);

    expect(run.events.map((event) => event.sequence)).toEqual([1, 2]);
    expect(run.state.turnEvents?.map((event) => event.sequence)).toEqual([1, 2]);
    expect(run.events[1]).not.toBe(recorded);
    expect(run.state.turnEvents?.[1]).not.toBe(run.events[1]);
    expect(run.state.sequence.nextEventSequence).toBe(3);
    expect(() => emitRecorded(run, { ...recorded, sequence: 2 })).toThrow(/Replay divergence/);
    expect(run.events).toHaveLength(2);
  });

  it("treats malformed offered options as unmatched", () => {
    const initial = start();
    const state = clone(initial.run.state);
    state.pendingDecision!.options = [null, "bad", []] as unknown as Move[];
    const result = answerDecision(state, setMove("missing", 99), basicBody);

    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({
      type: "move.rejected",
      payload: { reason: "Invalid prompt answer." },
    });
    expect(result.state.pendingDecision?.continuation?.entries.at(-1)).toMatchObject({ kind: "rejected" });
  });
});
