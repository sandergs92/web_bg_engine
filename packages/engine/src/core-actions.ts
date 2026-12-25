import { evaluateExpression } from "./derived.js";
import type { ExpressionContext } from "./derived.js";
import { generateMoves } from "./generated-moves.js";
import type {
  CoreActionDefinition,
  GameEvent,
  GameState,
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

function actionContext(state: GameState, seat: SeatId): ExpressionContext {
  const event: GameEvent = {
    sequence: 0,
    actor: seat,
    type: "action",
    payload: {},
    visibility: "public",
    viewers: [],
    cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
  };
  return { state, event };
}

function currentPhase(state: GameState): PhaseDefinition | null {
  if (state.phasePointer === null) return null;
  const phase = state.project.phases.find((candidate) => candidate.id === state.phasePointer);
  if (phase === undefined) throw new Error(`Unknown current phase "${state.phasePointer}".`);
  return phase;
}

export function activeSeats(state: GameState): SeatId[] {
  if (state.project.phases.length === 0) return state.seats.map((seat) => seat.id);
  const value = evaluateExpression({ kind: "activeSeat" }, { state });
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

function budgetReached(state: GameState, phase: PhaseDefinition): boolean {
  if (phase.actionBudget === undefined) return false;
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
  return taken >= phase.actionBudget;
}

export function availableActions(state: GameState, seat: SeatId): AvailableAction[] {
  if (state.status === "ended") return [];
  if (!state.seats.some((candidate) => candidate.id === seat)) {
    throw new Error(`Unknown seat "${seat}".`);
  }
  const hasPhases = state.project.phases.length > 0;
  const phase = hasPhases ? currentPhase(state) : null;
  let actions = state.project.coreActions;
  if (hasPhases) {
    if (phase === null || !activeSeats(state).includes(seat)) return [];
    actions = actions.filter((action) => phase.legalMoveIds.includes(action.id));
  }
  const exhausted = phase !== null && budgetReached(state, phase);
  const result: AvailableAction[] = [];
  for (const action of actions) {
    const context = actionContext(state, seat);
    const condition = evaluateExpression(action.condition, context);
    if (typeof condition !== "boolean") {
      throw new TypeError(`Core action "${action.id}" condition must be boolean.`);
    }
    if (!condition) continue;
    const cost = actionCost(action, context);
    if (cost > 0 && action.costEffect == null) continue;
    if (exhausted && !action.budgetExempt) continue;
    const moves = generateMoves(action, seat, context);
    if (moves.length === 0) continue;
    result.push({ action, cost, budgetExempt: action.budgetExempt, moves });
  }
  return result;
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

export function matchAction(state: GameState, move: Move): AvailableAction | null {
  if (state.status === "ended" || !state.seats.some((seat) => seat.id === move.actor)) return null;
  for (const available of availableActions(state, move.actor)) {
    const matches = available.moves.some((candidate) =>
      candidate.actor === move.actor && candidate.type === move.type &&
      deepEqual(candidate.payload, move.payload),
    );
    if (matches) return available;
  }
  return null;
}
