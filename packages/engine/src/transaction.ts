import {
  actionCause,
  matchActionWithMove,
  payActionCost,
  performActionPrimitive,
  probeAction,
} from "./core-actions.js";
import type { AvailableAction } from "./core-actions.js";
import { runEffect } from "./effects.js";
import { rethrowFrozenWrite } from "./immutability.js";
import { evaluateExpression } from "./derived.js";
import {
  cacheDerivedMemo,
  DerivedMemo,
  deleteDerivedMemo,
  derivedMemoForState,
  derivedMemoKey,
} from "./derived-memo.js";
import { CollectedReads, readsPublic } from "./read-tracker.js";
import { rejectMove } from "./events.js";
import { enterPhase, findTransition } from "./phases.js";
import { expireModifiers } from "./modifiers.js";
import { isPrimitiveMove, resolvePrimitive, resolverReason } from "./primitives.js";
import { GameOver, Suspended, countIteration, createRun, emit, performMove } from "./runtime.js";
import type { Run } from "./runtime.js";
import type {
  ApplyResult,
  ContinuationEntry,
  DerivedRunSnapshot,
  DerivedValuesMode,
  EventCause,
  Expression,
  GameEvent,
  GameState,
  JsonValue,
  Move,
  MoveContinuation,
  Project,
} from "./types.js";
import { checkStandingRules } from "./standing-rules.js";
import { updateScores } from "./scoring.js";
import { openWindow, resolveEventTriggers } from "./windows.js";
import type { WindowTrigger } from "./windows.js";
import { valuesRulesNotice } from "./rule-values.js";
import { matchOfferedMove } from "./selections.js";
import { projectFirstById } from "./project-definitions.js";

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

type DerivedValueSnapshot = DerivedRunSnapshot["values"][number];

function derivedKey(entry: DerivedValueSnapshot): string {
  return derivedMemoKey(entry.derivedValueId, entry.seatId);
}

function expectedSnapshotKeys(state: GameState, mode: DerivedValuesMode): Set<string> {
  const noticed = mode === "rules" ? valuesRulesNotice(state.project) : undefined;
  const keys = new Set<string>();
  for (const definition of state.project.derivedValues) {
    if (noticed !== undefined && !noticed.has(definition.id)) continue;
    const seatIds: Array<string | null> = definition.perSeat === true
      ? state.seats.map((seat) => seat.id)
      : [null];
    for (const seatId of seatIds) {
      keys.add(derivedMemoKey(definition.id, seatId));
    }
  }
  return keys;
}

function adaptSnapshot(
  supplied: DerivedRunSnapshot,
  expected: ReadonlySet<string>,
  mode: DerivedValuesMode,
): DerivedRunSnapshot | undefined {
  const suppliedKeys = new Set(supplied.values.map(derivedKey));
  const exact = supplied.values.length === expected.size &&
    [...expected].every((key) => suppliedKeys.has(key));
  if (exact) return rememberSnapshot(supplied, mode);
  const values = supplied.values.filter((entry) => expected.has(derivedKey(entry)));
  if (values.length !== expected.size) return undefined;
  const filteredKeys = new Set(values.map(derivedKey));
  if (![...expected].every((key) => filteredKeys.has(key))) return undefined;
  return rememberSnapshot({ ...supplied, values }, mode);
}

// Returned states are immutable; a Run's working state is not cached while it runs.
const derivedValuesByState: Record<
  DerivedValuesMode,
  WeakMap<GameState, DerivedRunSnapshot["values"]>
> = {
  all: new WeakMap(),
  rules: new WeakMap(),
};
const derivedSnapshotModes = new WeakMap<DerivedRunSnapshot, DerivedValuesMode>();
const derivedSnapshotMemos = new WeakMap<DerivedRunSnapshot, DerivedMemo>();
const derivedRunMemos = new WeakMap<Run, DerivedMemo>();

function rememberSnapshot(
  snapshot: DerivedRunSnapshot,
  mode: DerivedValuesMode,
): DerivedRunSnapshot {
  derivedSnapshotModes.set(snapshot, mode);
  return snapshot;
}

