import { evaluateExpression, ExpressionCycleError } from "./derived.js";
import type { ExpressionContext } from "./derived.js";
import { runEffect } from "./effects.js";
import { generateMoves } from "./generated-moves.js";
import { modifierValue } from "./modifier-values.js";
import { reportMovePayloadReads } from "./read-tracker.js";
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

function actionContext(
  state: GameState,
  seat: SeatId,
  derivedStack?: readonly EntityId[],
  reads?: ReadTracker,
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
    ...(derivedStack === undefined ? {} : { derivedStack }),
    ...(reads === undefined ? {} : { reads }),
  };
}

function currentPhase(state: GameState): PhaseDefinition | null {
  if (state.phasePointer === null) return null;
  const phase = state.project.phases.find((candidate) => candidate.id === state.phasePointer);
  if (phase === undefined) throw new Error(`Unknown current phase "${state.phasePointer}".`);
  return phase;
}

export function activeSeats(
  state: GameState,
  derivedStack?: readonly EntityId[],
  reads?: ReadTracker,
): SeatId[] {
  if (state.project.phases.length === 0) return state.seats.map((seat) => seat.id);
  const value = evaluateExpression({ kind: "activeSeat" }, {
    state,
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
): AvailableAction[] {
  if (state.status === "ended") return [];
  if (!state.seats.some((candidate) => candidate.id === seat)) {
    throw new Error(`Unknown seat "${seat}".`);
  }
  const hasPhases = state.project.phases.length > 0;
  const phase = hasPhases ? currentPhase(state) : null;
  let actions = state.project.coreActions;
  if (hasPhases) {
    if (phase === null || !activeSeats(state, derivedStack, reads).includes(seat)) return [];
    actions = actions.filter((action) => phase.legalMoveIds.includes(action.id));
  }
  const exhausted = phase !== null && budgetReached(state, phase, seat, reads);
  const result: AvailableAction[] = [];
  for (const action of actions) {
    const context = actionContext(state, seat, derivedStack, reads);
    const originalCondition = evaluateExpression(action.condition, context);
    if (typeof originalCondition !== "boolean") {
      throw new TypeError(`Core action "${action.id}" condition must be boolean.`);
    }
    const modified = actionModifier(state, action, seat, reads);
    const condition = modified.condition ?? originalCondition;
    const budgetExempt = modified.budgetExempt ?? action.budgetExempt;
    if (!condition) continue;
    const cost = actionCost(action, context);
    if (cost > 0 && action.costEffect == null) continue;
    if (exhausted && !budgetExempt) continue;
    const moves = generateMoves(action, seat, context);
    if (moves.length === 0) continue;
    result.push({ action, cost, budgetExempt, moves });
  }
  return result;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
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
    payload: cloneJson(move.payload),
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
): boolean {
  const available = availableActions(state, seat, derivedStack, reads);
  for (const entry of available) {
    for (const move of entry.moves) {
      const event = actionEvent(move, entry.action.id);
      try {
        probeAction(state, entry, move, event, "payable", derivedStack, reads);
        return true;
      } catch (error) {
        if (error instanceof GameOver) return true;
        // apply would refuse this move too; a cycle is a mistake in the rules.
        if (error instanceof ExpressionCycleError) throw error;
      }
    }
  }
  return false;
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((value, index) => deepEqual(value, right[index]));
  }
  const leftObject = left as Record<string, unknown>;
  const rightObject = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftObject);
  const rightKeys = Object.keys(rightObject);
  return leftKeys.length === rightKeys.length && leftKeys.every((key) =>
    Object.prototype.hasOwnProperty.call(rightObject, key) &&
    deepEqual(leftObject[key], rightObject[key]),
  );
}

export function matchAction(
  state: GameState,
  move: Move,
  derivedStack?: readonly EntityId[],
  reads?: ReadTracker,
): AvailableAction | null {
  if (state.status === "ended" || !state.seats.some((seat) => seat.id === move.actor)) return null;
  for (const available of availableActions(state, move.actor, derivedStack, reads)) {
    const matches = available.moves.some((candidate) =>
      candidate.actor === move.actor && candidate.type === move.type &&
      deepEqual(candidate.payload, move.payload),
    );
    if (matches) return available;
  }
  return null;
}
