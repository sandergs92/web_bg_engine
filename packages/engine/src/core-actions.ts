import { evaluateExpression, ExpressionCycleError } from "./derived.js";
import type { ExpressionContext } from "./derived.js";
import { DerivedMemo, derivedMemoForState } from "./derived-memo.js";
import { runEffect } from "./effects.js";
import { rethrowFrozenWrite } from "./immutability.js";
import { generateMoves } from "./generated-moves.js";
import { modifierValue } from "./modifier-values.js";
import { projectFirstById, projectHasTopVisible } from "./project-definitions.js";
import { isVisible, moveVisibleTo, reportMovePayloadReads } from "./read-tracker.js";
import { legalSelection, matchOfferedMove } from "./selections.js";
import type { ReadTracker } from "./read-tracker.js";
import { isPrimitiveMove } from "./primitives.js";
import { createRun, GameOver, performMove, Suspended } from "./runtime.js";
import type { Run } from "./runtime.js";
import type {
  CoreActionDefinition,
  EntityId,
  EventCause,
  GameEvent,
  GameState,
  JsonValue,
  Move,
  PhaseDefinition,
  SeatId,
} from "./types.js";

export interface AvailableAction {
  action: CoreActionDefinition;
  cost: number;
  budgetExempt: boolean;
  moves: Move[];
}

function componentVisible(state: GameState, componentId: EntityId, seat: SeatId): boolean {
  const components = state.components.filter((candidate) => candidate.id === componentId);
  if (components.length !== 1) return false;
  const component = components[0]!;
  const memberships = state.zones.filter((zone) => zone.componentIds.includes(componentId));
  if (memberships.length !== 1 || memberships[0]!.id !== component.zoneId) return false;
  return isVisible(state, memberships[0]!, seat);
}

function selectionVisible(state: GameState, move: Move, seat: SeatId): boolean {
  return move.select === undefined ||
    move.select.of.every((componentId) => componentVisible(state, componentId, seat));
}

function actionContext(
  state: GameState,
  seat: SeatId,
  derivedStack?: readonly EntityId[],
  reads?: ReadTracker,
  derivedMemo?: DerivedMemo,
): ExpressionContext {
  const event: GameEvent = {
    sequence: 0,
    actor: seat,
    type: "action",
    payload: {},
    visibility: "public",
    viewers: [],
    cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
  };
  return {
    state,
    event,
    derivedMemo: derivedMemo ?? new DerivedMemo(),
    ...(derivedStack === undefined ? {} : { derivedStack }),
    ...(reads === undefined ? {} : { reads }),
  };
}

function currentPhase(state: GameState): PhaseDefinition | null {
  if (state.phasePointer === null) return null;
  const phase = projectFirstById(
    state.project,
    "phases",
    state.project.phases,
    state.phasePointer,
  );
  if (phase === undefined) throw new Error(`Unknown current phase "${state.phasePointer}".`);
  return phase;
}

export function activeSeats(
  state: GameState,
  derivedStack?: readonly EntityId[],
  reads?: ReadTracker,
  derivedMemo?: DerivedMemo,
): SeatId[] {
  if (state.project.phases.length === 0) return state.seats.map((seat) => seat.id);
  const value = evaluateExpression({ kind: "activeSeat" }, {
    state,
    derivedMemo: derivedMemo ?? new DerivedMemo(),
    ...(derivedStack === undefined ? {} : { derivedStack }),
    ...(reads === undefined ? {} : { reads }),
  });
  if (value === null) return [];
  let ids: string[];
  if (typeof value === "string") {
    ids = [value];
  } else if (Array.isArray(value) && value.every((id) => typeof id === "string")) {
    ids = value as string[];
  } else {
    throw new TypeError("activeSeat must evaluate to a seat ID, an array of seat IDs, or null.");
  }
  const known = new Set(state.seats.map((seat) => seat.id));
  for (const id of ids) {
    if (!known.has(id)) throw new Error(`activeSeat references unknown seat "${id}".`);
  }
  const active = new Set(ids);
  return state.seats.filter((seat) => active.has(seat.id)).map((seat) => seat.id);
}

function actionCost(action: CoreActionDefinition, context: ExpressionContext): number {
  const value = evaluateExpression(action.cost, context);
  if (value === null) return 0;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("Core action cost must be null or a nonnegative safe integer.");
  }
  return value === 0 ? 0 : value;
}

