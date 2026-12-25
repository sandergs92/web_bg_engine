import { apply } from "./apply.js";
import type { ApplyFunction, GameState, Move, SeatId } from "./types.js";

function cloneMove(move: Move): Move {
  return JSON.parse(JSON.stringify(move)) as Move;
}

/** Return only executable options for the seat currently being prompted. */
export function legalMoves(state: GameState, player: SeatId): Move[] {
  return legalMovesUsing(apply, state, player);
}

/** Internal: check the offered options with the given apply function. */
export function legalMovesUsing(
  applyMove: ApplyFunction,
  state: GameState,
  player: SeatId,
): Move[] {
  const pending = state.pendingDecision;
  if (
    pending === null ||
    pending.seatId !== player ||
    !state.seats.some((seat) => seat.id === player)
  ) {
    return [];
  }

  // The first new event proves that the answer or move was accepted.
  const accepted = pending.continuation === undefined ? "move.applied" : "decision.answered";
  const legal: Move[] = [];
  for (const option of pending.options) {
    // Runtime options can be malformed even though the persisted type is Move.
    if (
      option === null ||
      typeof option !== "object" ||
      Array.isArray(option) ||
      option.actor !== player
    ) {
      continue;
    }
    if (applyMove(state, option).events[0]?.type === accepted) {
      legal.push(cloneMove(option));
    }
  }
  return legal;
}
