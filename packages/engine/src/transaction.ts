import { runEffect } from "./effects.js";
import { rejectMove } from "./events.js";
import { isPrimitiveMove, resolvePrimitive, resolverReason } from "./primitives.js";
import { GameOver, Suspended, createRun, emit, performMove } from "./runtime.js";
import type { Run } from "./runtime.js";
import type { ApplyResult, ContinuationEntry, EventCause, GameEvent, GameState, Move, Project, SeatId, Visibility } from "./types.js";
import { openWindow, resolveEventTriggers } from "./windows.js";
import type { WindowTrigger } from "./windows.js";

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonEquals(first: unknown, second: unknown): boolean {
  if (first === second) return true;
  if (typeof first !== "object" || typeof second !== "object" || first === null || second === null) return false;
  if (Array.isArray(first) || Array.isArray(second)) {
    if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) return false;
    return first.every((item, index) => jsonEquals(item, second[index]));
  }
  if (!isRecord(first) || !isRecord(second)) return false;
  const firstKeys = Object.keys(first).sort();
  const secondKeys = Object.keys(second).sort();
  return firstKeys.length === secondKeys.length && firstKeys.every((key, index) =>
    key === secondKeys[index] && jsonEquals(first[key], second[key]));
}

export function usesRuleRuntime(project: Project): boolean {
  return project.phases.length > 0 || project.coreActions.length > 0 ||
    project.standingRules.length > 0 || project.derivedValues.length > 0 ||
    project.effectTemplates.some((template) => template.trigger !== undefined);
}

export function rejectRuntimeMove(state: GameState, move: Move, reason: string): ApplyResult {
  const rejection = rejectMove(state, move, reason).events[0]!;
  const run = createRun("move", state, null, []);
  run.state.sequence = { ...run.state.sequence, nextMoveSequence: state.sequence.nextMoveSequence + 1 };
  emit(run, rejection);
  return { state: run.state, events: run.events };
}

function envelopeVisibility(events: readonly GameEvent[]): { visibility: Visibility; viewers: SeatId[] } {
  if (events.some((event) => event.visibility === "hidden-from-all")) return { visibility: "hidden-from-all", viewers: [] };
  const ownerOnly = events.filter((event) => event.visibility === "owner-only");
  if (ownerOnly.length === 0) return { visibility: "public", viewers: [] };
  const viewers: SeatId[] = [];
  for (const event of ownerOnly) {
    for (const viewer of event.viewers) if (!viewers.includes(viewer)) viewers.push(viewer);
  }
  return { visibility: "owner-only", viewers };
}

export type RunBody = (run: Run) => void;

function assertKnownStage(stage: Run["stage"]): void {
  if (stage !== "setup" && stage !== "move" && stage !== "settle") {
    throw new Error(`Unknown run stage "${String(stage)}".`);
  }
}

function originalWithoutContinuation(state: GameState): GameState {
  const original = cloneJson(state);
  if (original.pendingDecision !== null) delete original.pendingDecision.continuation;
  return original;
}

/** Run a deterministic body and attach its continuation only on suspension. */
export function executeRun(
  stage: Run["stage"], originalState: GameState, move: Move | null,
  entries: ContinuationEntry[], body: RunBody,
): { run: Run; suspended: boolean } {
  assertKnownStage(stage);
  const original = originalWithoutContinuation(originalState);
  const run = createRun(stage, original, move, entries);
  run.state.sequence.nextMoveSequence = original.sequence.nextMoveSequence + 1;
  try {
    body(run);
    if (run.cursor < run.entries.length) {
      throw new Error("Replay divergence: the run ended with unused recorded answers.");
    }
  } catch (error) {
    if (!(error instanceof Suspended)) throw error;
    const pending = run.state.pendingDecision;
    if (!pending) throw new Error("Suspended run has no pending decision.");
    pending.continuation = {
      stage,
      originalState: original,
      move: run.move === null ? null : cloneJson(run.move),
      entries: cloneJson(run.entries),
      emittedCount: run.events.length,
    };
    return { run, suspended: true };
  }
  run.state.pendingDecision = null;
  return { run, suspended: false };
}

function replacementCause(
  replacement: NonNullable<Run["replacement"]>, parentSequence: number | null,
): EventCause {
  return {
    ...cloneJson(replacement.scope.cause),
    effectId: replacement.templateId,
    parentSequence,
    rule: { kind: "effectTemplate", id: replacement.templateId },
  };
}

