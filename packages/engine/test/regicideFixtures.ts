// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";

import { apply, initializeGame, legalMoves, viewFor } from "../src/index.js";
import type { ApplyResult, GameState, JsonValue, Project, Seat, ZoneInstance } from "../src/index.js";
import { cloneState } from "../src/state-clone.js";

export const project = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/regicide.json", import.meta.url),
  "utf8",
)) as Project;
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
  return state.seats.find((seat) => seat.id === seatId)?.attributes
    .find((entry) => entry.definitionId === id)?.value;
}

export function cardAttribute(state: GameState, componentId: string, id: string): unknown {
  return state.components.find((entry) => entry.id === componentId)?.attributes
    .find((entry) => entry.definitionId === id)?.value;
}

export function hand(state: GameState, seatId: string): string[] {
  return zone(state, `hand::${seatId}`).componentIds;
}

export function setGameAttributes(
  state: GameState,
  values: Record<string, JsonValue>,
): GameState {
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
  const move = legalMoves(state, actor).find((candidate) =>
    candidate.type === "component.move" && candidate.payload.componentId === componentId);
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
  const move = pending.options.find((candidate) =>
    candidate.type === type && Object.entries(payload).every(([key, value]) =>
      JSON.stringify(candidate.payload[key]) === JSON.stringify(value)));
  if (move === undefined) throw new Error(`No ${type} answer with ${JSON.stringify(payload)}.`);
  return apply(state, move);
}

export function finishAttack(state: GameState): ApplyResult {
  return answer(state, "attack.done", { done: true });
}

export function playSingle(state: GameState, componentId: string, actor = "s1"): ApplyResult {
  const result = playCard(state, componentId, actor);
  if (result.state.pendingDecision?.options.some((move) => move.type === "attack.done")) {
    return finishAttack(result.state);
  }
  return result;
}

export function playCombo(state: GameState, componentIds: readonly string[], actor = "s1"): ApplyResult {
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

export function derivedValue(state: GameState, id: string, seatId = "s1"): unknown {
  return viewFor(state, seatId).derivedValues?.[id];
}

export function decline(state: GameState): ApplyResult {
  const pending = state.pendingDecision;
  if (pending === null) throw new Error("There is no pending prompt.");
  return apply(state, {
    id: "decline-required-choice", type: "decision.decline", actor: pending.seatId, payload: {},
  });
}