export function budgetReached(
  state: GameState,
  phase: PhaseDefinition,
  seat: SeatId,
  reads?: ReadTracker,
): boolean {
  const modified = modifierValue(state, phase.id, { seatId: seat }, reads);
  let budget = phase.actionBudget;
  if (modified !== undefined) {
    if (typeof modified !== "number" || !Number.isSafeInteger(modified) || modified < 0) {
      throw new RangeError(`Phase "${phase.id}" action budget modifier must be a nonnegative safe integer.`);
    }
    budget = modified;
  }
  if (budget === undefined) return false;
  const events = state.turnEvents ?? [];
  let start = 0;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]!;
    if (event.type === "phase.entered" && event.payload.phaseId === phase.id) {
      start = index + 1;
      break;
    }
  }
  let taken = 0;
  for (const event of events.slice(start)) {
    if (event.type === "action.taken" && event.payload.budgetExempt !== true) taken += 1;
  }
  return taken >= budget;
}

interface ActionModifierValue {
  condition?: boolean;
  budgetExempt?: boolean;
}

function actionModifier(
  state: GameState,
  action: CoreActionDefinition,
  seat: SeatId,
  reads?: ReadTracker,
): ActionModifierValue {
  const value = modifierValue(state, action.id, { seatId: seat }, reads);
  if (value === undefined) return {};
  if (typeof value === "boolean") return { condition: value };
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`Core action "${action.id}" modifier must be boolean or an object with condition and budgetExempt.`);
  }
  const record = value as Record<string, JsonValue>;
  if (Object.keys(record).some((key) => key !== "condition" && key !== "budgetExempt")) {
    throw new TypeError(`Core action "${action.id}" modifier object may contain only condition and budgetExempt.`);
  }
  const result: ActionModifierValue = {};
  for (const key of ["condition", "budgetExempt"] as const) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
    const field = record[key];
    if (typeof field !== "boolean") {
      throw new TypeError(`Core action "${action.id}" modifier ${key} must be boolean.`);
    }
    result[key] = field;
  }
  return result;
}

export function availableActions(
  state: GameState,
  seat: SeatId,
  derivedStack?: readonly EntityId[],
  reads?: ReadTracker,
  derivedMemo?: DerivedMemo,
  finishedState?: GameState,
): AvailableAction[] {
  const actionState = finishedState ?? state;
  const memo = derivedMemo ?? (finishedState === undefined
    ? new DerivedMemo()
    : derivedMemoForState(finishedState));
  if (actionState.status === "ended") return [];
  if (!actionState.seats.some((candidate) => candidate.id === seat)) {
    throw new Error(`Unknown seat "${seat}".`);
  }
  const cacheActions = finishedState !== undefined && reads === undefined &&
    derivedStack === undefined;
  if (cacheActions) {
    const cached = memo.getActions(seat);
    if (cached !== undefined) return cached;
  }
  const hasPhases = actionState.project.phases.length > 0;
  const phase = hasPhases ? currentPhase(actionState) : null;
  let actions = actionState.project.coreActions;
  if (hasPhases) {
    if (phase === null || !activeSeats(actionState, derivedStack, reads, memo).includes(seat)) {
      if (cacheActions) memo.setActions(seat, []);
      return [];
    }
    actions = actions.filter((action) => phase.legalMoveIds.includes(action.id));
  }
  const exhausted = phase !== null && budgetReached(actionState, phase, seat, reads);
  const result: AvailableAction[] = [];
  const hasTopVisible = projectHasTopVisible(actionState.project);
  const visibilityCache = hasTopVisible ? new Map<string, boolean>() : undefined;
  for (const action of actions) {
    const context = actionContext(actionState, seat, derivedStack, reads, memo);
    const originalCondition = evaluateExpression(action.condition, context);
    if (typeof originalCondition !== "boolean") {
      throw new TypeError(`Core action "${action.id}" condition must be boolean.`);
    }
    const modified = actionModifier(actionState, action, seat, reads);
    const condition = modified.condition ?? originalCondition;
    const budgetExempt = modified.budgetExempt ?? action.budgetExempt;
    if (!condition) continue;
    const cost = actionCost(action, context);
    if (cost > 0 && action.costEffect == null) continue;
    if (exhausted && !budgetExempt) continue;
    const generated = generateMoves(action, seat, context);
    let moves: Move[];
    if (hasTopVisible) {
      // A top-visible project needs component-level reads for every named piece.
      for (const move of generated) {
        reportMovePayloadReads(actionState, move.payload, reads);
        reportMovePayloadReads(actionState, move.select?.of, reads);
      }
      moves = generated.filter((move) =>
        moveVisibleTo(actionState, move, seat, visibilityCache)
      );
    } else {
      // Keep the original path byte-for-byte for projects without topVisible.
      for (const move of generated) reportMovePayloadReads(actionState, move.select?.of, reads);
      moves = generated.filter((move) => selectionVisible(actionState, move, seat));
    }
    if (moves.length === 0) continue;
    result.push({ action, cost, budgetExempt, moves });
  }
  if (cacheActions) memo.setActions(seat, result);
  return result;
}

