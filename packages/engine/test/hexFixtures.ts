import {
  apply,
  createGenerator,
  evaluateExpression,
  initializeGame,
  legalMoves,
  possibleMoves,
  randomInteger,
} from "../src/index.js";
import type {
  ApplyResult,
  ComponentInstance,
  Expression,
  GameState,
  JsonValue,
  Move,
} from "../src/index.js";
import { cloneState } from "./cloneState.js";
import { layoutId, makeProject, makeSeats } from "./hex-table.mjs";

export { layoutId, makeProject, makeSeats, rules } from "./hex-table.mjs";

export interface Placement {
  seatId: string;
  row: number;
  column: number;
}

export function start(size = 7, seed = 7, boardId = "board"): ApplyResult {
  return initializeGame(
    makeProject(size, boardId), layoutId(size, boardId), makeSeats(), seed,
  );
}

export function zone(state: GameState, id: string) {
  const found = state.zones.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Missing zone ${id}.`);
  return found;
}

export function component(state: GameState, id: string): ComponentInstance {
  const found = state.components.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Missing component ${id}.`);
  return found;
}

export function gameValue(state: GameState, id: string): JsonValue {
  const found = state.attributes.find((entry) => entry.definitionId === id);
  if (found === undefined) throw new Error(`Missing game attribute ${id}.`);
  return found.value;
}

export function value(state: GameState, id: string, seatId: string): JsonValue {
  const expression: Expression = {
    kind: "derived",
    derivedValueId: id,
    seatId: { kind: "literal", value: seatId },
  };
  return evaluateExpression(expression, { state });
}

export function withGameValues(
  state: GameState,
  values: Record<string, JsonValue>,
): GameState {
  const next = cloneState(state);
  for (const [id, newValue] of Object.entries(values)) {
    const found = next.attributes.find((entry) => entry.definitionId === id);
    if (found === undefined) throw new Error(`Missing game attribute ${id}.`);
    found.value = newValue;
  }
  return next;
}

function syncPositions(state: GameState): void {
  for (const currentZone of state.zones) {
    currentZone.componentIds.forEach((id, index) => {
      component(state, id).position = index;
    });
  }
}

function putCounter(
  state: GameState,
  placement: Placement,
  boardId: string,
): void {
  const supplyId = `supply::${placement.seatId}`;
  const supply = zone(state, supplyId);
  const definitionId = placement.seatId === "s1" ? "red-counter" : "blue-counter";
  const id = supply.componentIds.find((candidate) =>
    component(state, candidate).definitionId === definitionId);
  if (id === undefined) throw new Error(`No counter left for ${placement.seatId}.`);
  supply.componentIds = supply.componentIds.filter((candidate) => candidate !== id);
  const counter = component(state, id);
  counter.zoneId = boardId;
  counter.cell = { row: placement.row, column: placement.column };
  zone(state, boardId).componentIds.push(id);
}

export interface ScenarioOptions {
  boardId?: string;
  currentSeat?: string;
  placed?: number;
  swapAllowed?: boolean;
}

export function scenario(
  placements: readonly Placement[],
  size = 3,
  options: ScenarioOptions = {},
): GameState {
  const boardId = options.boardId ?? "board";
  let state = cloneState(start(size, 7, boardId).state);
  for (const placement of placements) putCounter(state, placement, boardId);
  state = withGameValues(state, {
    currentSeat: options.currentSeat ?? "s1",
    placed: options.placed ?? placements.length,
    ...(options.swapAllowed === undefined ? {} : { swapAllowed: options.swapAllowed }),
  });
  state = cloneState(state);
  state.phasePointer = "turn";
  state.status = "playing";
  state.pendingDecision = null;
  delete state.phaseRequest;
  syncPositions(state);
  return state;
}

function sameCell(
  left: unknown,
  right: { row: number; column: number },
): boolean {
  if (typeof left !== "object" || left === null) return false;
  const cell = left as { row?: unknown; column?: unknown };
  return cell.row === right.row && cell.column === right.column;
}

export function moveAt(
  state: GameState,
  actor: string,
  row: number,
  column: number,
  action: "place" | "swap" = "place",
): Move {
  const candidates = legalMoves(state, actor);
  const found = candidates.find((candidate) => {
    if (action === "swap") return candidate.type === "custom.swap";
    return candidate.type === "component.move" && sameCell(candidate.payload.cell, { row, column });
  });
  if (found === undefined) {
    throw new Error(`No ${action} move for ${actor} at ${row},${column}.`);
  }
  return found;
}

export function playAt(
  state: GameState,
  actor: string,
  row: number,
  column: number,
): ApplyResult {
  return apply(state, moveAt(state, actor, row, column));
}

function refused(events: ApplyResult["events"]): boolean {
  return events.some((event) =>
    event.type === "move.rejected" || event.type === "move.cancelled");
}

export function randomPlayoutFrom(
  initial: GameState,
  seed: number,
  maximumSteps = 1000,
): { state: GameState; steps: number } {
  let state = initial;
  let random = createGenerator(seed);
  let steps = 0;
  while (state.status !== "ended" && steps < maximumSteps) {
    const actor = gameValue(state, "currentSeat");
    if (typeof actor !== "string") throw new Error("The current player is not set.");
    const offered = possibleMoves(state, actor);
    let advanced = false;
    while (offered.length > 0) {
      const choice = randomInteger(random, 0, offered.length - 1);
      random = choice.state;
      const result = apply(state, offered[choice.value]!, { values: "rules" });
      if (refused(result.events)) {
        offered.splice(choice.value, 1);
        continue;
      }
      state = result.state;
      steps += 1;
      advanced = true;
      break;
    }
    if (!advanced && state.status !== "ended") {
      throw new Error(`No legal move for ${actor} in random playout ${seed}.`);
    }
  }
  if (state.status !== "ended") throw new Error(`Random playout ${seed} did not end.`);
  const winners = Object.values(state.results ?? {}).filter((result) => result === "win");
  if (winners.length !== 1) throw new Error(`Random playout ${seed} has no unique winner.`);
  return { state, steps };
}
