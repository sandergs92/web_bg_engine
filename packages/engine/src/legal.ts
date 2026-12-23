import { apply } from "./apply.js";
import type { GameState, Move, SeatId } from "./types.js";

function cloneMove(move: Move): Move {
  return JSON.parse(JSON.stringify(move)) as Move;
}

/** Return only executable options for the seat currently being prompted. */
export function legalMoves(state: GameState, player: SeatId): Move[] {
  const pending = state.pendingDecision;
  if (
    pending === null ||
    pending.seatId !== player ||
    !state.seats.some((seat) => seat.id === player)
  ) {
    return [];
  }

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
    const result = apply(state, option);
    if (result.events[0]?.type === "move.applied") {
      legal.push(cloneMove(option));
    }
  }
  return legal;
}
