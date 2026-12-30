import { activeSeats, budgetReached } from "./core-actions.js";
import { evaluateExpression } from "./derived.js";
import { DerivedMemo } from "./derived-memo.js";
import { projectFirstById } from "./project-definitions.js";
import { emit } from "./runtime.js";
import type { Run } from "./runtime.js";
import { finishGame } from "./scoring.js";
import { openWindow } from "./windows.js";
import type { WindowTrigger } from "./windows.js";
import type {
  EntityId,
  EventCause,
  GameEvent,
  PhaseDefinition,
} from "./types.js";

function phaseById(run: Run, phaseId: EntityId): PhaseDefinition {
  const phase = projectFirstById(
    run.state.project,
    "phases",
    run.state.project.phases,
    phaseId,
  );
  if (phase === undefined) throw new Error(`Unknown phase "${phaseId}".`);
  return phase;
}

function phaseCause(phase: PhaseDefinition): EventCause {
  return {
    moveId: null,
    clauseId: null,
    effectId: null,
    parentSequence: null,
    rule: { kind: "phase", id: phase.id },
  };
}

function phasePath(run: Run, phaseId: EntityId): PhaseDefinition[] {
  const result: PhaseDefinition[] = [];
  const seen = new Set<EntityId>();
  let current: PhaseDefinition | null = phaseById(run, phaseId);
  while (current !== null) {
    if (seen.has(current.id)) throw new Error(`Phase parent graph contains a cycle at "${current.id}".`);
    seen.add(current.id);
    result.unshift(current);
    current = current.parentId === null ? null : phaseById(run, current.parentId);
  }
  return result;
}

function firstChild(run: Run, phase: PhaseDefinition): PhaseDefinition | null {
  return run.state.project.phases.find((candidate) => candidate.parentId === phase.id) ?? null;
}

function hasEnteredTurn(run: Run): boolean {
  return (run.state.turnEvents ?? []).some((event) =>
    event.type === "turn.changed" ||
    (event.type === "phase.entered" && event.payload.kind === "turn"));
}

function handleTurn(run: Run, phase: PhaseDefinition): void {
  const previous = run.state.turn ?? 1;
  if (!hasEnteredTurn(run) && previous === 1) {
    run.state.turn = 1;
    return;
  }
  const turn = previous + 1;
  run.state.turn = turn;
  run.state.turnEvents = [];
  emit(run, {
    type: "turn.changed",
    actor: null,
    cause: phaseCause(phase),
    payload: { previous, turn },
  });
}

function enterOne(run: Run, phase: PhaseDefinition): void {
  run.state.phasePointer = phase.id;
  if (phase.kind === "turn") handleTurn(run, phase);
  const cause = phaseCause(phase);
  const event: GameEvent = {
    sequence: 0,
    actor: null,
    type: "phase",
    cause,
    payload: { phaseId: phase.id, kind: phase.kind },
    visibility: "public",
    viewers: [],
  };
  const trigger: WindowTrigger = { type: "phase", isPhase: true, event, cause };
  openWindow(run, "when", trigger);
  emit(run, {
    type: "phase.entered",
    actor: null,
    cause,
    payload: { phaseId: phase.id, kind: phase.kind, nextPhaseId: phase.nextPhaseId },
  });
  openWindow(run, "after", trigger);
  if (phase.kind === "end") {
    const scoring = run.state.project.scoring;
    if (scoring === undefined) throw new Error("An end phase requires scoring.");
    finishGame(run, scoring.endReason);
  }
}

export interface PhaseTransition {
  nextPhaseId: EntityId;
  /** The phase that ended; it is always left, even if the next one is inside it. */
  endedPhaseId: EntityId;
}

/** Enter a target and its first-child chain, leaving the old branch as needed. */
export function enterPhase(run: Run, phaseId: EntityId, endedPhaseId?: EntityId): void {
  delete run.state.phaseRequest;
  const target = phaseById(run, phaseId);
  const currentPath = run.state.phasePointer === null
    ? []
    : phasePath(run, run.state.phasePointer);
  const targetPath = phasePath(run, target.id);
  const activeTarget = currentPath.findIndex((phase) => phase.id === target.id);
  let staying = 0;
  if (activeTarget >= 0) {
    staying = activeTarget;
  } else {
    while (staying < currentPath.length && staying < targetPath.length &&
      currentPath[staying]!.id === targetPath[staying]!.id) staying += 1;
  }

  const ended = currentPath.findIndex((phase) => phase.id === endedPhaseId);
  if (ended >= 0) staying = Math.min(staying, ended);

  for (let index = currentPath.length - 1; index >= staying; index -= 1) {
    const phase = currentPath[index]!;
    run.state.phasePointer = phase.parentId;
    emit(run, {
      type: "phase.exited",
      actor: null,
      cause: phaseCause(phase),
      payload: { phaseId: phase.id, kind: phase.kind, nextPhaseId: phase.nextPhaseId },
    });
  }

  for (const phase of targetPath.slice(staying)) {
    enterOne(run, phase);
    if (run.state.phaseRequest !== undefined) return;
  }

  let parent = target;
  while (run.state.phaseRequest === undefined) {
    const child = firstChild(run, parent);
    if (child === null) break;
    enterOne(run, child);
    parent = child;
  }
}

function budgetUsedUp(run: Run, phase: PhaseDefinition): boolean {
  const active = activeSeats(run.state, undefined, run.reads);
  const seats = active.length > 0 ? active : run.state.seats.map((seat) => seat.id);
  return seats.length > 0 && seats.every((seat) => budgetReached(run.state, phase, seat, run.reads));
}

function transitionFrom(phase: PhaseDefinition): PhaseTransition | null {
  return phase.nextPhaseId === null
    ? null
    : { nextPhaseId: phase.nextPhaseId, endedPhaseId: phase.id };
}

/** Find the next authored phase without consuming a requested transition. */
export function findTransition(run: Run): PhaseTransition | null {
  if (run.state.phasePointer === null) return null;
  const request = run.state.phaseRequest;
  if (request !== undefined) {
    return { nextPhaseId: request.nextPhaseId, endedPhaseId: run.state.phasePointer };
  }
  const current = phaseById(run, run.state.phasePointer);
  if (current.kind === "end") return null;

  for (const phase of phasePath(run, current.id)) {
    if (phase.endCondition === null) continue;
    const value = evaluateExpression(phase.endCondition, {
      state: run.state,
      derivedMemo: new DerivedMemo(),
      ...(run.derivedStack === undefined ? {} : { derivedStack: run.derivedStack }),
      ...(run.reads === undefined ? {} : { reads: run.reads }),
    });
    if (typeof value !== "boolean") {
      throw new TypeError(`Phase "${phase.id}" endCondition must be boolean.`);
    }
    if (value) return transitionFrom(phase);
  }

  if (current.endCondition === null) {
    const hasChildren = firstChild(run, current) !== null;
    const automatic = budgetUsedUp(run, current) ||
      (!hasChildren && current.legalMoveIds.length === 0);
    if (automatic) return transitionFrom(current);
  }
  return null;
}