/** Evaluate each authored value with the same read tracking used by player views. */
function captureDerived(
  state: GameState,
  moveId: string | null,
  mode: DerivedValuesMode,
  memo = new DerivedMemo(),
): DerivedRunSnapshot {
  const values: DerivedValueSnapshot[] = [];
  const noticed = mode === "rules" ? valuesRulesNotice(state.project) : undefined;
  const definitions = noticed === undefined
    ? state.project.derivedValues
    : state.project.derivedValues.filter((definition) => noticed.has(definition.id));
  for (const definition of definitions) {
    const seatIds: Array<string | null> = definition.perSeat === true
      ? state.seats.map((seat) => seat.id)
      : [null];
    for (const seatId of seatIds) {
      const reads = new CollectedReads();
      let value: JsonValue = null;
      try {
        const expression: Expression = {
          kind: "derived",
          derivedValueId: definition.id,
          ...(seatId === null ? {} : { seatId: { kind: "literal", value: seatId } }),
        };
        const evaluated = evaluateExpression(expression, { state, reads, derivedMemo: memo });
        value = evaluated === undefined ? null : evaluated;
      } catch (error) {
        rethrowFrozenWrite(error);
        // A failed derived evaluation is the JSON null for change reporting.
      }
      values.push({
        derivedValueId: definition.id,
        seatId,
        value,
        publicOnly: readsPublic(state, reads),
      });
    }
  }
  const snapshot = rememberSnapshot({ moveId, values }, mode);
  derivedSnapshotMemos.set(snapshot, memo);
  return snapshot;
}

function snapshotDerived(
  state: GameState,
  moveId: string | null,
  supplied: DerivedRunSnapshot | undefined,
  mode: DerivedValuesMode,
): DerivedRunSnapshot {
  if (supplied !== undefined) {
    const suppliedMode = derivedSnapshotModes.get(supplied);
    if (suppliedMode === mode) return supplied;
    const adapted = adaptSnapshot(supplied, expectedSnapshotKeys(state, mode), mode);
    if (adapted !== undefined) return adapted;
  }
  const snapshotMoveId = supplied === undefined ? moveId : supplied.moveId;
  const cached = derivedValuesByState[mode].get(state);
  if (cached !== undefined) {
    return rememberSnapshot({ moveId: snapshotMoveId, values: cached }, mode);
  }
  const snapshot = captureDerived(
    state,
    snapshotMoveId,
    mode,
    derivedMemoForState(state),
  );
  // executeRun does not mutate its input; never cache its mutable run.state here.
  derivedValuesByState[mode].set(state, snapshot.values);
  return snapshot;
}

/** Cache an after snapshot only after the run's final state is stable. */
function cacheDerivedRun(run: Run): void {
  const after = run.derivedAfter;
  if (after === undefined) {
    // Only eventCount values can observe the appended derived.changed events.
    derivedValuesByState[run.values].delete(run.state);
    const memo = derivedRunMemos.get(run);
    memo?.invalidateEventDependent();
    cacheDerivedMemo(run.state, memo ?? new DerivedMemo());
    return;
  }
  derivedValuesByState[run.values].set(run.state, after.values);
  const memo = derivedSnapshotMemos.get(after);
  // A suspended state is returned stable; answers replay its original state.
  if (memo !== undefined) cacheDerivedMemo(run.state, memo);
}

function derivedChanges(
  before: DerivedRunSnapshot, after: DerivedRunSnapshot,
): DerivedValueSnapshot[] {
  const beforeByKey = new Map(before.values.map((entry) => [derivedKey(entry), entry]));
  const afterByKey = new Map(after.values.map((entry) => [derivedKey(entry), entry]));
  const keys = [
    ...before.values.map(derivedKey),
    ...after.values.map(derivedKey).filter((key) => !beforeByKey.has(key)),
  ];
  const changes: DerivedValueSnapshot[] = [];
  for (const key of keys) {
    const previous = beforeByKey.get(key);
    const current = afterByKey.get(key);
    const previousValue = previous?.value ?? null;
    const currentValue = current?.value ?? null;
    if (jsonEquals(previousValue, currentValue)) continue;
    const entry = current ?? previous;
    if (entry === undefined) continue;
    changes.push({
      derivedValueId: entry.derivedValueId,
      seatId: entry.seatId,
      value: currentValue,
      publicOnly: (previous?.publicOnly ?? true) && (current?.publicOnly ?? true),
    });
  }
  return changes;
}

/**
 * Append derived changes after settling. If the run ended, put them immediately
 * before game.ended without running any event windows for the new events.
 */
