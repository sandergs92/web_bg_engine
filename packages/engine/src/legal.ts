import { apply } from "./apply.js";
import { availableActions } from "./core-actions.js";
import { usesRuleRuntime } from "./transaction.js";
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
  if (!state.seats.some((seat) => seat.id === player)) return [];
  if (pending === null) {
    if (state.status === "ended" || !usesRuleRuntime(state.project)) return [];
    const available: Move[] = [];
    for (const entry of availableActions(state, player)) available.push(...entry.moves);
    return available.filter((move) => {
      const result = applyMove(state, move);
      return !result.events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
    }).map(cloneMove);
  }
  if (pending.seatId !== player) return [];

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
    const result = applyMove(state, option);
    if (pending.continuation !== undefined) {
      // An accepted answer is legal even if it cancels the move it responds to.
      if (result.events[0]?.type === "decision.answered") legal.push(cloneMove(option));
      continue;
    }
    if (result.events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled")) continue;
    const applied = result.events.some((event) => event.type === "move.applied" || event.type === "move.replaced");
    const suspendedInWhen = result.state.pendingDecision?.continuation !== undefined && !applied;
    if (applied || suspendedInWhen) legal.push(cloneMove(option));
  }
  return legal;
}
