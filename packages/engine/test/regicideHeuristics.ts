import type { GameState, Move, SeatId } from "../src/index.js";
import { attribute, cardAttribute, hand, zone } from "./regicideFixtures.js";

function numberAttribute(state: GameState, id: string): number {
  const value = attribute(state, id);
  if (typeof value !== "number") throw new Error(`Missing numeric attribute ${id}.`);
  return value;
}

function cardValue(state: GameState, id: string): number {
  const value = cardAttribute(state, id, "value");
  if (typeof value !== "number") throw new Error(`Missing value for ${id}.`);
  return value;
}

function handValue(state: GameState, seatId: SeatId): number {
  return hand(state, seatId).reduce((sum, id) => sum + cardValue(state, id), 0);
}

/** The scratch search's Regicide position score, parameterized by the evaluated seat. */
export function evaluateRegicide(state: GameState, seatId: SeatId): number {
  const castleDeck = zone(state, "castle-deck").componentIds.length;
  if (state.status === "ended") {
    return state.results?.[seatId] === "win" ? 1_000_000 : (12 - castleDeck) * 100;
  }
  return (
    (12 - castleDeck) * 100 +
    numberAttribute(state, "damageDealt") +
    handValue(state, seatId) * 0.8 +
    Math.min(20, zone(state, "tavern-deck").componentIds.length) * 0.6 +
    zone(state, "jester-pool").componentIds.length * 25
  );
}

/** Pay with the smallest single card that covers the damage, or the largest card. */
export function regicidePayment(state: GameState, moves: readonly Move[]): Move | null {
  const pending = state.pendingDecision;
  const damagePrompt =
    pending?.required === true &&
    pending.options.length > 0 &&
    pending.options.every(
      (move) => move.type === "component.move" && move.payload.toZoneId === "discard-pile",
    );
  if (!damagePrompt) return null;
  const owed = numberAttribute(state, "owed");
  const cards = moves
    .filter(
      (move) =>
        move.type === "component.move" &&
        move.payload.toZoneId === "discard-pile" &&
        typeof move.payload.componentId === "string",
    )
    .map((move) => ({ move, value: cardValue(state, String(move.payload.componentId)) }))
    .sort((left, right) => left.value - right.value);
  if (cards.length === 0) return null;
  return (cards.find((card) => card.value >= owed) ?? cards[cards.length - 1])!.move;
}
