// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";

import { apply, initializeGame, legalMoves, viewFor } from "../src/index.js";
import type {
  ApplyResult,
  GameEvent,
  GameState,
  JsonValue,
  Move,
  Project,
  Seat,
  ZoneInstance,
} from "../src/index.js";
import { cloneState } from "./cloneState.js";

export const project = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/regicide.json", import.meta.url),
    "utf8",
  ),
) as Project;
export const layoutId = "regicide-layout";

export function seats(count = 2): Seat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "human",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}

export function start(count = 2, seed = 7): ApplyResult {
  return initializeGame(project, layoutId, seats(count), seed);
}

export function zone(state: GameState, id: string): ZoneInstance {
  const found = state.zones.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Missing zone ${id}.`);
  return found;
}

export function attribute(state: GameState, id: string): unknown {
  return state.attributes.find((entry) => entry.definitionId === id)?.value;
}

export function seatAttribute(state: GameState, seatId: string, id: string): unknown {
  return state.seats
    .find((seat) => seat.id === seatId)
    ?.attributes.find((entry) => entry.definitionId === id)?.value;
}

export function cardAttribute(state: GameState, componentId: string, id: string): unknown {
  return state.components
    .find((entry) => entry.id === componentId)
    ?.attributes.find((entry) => entry.definitionId === id)?.value;
}

export function hand(state: GameState, seatId: string): string[] {
  return zone(state, `hand::${seatId}`).componentIds;
}

export function setGameAttributes(state: GameState, values: Record<string, JsonValue>): GameState {
  const next = cloneState(state);
  for (const [id, value] of Object.entries(values)) {
    const found = next.attributes.find((entry) => entry.definitionId === id);
    if (found === undefined) throw new Error(`Missing game attribute ${id}.`);
    found.value = value;
  }
  return next;
}

/**
 * Set each named zone to exactly the supplied card IDs on a state copy.
 * Cards displaced from those zones go to jesterBox, which keeps the scenario
 * lossless without requiring every unrelated card to be listed.
 */
export function putCards(
  state: GameState,
  placements: Record<string, readonly string[]>,
  fallbackZone = "jesterBox",
): GameState {
  const next = cloneState(state);
  const requested = new Map<string, string>();
  for (const [zoneId, cardIds] of Object.entries(placements)) {
    zone(next, zoneId);
    for (const cardId of cardIds) {
      if (!next.components.some((component) => component.id === cardId)) {
        throw new Error(`Unknown card ${cardId}.`);
      }
      if (requested.has(cardId)) throw new Error(`Card ${cardId} was placed twice.`);
      requested.set(cardId, zoneId);
    }
  }
  zone(next, fallbackZone);
  if (Object.hasOwn(placements, fallbackZone)) {
    throw new Error("The fallback zone cannot also be a placement zone.");
  }
  const affected = new Set(Object.keys(placements));
  const displaced: string[] = [];
  for (const current of next.zones) {
    const kept: string[] = [];
    for (const cardId of current.componentIds) {
      if (requested.has(cardId)) continue;
      if (affected.has(current.id)) displaced.push(cardId);
      else kept.push(cardId);
    }
    current.componentIds = kept;
  }
  zone(next, fallbackZone).componentIds.push(...displaced);
  for (const [zoneId, cardIds] of Object.entries(placements)) {
    zone(next, zoneId).componentIds.push(...cardIds);
  }
  for (const current of next.zones) {
    for (const [index, cardId] of current.componentIds.entries()) {
      const component = next.components.find((entry) => entry.id === cardId);
      if (component === undefined) throw new Error(`Missing card ${cardId}.`);
      component.zoneId = current.id;
      component.position = index;
    }
  }
  return next;
}

export function playCard(state: GameState, componentId: string, actor = "s1"): ApplyResult {
  const move = legalMoves(state, actor).find(
    (candidate) =>
      candidate.type === "component.move" && candidate.payload.componentId === componentId,
  );
  if (move === undefined) throw new Error(`No legal play for ${componentId} by ${actor}.`);
  return apply(state, move);
}

/** Answer the pending prompt by type and a subset of its payload. */
export function answer(
  state: GameState,
  type: string,
  payload: Record<string, unknown> = {},
): ApplyResult {
  const pending = state.pendingDecision;
  if (pending === null) throw new Error("There is no pending prompt.");
  const move = pending.options.find(
    (candidate) =>
      candidate.type === type &&
      Object.entries(payload).every(
        ([key, value]) => JSON.stringify(candidate.payload[key]) === JSON.stringify(value),
      ),
  );
  if (move === undefined) throw new Error(`No ${type} answer with ${JSON.stringify(payload)}.`);
  return apply(state, move);
}

export function finishAttack(state: GameState): ApplyResult {
  return answer(state, "attack.done", { done: true });
}

function isDamagePrompt(state: GameState): boolean {
  const pending = state.pendingDecision;
  return (
    pending?.required === true &&
    pending.options.length > 0 &&
    pending.options.every(
      (move) => move.type === "component.move" && move.payload.toZoneId === "discard-pile",
    )
  );
}

/** Pay a pending damage prompt with real card answers, highest value first. */
export function payPendingDamage(result: ApplyResult): ApplyResult {
  let state = result.state;
  const events = [...result.events];
  while (isDamagePrompt(state)) {
    const pending = state.pendingDecision!;
    const option = [...pending.options].sort((left, right) => {
      const leftValue = cardAttribute(state, String(left.payload.componentId), "value") as number;
      const rightValue = cardAttribute(state, String(right.payload.componentId), "value") as number;
      return rightValue - leftValue;
    })[0]!;
    const paid = apply(state, option);
    events.push(...paid.events);
    state = paid.state;
  }
  return { state, events };
}

export function playSingle(state: GameState, componentId: string, actor = "s1"): ApplyResult {
  const result = playCard(state, componentId, actor);
  if (result.state.pendingDecision?.options.some((move) => move.type === "attack.done")) {
    return finishAttack(result.state);
  }
  return result;
}

export function playCombo(
  state: GameState,
  componentIds: readonly string[],
  actor = "s1",
): ApplyResult {
  let result = playCard(state, componentIds[0]!, actor);
  for (const componentId of componentIds.slice(1)) {
    if (result.state.pendingDecision === null) {
      throw new Error(`The attack ended before ${componentId} could join.`);
    }
    result = answer(result.state, "component.move", { componentId });
  }
  if (result.state.pendingDecision?.options.some((move) => move.type === "attack.done")) {
    return finishAttack(result.state);
  }
  return result;
}

export function playSingleAndPay(state: GameState, componentId: string, actor = "s1"): ApplyResult {
  return payPendingDamage(playSingle(state, componentId, actor));
}

export function playComboAndPay(
  state: GameState,
  componentIds: readonly string[],
  actor = "s1",
): ApplyResult {
  return payPendingDamage(playCombo(state, componentIds, actor));
}

export function setSeatAttributes(
  state: GameState,
  values: Record<string, Record<string, JsonValue>>,
): GameState {
  const next = cloneState(state);
  for (const [seatId, attributes] of Object.entries(values)) {
    const seat = next.seats.find((entry) => entry.id === seatId);
    if (seat === undefined) throw new Error(`Missing seat ${seatId}.`);
    for (const [id, value] of Object.entries(attributes)) {
      const found = seat.attributes.find((entry) => entry.definitionId === id);
      if (found === undefined) throw new Error(`Missing seat attribute ${id}.`);
      found.value = value;
    }
  }
  return next;
}

/** Record real moves and answers so a scenario can be replayed exactly. */
export function driver(initial: GameState) {
  let state = initial;
  const moves: Move[] = [];
  const events: GameEvent[] = [];
  const take = (actor: string, type: string, payload: Record<string, unknown> = {}) => {
    const pending = state.pendingDecision;
    const candidates = pending === null ? legalMoves(state, actor) : pending.options;
    const move = candidates.find(
      (candidate) =>
        candidate.type === type &&
        Object.entries(payload).every(
          ([key, value]) => JSON.stringify(candidate.payload[key]) === JSON.stringify(value),
        ),
    );
    if (move === undefined) throw new Error(`No ${type} move for ${actor}.`);
    const result = apply(state, move);
    moves.push(move);
    events.push(...result.events);
    state = result.state;
  };
  const pay = (componentId?: string) => {
    const pending = state.pendingDecision;
    if (pending === null) throw new Error("There is no pending damage prompt.");
    const options = pending.options.filter(
      (candidate) =>
        candidate.type === "component.move" && candidate.payload.toZoneId === "discard-pile",
    );
    const option =
      componentId === undefined
        ? [...options].sort(
            (left, right) =>
              (cardAttribute(state, String(right.payload.componentId), "value") as number) -
              (cardAttribute(state, String(left.payload.componentId), "value") as number),
          )[0]
        : options.find((candidate) => candidate.payload.componentId === componentId);
    if (option === undefined) throw new Error(`No damage payment for ${componentId ?? "a card"}.`);
    take(pending.seatId, option.type, option.payload);
  };
  return {
    take,
    pay,
    moves,
    events,
    get state() {
      return state;
    },
  };
}

export function derivedValue(state: GameState, id: string, seatId = "s1"): unknown {
  return viewFor(state, seatId).derivedValues?.[id];
}

export function decline(state: GameState): ApplyResult {
  const pending = state.pendingDecision;
  if (pending === null) throw new Error("There is no pending prompt.");
  return apply(state, {
    id: "decline-required-choice",
    type: "decision.decline",
    actor: pending.seatId,
    payload: {},
  });
}