function emitDerivedChanges(
  run: Run, before: DerivedRunSnapshot,
): DerivedRunSnapshot | undefined {
  const eventCount = run.events.length;
  const after = captureDerived(run.state, before.moveId, run.values);
  const afterMemo = derivedSnapshotMemos.get(after);
  if (afterMemo !== undefined) derivedRunMemos.set(run, afterMemo);
  const changes = derivedChanges(before, after);
  if (changes.length === 0) return after;

  const ended = run.events.at(-1);
  const endedBeforeDerived = ended?.type === "game.ended" ? ended : undefined;
  if (endedBeforeDerived !== undefined) {
    run.events.pop();
    run.state.turnEvents = (run.state.turnEvents ?? []).filter(
      (event) => event.sequence !== endedBeforeDerived.sequence,
    );
    run.state.sequence = {
      ...run.state.sequence,
      nextEventSequence: endedBeforeDerived.sequence,
    };
  }

  for (const change of changes) {
    emit(run, {
      type: "derived.changed",
      actor: null,
      cause: {
        moveId: before.moveId,
        clauseId: null,
        effectId: null,
        parentSequence: null,
      },
      payload: {
        derivedValueId: change.derivedValueId,
        seatId: change.seatId,
        value: change.value,
      },
      visibility: change.publicOnly ? "public" : "hidden-from-all",
      viewers: [],
    });
  }

  if (endedBeforeDerived !== undefined) {
    emit(run, {
      type: endedBeforeDerived.type,
      actor: endedBeforeDerived.actor,
      cause: endedBeforeDerived.cause,
      payload: endedBeforeDerived.payload,
      visibility: endedBeforeDerived.visibility,
      viewers: endedBeforeDerived.viewers,
    });
  }
  // Events appended after evaluation can be read by eventCount derived values.
  return run.events.length === eventCount ? after : undefined;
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

export type RunBody = (run: Run) => void;

function assertKnownStage(stage: Run["stage"]): void {
  if (stage !== "setup" && stage !== "move" && stage !== "settle") {
    throw new Error(`Unknown run stage "${String(stage)}".`);
  }
}

function originalWithoutContinuation(
  state: GameState,
  turnEvents: GameEvent[] | undefined = state.turnEvents,
): GameState {
  const { turnEvents: _stateTurnEvents, ...rest } = state;
  void _stateTurnEvents;
  const pending = state.pendingDecision;
  let nextPending = pending;
  if (pending != null) {
    const { continuation: _continuation, ...pendingRest } = pending;
    void _continuation;
    nextPending = pendingRest;
  }
  return {
    ...rest,
    pendingDecision: nextPending,
    ...(turnEvents === undefined ? {} : { turnEvents: [...turnEvents] }),
  };
}

/** Run a deterministic body and attach its continuation only on suspension. */
export function executeRun(
  stage: Run["stage"],
  originalState: GameState,
  move: Move | null,
  entries: ContinuationEntry[],
  body: RunBody,
  derivedBefore?: DerivedRunSnapshot,
  mode: DerivedValuesMode = "all",
): { run: Run; suspended: boolean } {
  assertKnownStage(stage);
  const original = originalWithoutContinuation(originalState);
  const run = createRun(stage, original, move, entries, mode);
  const before = snapshotDerived(originalState, move?.id ?? null, derivedBefore, mode);
  run.derivedBefore = before;
  run.startMemo = derivedMemoForState(originalState);
  run.startState = originalState;
  run.state.sequence = {
    ...run.state.sequence,
    nextMoveSequence: original.sequence.nextMoveSequence + 1,
  };
  try {
    body(run);
    if (run.cursor < run.entries.length) {
      throw new Error("Replay divergence: the run ended with unused recorded answers.");
    }
  } catch (error) {
    if (error instanceof GameOver) {
      run.state.pendingDecision = null;
      const after = emitDerivedChanges(run, before);
      if (after !== undefined) run.derivedAfter = after;
      return { run, suspended: false };
    }
    if (!(error instanceof Suspended)) throw error;
    const pending = run.state.pendingDecision;
    if (!pending) throw new Error("Suspended run has no pending decision.");
    const continuation: MoveContinuation = {
      stage,
      originalState: original,
      move: run.move,
      entries: run.entries,
      emittedCount: run.events.length,
    };
    if (stage === "settle" && derivedBefore !== undefined) {
      continuation.derivedBefore = before;
    }
    run.state.pendingDecision = { ...pending, continuation };
    return { run, suspended: true };
  }
  run.state.pendingDecision = null;
  if (stage !== "move") {
    const after = emitDerivedChanges(run, before);
    if (after !== undefined) run.derivedAfter = after;
  }
  return { run, suspended: false };
}

function replacementCause(
  replacement: NonNullable<Run["replacement"]>, parentSequence: number | null,
): EventCause {
  return {
    ...replacement.scope.cause,
    effectId: replacement.templateId,
    parentSequence,
    rule: { kind: "effectTemplate", id: replacement.templateId },
  };
}

/** Check an action without publishing its scratch events or consuming answers. */
function checkAction(run: Run, available: AvailableAction, move: Move, trigger: WindowTrigger): GameEvent[] | null {
  try {
    return probeAction(
      run.state,
      available,
      move,
      trigger.event,
      "error",
      run.derivedStack,
      run.reads,
    );
  } catch (error) {
    // A cost prompt must be answered by the real run, not by the legality probe.
    if (error instanceof Suspended) return null;
    // A scratch endGame makes the move legal; the real run performs the ending.
    if (error instanceof GameOver) return [];
    throw error;
  }
}

function runActionEffect(run: Run, available: AvailableAction, move: Move, trigger: WindowTrigger, parentSequence: number): void {
  const templateId = available.action.effectTemplateId;
  if (templateId == null) return;
  const template = projectFirstById(
    run.state.project,
    "effectTemplates",
    run.state.project.effectTemplates,
    templateId,
  );
  if (template === undefined) throw new Error(`Unknown effect template "${templateId}".`);
  runEffect(run, template.compiled, {
    sourceComponentId: null,
    event: trigger.event,
    parameters: template.parameters,
    cause: actionCause(move, available.action.id, template.id, parentSequence),
  });
}

function unsupportedMove(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  return error.message === "Move is not available." || error.message === "Unsupported move type."
    ? error.message
    : null;
}

const moveBody: RunBody = (run) => {
  const originalMove = run.move;
  if (originalMove === null) throw new Error("A move run requires an original move.");
  // Nothing has happened yet, so the values of the original state still hold.
  const matched = matchActionWithMove(
    run.state,
    originalMove,
    run.derivedStack,
    run.reads,
    run.startMemo,
    run.startState,
  );
  delete run.startMemo;
  delete run.startState;
  const move = matched?.move ?? originalMove;
  if (matched === null) {
    if (move.select !== undefined) throw new Error("Move is not available.");
    if (run.state.project.phases.length > 0) throw new Error("Move is not available.");
    if (!isPrimitiveMove(move.type)) throw new Error("Unsupported move type.");
  }

  const cause: EventCause = matched === null
    ? { moveId: move.id, clauseId: null, effectId: null, parentSequence: null }
    : actionCause(move, matched.action.id);
  const trigger: WindowTrigger = {
    type: move.type,
    isPhase: false,
    event: {
      sequence: 0,
      actor: move.actor,
      type: move.type,
      cause,
      payload: move.payload,
      visibility: "public",
      viewers: [],
    },
    cause,
  };
  const originalState = { ...run.state };
  // A move must be legal when it is made; only then do windows open for it.
  if (matched === null) {
    resolvePrimitive(run.state, move);
  } else if (isPrimitiveMove(move.type)) {
    const scratchEvents = checkAction(run, matched, move, trigger);
    if (scratchEvents === null) {
      // A prompt skips the combined probe; validate the primitive separately.
      try {
        resolvePrimitive(run.state, move);
      } catch (error) {
        rethrowFrozenWrite(error);
        // The real cost and primitive remain authoritative after the window.
      }
    }
  } else {
    checkAction(run, matched, move, trigger);
  }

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
        ...originalWithoutContinuation(originalState, turnEvents ?? []),
        project: run.state.project,
        sequence,
      };
      emit(run, {
        type: "move.cancelled", actor: move.actor, cause: replacementCause(replacement, null),
        payload: { moveId: move.id, cancelled: true, replacementEffectId: null },
        visibility: "public", viewers: [],
      });
      return;
    }
    const replaced = emit(run, {
      type: "move.replaced", actor: move.actor, cause: replacementCause(replacement, null),
      payload: { moveId: move.id, cancelled: false, replacementEffectId: replacement.templateId },
      visibility: "public", viewers: [],
    });
    runEffect(run, replacement.effect, {
      ...replacement.scope,
      cause: replacementCause(replacement, replaced.sequence),
    });
    openWindow(run, "after", trigger);
    resolveEventTriggers(run);
    return;
  }

  if (matched !== null) payActionCost(run, matched, move, trigger.event);
  if (isPrimitiveMove(move.type)) {
    // Validate at the actual point after costs and earlier effects.
    resolvePrimitive(run.state, move);
  }
  const applied = emit(run, {
    type: "move.applied", actor: move.actor,
    cause: matched === null ? { ...cause, parentSequence: null } : actionCause(move, matched.action.id),
    payload: { moveType: move.type }, visibility: "public", viewers: [],
  });
  if (matched === null) {
    performMove(run, move, {
      authority: "player", actor: move.actor, cause: { ...cause, parentSequence: applied.sequence },
    });
  } else {
    performActionPrimitive(run, matched, move, applied.sequence);
    const taken = emit(run, {
      type: "action.taken", actor: move.actor,
      cause: actionCause(move, matched.action.id, null, applied.sequence),
      payload: { actionId: matched.action.id, budgetExempt: matched.budgetExempt },
    });
    runActionEffect(run, matched, move, trigger, taken.sequence);
  }
  openWindow(run, "after", trigger);
  resolveEventTriggers(run);
};

