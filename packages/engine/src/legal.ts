import { apply } from "./apply.js";
import { availableActions } from "./core-actions.js";
import { derivedMemoForState } from "./derived-memo.js";
import { legalSelection } from "./selections.js";
import { usesRuleRuntime } from "./transaction.js";
import type { ApplyFunction, GameState, Move, SeatId } from "./types.js";

function cloneMove(move: Move): Move {
  return JSON.parse(JSON.stringify(move)) as Move;
}

/**
 * List available moves without trying them. Returned moves may be shared;
 * callers must not change them.
 */
export function possibleMoves(state: GameState, player: SeatId): Move[] {
  if (!state.seats.some((seat) => seat.id === player) || state.status === "ended") return [];
  const pending = state.pendingDecision;
  if (pending !== null) {
    if (pending.seatId !== player) return [];
    // Runtime options can be malformed even though the persisted type is Move.
    return pending.options.filter((option) =>
      option !== null && typeof option === "object" && !Array.isArray(option) && option.actor === player);
  }
  if (!usesRuleRuntime(state.project)) return [];
  const available: Move[] = [];
  const derivedMemo = derivedMemoForState(state);
  for (const entry of availableActions(
    state, player, undefined, undefined, derivedMemo, state,
  )) {
    available.push(...entry.moves);
  }
  return available;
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
  const possible = possibleMoves(state, player);
  const pending = state.pendingDecision;
  const legal: Move[] = [];
  for (const offered of possible) {
    const move = legalSelection(offered);
    if (move === null) continue;
    const result = applyMove(state, move);
    if (pending === null) {
      if (!result.events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled")) {
        legal.push(cloneMove(move));
      }
      continue;
    }
    if (pending.continuation !== undefined) {
      // An accepted answer is legal even if it cancels the move it responds to.
      if (result.events[0]?.type === "decision.answered") legal.push(cloneMove(move));
      continue;
    }
    if (result.events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled")) continue;
    const applied = result.events.some((event) => event.type === "move.applied" || event.type === "move.replaced");
    const suspendedInWhen = result.state.pendingDecision?.continuation !== undefined && !applied;
    if (applied || suspendedInWhen) legal.push(cloneMove(move));
  }
  return legal;
}