const moveBody: RunBody = (run) => {
  const move = run.move;
  if (move === null) throw new Error("A move run requires an original move.");
  const cause = { moveId: move.id, clauseId: null, effectId: null, parentSequence: null };
  const trigger: WindowTrigger = {
    type: move.type,
    isPhase: false,
    event: {
      sequence: 0,
      actor: move.actor,
      type: move.type,
      cause: cloneJson(cause),
      payload: cloneJson(move.payload),
      visibility: "public",
      viewers: [],
    },
    cause: cloneJson(cause),
  };
  const originalState = cloneJson(run.state);
  // A move must be legal when it is made; only then do windows open for it.
  const originalResolution = resolvePrimitive(run.state, move);
  const originalVisibility = envelopeVisibility(originalResolution.events);
  run.replaceable = true;
  try {
    openWindow(run, "when", trigger);
  } finally {
    run.replaceable = false;
  }

  const replacement = run.replacement;
  if (replacement !== null) {
    if (replacement.effect === null) {
      const sequence = run.state.sequence;
      const turnEvents = run.state.turnEvents;
      run.state = {
        ...cloneJson(originalState),
        project: run.state.project,
        sequence,
        turnEvents: turnEvents ?? [],
      };
      emit(run, {
        type: "move.cancelled", actor: move.actor, cause: replacementCause(replacement, null),
        payload: { moveId: move.id, cancelled: true, replacementEffectId: null },
        visibility: originalVisibility.visibility, viewers: originalVisibility.viewers,
      });
      return;
    }
    const replaced = emit(run, {
      type: "move.replaced", actor: move.actor, cause: replacementCause(replacement, null),
      payload: { moveId: move.id, cancelled: false, replacementEffectId: replacement.templateId },
      visibility: originalVisibility.visibility, viewers: originalVisibility.viewers,
    });
    runEffect(run, replacement.effect, {
      ...replacement.scope,
      cause: replacementCause(replacement, replaced.sequence),
    });
    openWindow(run, "after", trigger);
    resolveEventTriggers(run);
    return;
  }

  const resolution = resolvePrimitive(run.state, move);
  const visibility = envelopeVisibility(resolution.events);
  const applied = emit(run, {
    type: "move.applied", actor: move.actor, cause: { ...cause, parentSequence: null },
    payload: { moveType: move.type }, visibility: visibility.visibility, viewers: visibility.viewers,
  });
  performMove(run, move, {
    authority: "player", actor: move.actor, cause: { ...cause, parentSequence: applied.sequence },
  });
  openWindow(run, "after", trigger);
  resolveEventTriggers(run);
};

function bodyForStage(stage: Run["stage"], body: RunBody | undefined): RunBody {
  assertKnownStage(stage);
  if (body !== undefined) return body;
  if (stage === "move") return moveBody;
  throw new Error(`No run body is registered for the ${stage} stage.`);
}

export function rejectAnswer(state: GameState, move: Move, reason: string): ApplyResult {
  const result = rejectRuntimeMove(state, move, reason);
  const continuation = result.state.pendingDecision?.continuation;
  if (!continuation) throw new Error("Rejected answer has no pending continuation.");
  continuation.entries.push({ kind: "rejected", events: cloneJson(result.events) });
  continuation.emittedCount += 1;
  return result;
}

function refuseRequiredMove(state: GameState): ApplyResult {
  const continuation = state.pendingDecision!.continuation!;
  const originalMove = continuation.move;
  if (originalMove === null) throw new Error("Required move refusal has no original move.");
  const original = cloneJson(continuation.originalState);
  original.sequence = {
    ...original.sequence,
    nextEventSequence: state.sequence.nextEventSequence,
    nextMoveSequence: state.sequence.nextMoveSequence,
  };
  original.turnEvents = cloneJson(state.turnEvents ?? original.turnEvents ?? []);
  return rejectRuntimeMove(original, originalMove, "Required choice refused.");
}

/** Resume a pending prompt, or record a rejected answer and leave it pending. */
export function answerDecision(state: GameState, move: Move, body?: RunBody): ApplyResult {
  const pending = state.pendingDecision;
  const continuation = pending?.continuation;
  if (!pending || !continuation) throw new Error("answerDecision requires a pending decision continuation.");
  const decline = move.type === "decision.decline";
  const validDecline = decline && isRecord(move.payload) && Object.keys(move.payload).length === 0;
  const validOption = !decline && move.actor === pending.seatId && pending.options.some((option) =>
    isRecord(option) &&
    option.actor === move.actor &&
    option.type === move.type &&
    jsonEquals(option.payload, move.payload));
  if (move.actor !== pending.seatId || (!validDecline && !validOption)) {
    return rejectAnswer(state, move, "Invalid prompt answer.");
  }
  if (validDecline && pending.required !== false) {
    if (continuation.stage === "move") return refuseRequiredMove(state);
    if (continuation.stage === "setup" || continuation.stage === "settle") {
      return rejectAnswer(state, move, "Required choice refused.");
    }
  }

  const selectedBody = bodyForStage(continuation.stage, body);
  const entries: ContinuationEntry[] = [...continuation.entries, { kind: "answer", move: cloneJson(move) }];
  const emittedCount = continuation.emittedCount;
  try {
    const result = executeRun(continuation.stage, continuation.originalState, continuation.move, entries, selectedBody);
    result.run.state.sequence.nextMoveSequence = state.sequence.nextMoveSequence + 1;
    return { state: result.run.state, events: result.run.events.slice(emittedCount) };
  } catch (error) {
    if (error instanceof GameOver) throw error;
    return rejectAnswer(state, move, resolverReason(error));
  }
}

export function runMove(state: GameState, move: Move): ApplyResult {
  if (!isPrimitiveMove(move.type)) return rejectRuntimeMove(state, move, "Unsupported move type.");
  const legacyPending = state.pendingDecision !== null && state.pendingDecision.continuation === undefined
    ? cloneJson(state.pendingDecision) : null;
  try {
    const result = executeRun("move", state, move, [], moveBody);
    if (!result.suspended && legacyPending !== null) result.run.state.pendingDecision = legacyPending;
    return { state: result.run.state, events: result.run.events };
  } catch (error) {
    if (error instanceof GameOver) throw error;
    return rejectRuntimeMove(state, move, resolverReason(error));
  }
}