const settleBody: RunBody = (run) => {
  let eventIndex = 0;
  while (true) {
    const standingChanged = checkStandingRules(run);
    const modifiersChanged = expireModifiers(run);
    const triggersChanged = resolveEventTriggers(run, eventIndex);
    eventIndex = run.events.length;
    if (standingChanged || modifiersChanged || triggersChanged) continue;
    const transition = findTransition(run);
    if (transition !== null) {
      countIteration(run);
      enterPhase(run, transition.nextPhaseId, transition.endedPhaseId);
      continue;
    }

    // A changed score is an event like any other: triggers, modifiers and
    // conditions may depend on it, so settling starts another round.
    if (!updateScores(run)) return;
    countIteration(run);
  }
};

function setupBodyForLayout(layoutId: string): RunBody {
  return (run) => {
    const layout = run.state.project.layouts.find((candidate) => candidate.id === layoutId);
    if (layout === undefined) throw new Error(`Unknown layout "${layoutId}".`);
    for (const step of layout.setupScript ?? []) {
      const template = run.state.project.effectTemplates.find(
        (candidate) => candidate.id === step.effectTemplateId,
      );
      if (template === undefined) {
        throw new Error(`Unknown effect template "${step.effectTemplateId}".`);
      }
      const cause: EventCause = {
        moveId: null,
        clauseId: null,
        effectId: template.id,
        parentSequence: null,
        rule: { kind: "setupStep", id: step.id },
      };
      runEffect(run, template.compiled, {
        sourceComponentId: null,
        event: null,
        parameters: { ...template.parameters, ...step.parameters },
        cause,
      });
    }

    const root = run.state.project.phases.find((phase) => phase.parentId === null);
    if (root !== undefined) enterPhase(run, root.id);
    settleBody(run);
  };
}