export function actionCause(
  move: Move,
  actionId: string,
  effectId: string | null = null,
  parentSequence: number | null = null,
): EventCause {
  return {
    moveId: move.id,
    clauseId: null,
    effectId,
    parentSequence,
    rule: { kind: "coreAction", id: actionId },
  };
}

function actionEvent(move: Move, actionId: string): GameEvent {
  return {
    sequence: 0,
    actor: move.actor,
    type: move.type,
    cause: actionCause(move, actionId),
    payload: move.payload,
    visibility: "public",
    viewers: [],
  };
}

export function payActionCost(
  run: Run,
  available: AvailableAction,
  move: Move,
  event: GameEvent,
): void {
  const cost = available.action.costEffect;
  if (cost == null) return;
  runEffect(run, cost, {
    sourceComponentId: null,
    event,
    parameters: {},
    cause: actionCause(move, available.action.id),
  });
}

export function performActionPrimitive(
  run: Run,
  available: AvailableAction,
  move: Move,
  parentSequence: number | null,
): void {
  if (!isPrimitiveMove(move.type)) return;
  performMove(run, move, {
    authority: "player",
    actor: move.actor,
    cause: actionCause(move, available.action.id, null, parentSequence),
  });
}

/**
 * Try a cost and primitive on an isolated run. The transaction uses the
 * default suspended-cost behaviour; legality probes can treat it as payable.
 */
export function probeAction(
  state: GameState,
  available: AvailableAction,
  move: Move,
  event: GameEvent,
  suspendedCost: "error" | "payable" = "error",
  derivedStack?: readonly EntityId[],
  reads?: ReadTracker,
): GameEvent[] {
  reportMovePayloadReads(state, move.payload, reads);
  const scratch = createRun("move", state, move, []);
  if (derivedStack !== undefined) scratch.derivedStack = derivedStack;
  if (reads !== undefined) scratch.reads = reads;
  if (suspendedCost === "payable") {
    try {
      payActionCost(scratch, available, move, event);
    } catch (error) {
      if (!(error instanceof Suspended)) throw error;
    }
  } else {
    payActionCost(scratch, available, move, event);
  }
  const firstPrimitiveEvent = scratch.events.length;
  performActionPrimitive(scratch, available, move, null);
  return scratch.events.slice(firstPrimitiveEvent);
}

/** Whether any currently offered move can pay its cost and be performed. */
export function hasLegalMove(
  state: GameState,
  seat: SeatId,
  derivedStack: readonly EntityId[] = [],
  reads?: ReadTracker,
  derivedMemo?: DerivedMemo,
): boolean {
  // Budgets and probes can inspect turn events even without eventCount.
  reads?.eventCount?.();
  const available = availableActions(state, seat, derivedStack, reads, derivedMemo);
  for (const entry of available) {
    for (const offered of entry.moves) {
      const move = legalSelection(offered);
      if (move === null) continue;
      const event = actionEvent(move, entry.action.id);
      try {
        probeAction(state, entry, move, event, "payable", derivedStack, reads);
        return true;
      } catch (error) {
        if (error instanceof GameOver) return true;
        rethrowFrozenWrite(error);
        // apply would refuse this move too; a cycle is a mistake in the rules.
        if (error instanceof ExpressionCycleError) throw error;
      }
    }
  }
  return false;
}

export interface MatchedAction extends AvailableAction {
  move: Move;
}

export function matchActionWithMove(
  state: GameState,
  move: Move,
  derivedStack?: readonly EntityId[],
  reads?: ReadTracker,
  derivedMemo?: DerivedMemo,
  finishedState?: GameState,
): MatchedAction | null {
  const actionState = finishedState ?? state;
  if (actionState.status === "ended" || !actionState.seats.some((seat) => seat.id === move.actor)) {
    return null;
  }
  const memo = derivedMemo ?? (finishedState === undefined
    ? new DerivedMemo()
    : derivedMemoForState(finishedState));
  for (const available of availableActions(
    actionState, move.actor, derivedStack, reads, memo, finishedState,
  )) {
    for (const candidate of available.moves) {
      const matched = matchOfferedMove(candidate, move);
      if (matched !== null) return { ...available, move: matched };
    }
  }
  return null;
}

export function matchAction(
  state: GameState,
  move: Move,
  derivedStack?: readonly EntityId[],
  reads?: ReadTracker,
  derivedMemo?: DerivedMemo,
): AvailableAction | null {
  const matched = matchActionWithMove(state, move, derivedStack, reads, derivedMemo);
  if (matched === null) return null;
  const { move: _move, ...available } = matched;
  void _move;
  return available;
}
