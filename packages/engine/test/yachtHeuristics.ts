import type { GameState, Move, SeatId } from "../src/index.js";
import { withSelection } from "../src/selections.js";
import { component, diceIds, gameValue } from "./yachtFixtures.js";

export function expectedSeat(state: GameState): SeatId {
  const pending = state.pendingDecision?.seatId;
  if (pending !== null && pending !== undefined) return pending;
  const current = gameValue(state, "currentSeat");
  if (typeof current === "string" && current.length > 0) return current;
  return state.seats[0]!.id;
}

function dieValue(state: GameState, id: string): number {
  const piece = component(state, id);
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === piece.definitionId,
  );
  if (definition?.appearance?.kind !== "die") return 0;
  return definition.appearance.faces.find((face) => face.id === piece.state)?.value ?? 0;
}

function mostFrequent(state: GameState): string[] {
  const counts = new Map<number, string[]>();
  for (const id of diceIds) {
    const value = dieValue(state, id);
    counts.set(value, [...(counts.get(value) ?? []), id]);
  }
  const best = [...counts.entries()].sort(
    (left, right) => right[1].length - left[1].length || left[0] - right[0],
  )[0];
  return best?.[1] ?? [];
}

function points(move: Move): number {
  const value = move.payload.points;
  return typeof value === "number" ? value : Number.NEGATIVE_INFINITY;
}

/** Keep the most frequent number and fill the highest-scoring open box. */
export function chooseYachtMove(state: GameState, moves: readonly Move[]): Move {
  const scoring = moves
    .filter((move) => move.type.startsWith("custom.score-"))
    .sort((left, right) => points(right) - points(left) || left.id.localeCompare(right.id));
  const best = scoring[0];
  if (best !== undefined) return best;
  const roll = moves.find((move) => move.select !== undefined) ?? moves[0];
  if (roll === undefined) throw new Error("No legal Yacht move.");
  if (roll.select === undefined) return roll;
  const keep = mostFrequent(state).slice(0, roll.select.maximum);
  return withSelection(roll, keep) ?? roll;
}