const setupBody: RunBody = (run) => setupBodyForLayout(run.state.layoutId)(run);

/** Run initialization setup without spending a player move number. */
export function runSetup(state: GameState, layoutId: string): ApplyResult {
  const result = executeRun("setup", state, null, [], setupBodyForLayout(layoutId));
  result.run.state.sequence = {
    ...result.run.state.sequence,
    nextMoveSequence: state.sequence.nextMoveSequence,
  };
  cacheDerivedRun(result.run);
  return { state: result.run.state, events: result.run.events };
}

/** Settle from the committed state without spending another move number. */
export function runSettle(
  state: GameState,
  derivedBefore?: DerivedRunSnapshot,
  mode: DerivedValuesMode = "all",
): { run: Run; suspended: boolean } {
  const result = executeRun("settle", state, null, [], settleBody, derivedBefore, mode);
  result.run.state.sequence = {
    ...result.run.state.sequence,
    nextMoveSequence: state.sequence.nextMoveSequence,
  };
  cacheDerivedRun(result.run);
  return result;
}

function finishMove(
  result: { run: Run; suspended: boolean }, emittedCount: number,
): ApplyResult {
  if (result.suspended) {
    return { state: result.run.state, events: result.run.events.slice(emittedCount) };
  }
  if (result.run.state.status === "ended") {
    cacheDerivedRun(result.run);
    return { state: result.run.state, events: result.run.events.slice(emittedCount) };
  }
  const settled = runSettle(
    result.run.state,
    result.run.derivedBefore,
    result.run.values,
  );
  return {
    state: settled.run.state,
    events: [...result.run.events.slice(emittedCount), ...settled.run.events],
  };
}

