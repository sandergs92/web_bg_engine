import {
  apply,
  createGenerator,
  evaluateExpression,
  initializeGame,
  possibleMoves,
  randomInteger,
  randomSelection,
} from "../src/index.js";
import type {
  ApplyResult,
  ComponentInstance,
  DerivedValuesMode,
  Expression,
  GameEvent,
  GameState,
  JsonValue,
  Move,
  Project,
  Seat,
  ZoneInstance,
} from "../src/index.js";
import { cloneState } from "./cloneState.js";
import {
  layoutId,
  makeProject as makeTableProject,
  makeSeats as makeTableSeats,
  rules,
} from "./town-table.mjs";

export { layoutId, rules };

export function makeProject(): Project {
  return makeTableProject() as Project;
}

export function makeSeats(count = 2): Seat[] {
  return makeTableSeats(count) as Seat[];
}

export function start(count = 2, seed = 7, setup = true): ApplyResult {
  return initializeGame(makeProject(), layoutId, makeSeats(count), seed, { setup });
}

export function zone(state: GameState, id: string): ZoneInstance {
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

export function seatValue(state: GameState, seatId: string, id: string): JsonValue {
  const seat = state.seats.find((entry) => entry.id === seatId);
  const found = seat?.attributes.find((entry) => entry.definitionId === id);
  if (found === undefined) throw new Error(`Missing seat attribute ${seatId}.${id}.`);
  return found.value;
}

export function value(state: GameState, id: string, seatId?: string): JsonValue {
  const expression: Expression =
    seatId === undefined
      ? { kind: "derived", derivedValueId: id }
      : { kind: "derived", derivedValueId: id, seatId: { kind: "literal", value: seatId } };
  return evaluateExpression(expression, { state });
}

export function withGameValues(state: GameState, values: Record<string, JsonValue>): GameState {
  const next = cloneState(state);
  for (const [id, newValue] of Object.entries(values)) {
    const found = next.attributes.find((entry) => entry.definitionId === id);
    if (found === undefined) throw new Error(`Missing game attribute ${id}.`);
    found.value = newValue;
  }
  return next;
}

export function withSeatValues(
  state: GameState,
  seatId: string,
  values: Record<string, JsonValue>,
): GameState {
  const next = cloneState(state);
  const seat = next.seats.find((entry) => entry.id === seatId);
  if (seat === undefined) throw new Error(`Missing seat ${seatId}.`);
  for (const [id, newValue] of Object.entries(values)) {
    const found = seat.attributes.find((entry) => entry.definitionId === id);
    if (found === undefined) throw new Error(`Missing seat attribute ${seatId}.${id}.`);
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

export function putCard(
  state: GameState,
  componentId: string,
  seatId: string,
  target: "town" | "landmarks" = "town",
  stateId?: string,
): GameState {
  const next = cloneState(state);
  const piece = component(next, componentId);
  const oldZone = zone(next, piece.zoneId);
  oldZone.componentIds = oldZone.componentIds.filter((id) => id !== componentId);
  const destinationId = `${target}::${seatId}`;
  const destination = zone(next, destinationId);
  piece.zoneId = destinationId;
  piece.cell = null;
  piece.position = destination.componentIds.length;
  if (stateId !== undefined) piece.state = stateId;
  destination.componentIds.push(componentId);
  syncPositions(next);
  return next;
}

export function atPhase(state: GameState, phase: string, currentSeat: string): GameState {
  const next = cloneState(state);
  next.phasePointer = phase;
  next.status = "playing";
  next.pendingDecision = null;
  next.turnEvents = [];
  delete next.phaseRequest;
  const current = next.attributes.find((entry) => entry.definitionId === "currentSeat");
  if (current === undefined) throw new Error("Missing game attribute currentSeat.");
  current.value = currentSeat;
  return next;
}

export function withDice(state: GameState, faces: readonly number[]): GameState {
  if (faces.length < 1 || faces.length > 2 || faces.some((face) => face < 1 || face > 6)) {
    throw new Error("A scenario needs one or two dice faces from 1 to 6.");
  }
  const next = cloneState(state);
  const diceZone = zone(next, "dice");
  diceZone.componentIds = ["die-1", "die-2"];
  for (const [index, id] of ["die-1", "die-2"].entries()) {
    const piece = component(next, id);
    piece.zoneId = "dice";
    piece.position = index;
    piece.state = index < faces.length ? `face-${faces[index]}` : null;
  }
  const count = next.attributes.find((entry) => entry.definitionId === "diceCount");
  if (count === undefined) throw new Error("Missing game attribute diceCount.");
  count.value = faces.length;
  syncPositions(next);
  return next;
}

export function withGenerator(state: GameState, seed: number): GameState {
  const next = cloneState(state);
  next.generator = createGenerator(seed);
  return next;
}

export interface ScenarioOptions {
  seatCount?: number;
  currentSeat?: string;
  phase?: string;
  dice?: readonly number[];
  coins?: Record<string, number>;
  game?: Record<string, JsonValue>;
}

export function scenario(options: ScenarioOptions = {}): GameState {
  const seatCount = options.seatCount ?? 2;
  const currentSeat = options.currentSeat ?? "s1";
  const dice = options.dice ?? [1, 2];
  if (dice.length < 1 || dice.length > 2 || dice.some((face) => face < 1 || face > 6)) {
    throw new Error("A scenario needs one or two dice faces from 1 to 6.");
  }
  let state = start(seatCount, 7, false).state;
  state = withGameValues(state, {
    currentSeat,
    diceCount: dice.length,
    rolledAgain: false,
    extraTurn: false,
    ...(options.game ?? {}),
  });
  for (const seat of makeSeats(seatCount)) {
    state = withSeatValues(state, seat.id, { coins: options.coins?.[seat.id] ?? 3 });
  }
  const next = cloneState(state);
  next.phasePointer = options.phase ?? "income";
  next.status = "playing";
  next.pendingDecision = null;
  delete next.phaseRequest;
  const diceZone = zone(next, "dice");
  diceZone.componentIds = ["die-1", "die-2"];
  for (const [index, id] of ["die-1", "die-2"].entries()) {
    const piece = component(next, id);
    piece.zoneId = "dice";
    piece.position = index;
    piece.state = index < dice.length ? `face-${dice[index]}` : null;
  }
  syncPositions(next);
  return next;
}

export function offered(state: GameState, actionId: string, seatId: string): Move {
  const move = possibleMoves(state, seatId).find(
    (candidate) => candidate.id.startsWith(`${actionId}:`) || candidate.id === actionId,
  );
  if (move === undefined) throw new Error(`No offered move for ${actionId} by ${seatId}.`);
  return move;
}

export function applyAction(
  state: GameState,
  actionId: string,
  seatId: string,
  payload: Record<string, JsonValue> = {},
): ApplyResult {
  const move = offered(state, actionId, seatId);
  return apply(state, { ...move, payload: { ...move.payload, ...payload } });
}

/** Enter income through the normal go-on action, so phase triggers really run. */
export function enterIncome(state: GameState): ApplyResult {
  const acting =
    typeof gameValue(state, "currentSeat") === "string"
      ? (gameValue(state, "currentSeat") as string)
      : "s1";
  const before = cloneState(state);
  before.phasePointer = "again-step";
  before.pendingDecision = null;
  before.turnEvents = [];
  delete before.phaseRequest;
  return applyAction(before, "go-on", acting);
}

function refused(events: ApplyResult["events"]): boolean {
  return events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
}

function moveKey(move: Move): string {
  return JSON.stringify({ id: move.id, type: move.type, payload: move.payload });
}

export function randomPlayoutFrom(
  initial: GameState,
  seed: number,
  maximumSteps = 2000,
  initialEvents: readonly GameEvent[] = [],
  values: DerivedValuesMode = "rules",
  recordRefused = false,
): { state: GameState; steps: number; ended: boolean; moves: Move[]; events: GameEvent[] } {
  let state = initial;
  let random = createGenerator(seed);
  let steps = 0;
  const moves: Move[] = [];
  const events = [...initialEvents];
  let refusedMoves = new Set<string>();
  let context = "";
  while (state.status !== "ended" && steps < maximumSteps) {
    const pendingSeat = state.pendingDecision?.seatId;
    const current = gameValue(state, "currentSeat");
    const actor = pendingSeat ?? (typeof current === "string" ? current : null);
    if (actor === null) throw new Error("The acting player is not set.");
    const nextContext = `${state.phasePointer ?? ""}:${actor}:${state.pendingDecision?.id ?? ""}`;
    if (nextContext !== context) {
      context = nextContext;
      refusedMoves = new Set<string>();
    }
    const offeredMoves = possibleMoves(state, actor).filter(
      (move) => !refusedMoves.has(moveKey(move)),
    );
    if (offeredMoves.length === 0) {
      throw new Error(`No legal move for ${actor} in random playout ${seed}.`);
    }
    const choice = randomInteger(random, 0, offeredMoves.length - 1);
    random = choice.state;
    const selected = randomSelection(offeredMoves[choice.value]!, random);
    random = selected.state;
    const result = apply(state, selected.move, { values });
    if (refused(result.events)) {
      if (recordRefused) {
        state = result.state;
        moves.push(selected.move);
        events.push(...result.events);
        steps += 1;
      }
      refusedMoves.add(moveKey(selected.move));
      continue;
    }
    state = result.state;
    moves.push(selected.move);
    events.push(...result.events);
    steps += 1;
    refusedMoves = new Set<string>();
  }
  return { state, steps, ended: state.status === "ended", moves, events };
}