function bodyForStage(stage: Run["stage"], body: RunBody | undefined): RunBody {
  assertKnownStage(stage);
  if (body !== undefined) return body;
  if (stage === "setup") return setupBody;
  if (stage === "move") return moveBody;
  if (stage === "settle") return settleBody;
  throw new Error(`No run body is registered for the ${stage} stage.`);
}

export function rejectAnswer(state: GameState, move: Move, reason: string): ApplyResult {
  const result = rejectRuntimeMove(state, move, reason);
  const pending = result.state.pendingDecision;
  const continuation = pending?.continuation;
  if (!pending || !continuation) throw new Error("Rejected answer has no pending continuation.");
  result.state.pendingDecision = {
    ...pending,
    continuation: {
      ...continuation,
      entries: [...continuation.entries, { kind: "rejected", events: result.events }],
      emittedCount: continuation.emittedCount + 1,
    },
  };
  return result;
}

function refuseRequiredMove(state: GameState): ApplyResult {
  const continuation = state.pendingDecision!.continuation!;
  const originalMove = continuation.move;
  if (originalMove === null) throw new Error("Required move refusal has no original move.");
  const original = originalWithoutContinuation(
    continuation.originalState,
    state.turnEvents ?? continuation.originalState.turnEvents ?? [],
  );
  const originalWithSequence: GameState = {
    ...original,
    sequence: {
      ...original.sequence,
      nextEventSequence: state.sequence.nextEventSequence,
      nextMoveSequence: state.sequence.nextMoveSequence,
    },
  };
  return rejectRuntimeMove(originalWithSequence, originalMove, "Required choice refused.");
}

/** Resume a pending prompt, or record a rejected answer and leave it pending. */
export function answerDecision(
  state: GameState,
  move: Move,
  body?: RunBody,
  mode: DerivedValuesMode = "all",
): ApplyResult {
  const pending = state.pendingDecision;
  const continuation = pending?.continuation;
  if (!pending || !continuation) throw new Error("answerDecision requires a pending decision continuation.");
  const decline = move.type === "decision.decline";
  const validDecline = decline && isRecord(move.payload) && Object.keys(move.payload).length === 0;
  const validOption = !decline && move.actor === pending.seatId && pending.options.some((option) =>
    isRecord(option) && matchOfferedMove(option, move) !== null);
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
  const entries: ContinuationEntry[] = [...continuation.entries, { kind: "answer", move }];
  const emittedCount = continuation.emittedCount;
  try {
    const result = executeRun(
      continuation.stage,
      continuation.originalState,
      continuation.move,
      entries,
      selectedBody,
      continuation.derivedBefore,
      mode,
    );
    result.run.state.sequence = {
      ...result.run.state.sequence,
      nextMoveSequence: state.sequence.nextMoveSequence + 1,
    };
    if (continuation.stage === "move") return finishMove(result, emittedCount);
    cacheDerivedRun(result.run);
    return { state: result.run.state, events: result.run.events.slice(emittedCount) };
  } catch (error) {
    if (error instanceof GameOver) throw error;
    rethrowFrozenWrite(error);
    return rejectAnswer(state, move, unsupportedMove(error) ?? resolverReason(error));
  }
}

export function runMove(
  state: GameState,
  move: Move,
  mode: DerivedValuesMode = "all",
): ApplyResult {
  const legacyPending = state.pendingDecision !== null && state.pendingDecision.continuation === undefined
    ? state.pendingDecision : null;
  try {
    const result = executeRun("move", state, move, [], moveBody, undefined, mode);
    const finished = finishMove(result, 0);
    if (legacyPending !== null && !result.suspended && finished.state.status !== "ended" &&
      finished.state.pendingDecision === null) {
      derivedValuesByState.all.delete(finished.state);
      derivedValuesByState.rules.delete(finished.state);
      deleteDerivedMemo(finished.state);
      finished.state.pendingDecision = legacyPending;
    }
    return finished;
  } catch (error) {
    if (error instanceof GameOver) throw error;
    rethrowFrozenWrite(error);
    return rejectRuntimeMove(state, move, unsupportedMove(error) ?? resolverReason(error));
  }
}
