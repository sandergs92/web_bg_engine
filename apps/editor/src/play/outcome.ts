import type { GameEvent, GameState, PlayerView, SeatResult } from "@web-bg/engine";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function namesSentence(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "Player";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function eventResults(event: GameEvent | undefined): Record<string, SeatResult> {
  if (event === undefined || !isRecord(event.payload.results)) return {};
  const results: Record<string, SeatResult> = {};
  for (const [seat, result] of Object.entries(event.payload.results)) {
    if (result === "win" || result === "loss" || result === "draw") {
      results[seat] = result;
    }
  }
  return results;
}

/** The headline shared by the end-of-game summary and the player log. */
export function outcomeText(state: GameState, view: PlayerView | null, event?: GameEvent): string {
  const eventResultsValue = eventResults(event);
  const hasViewResults = view?.results !== undefined && Object.keys(view.results).length > 0;
  const results: Record<string, SeatResult> = hasViewResults
    ? (view.results ?? {})
    : ((Object.keys(eventResultsValue).length > 0 ? eventResultsValue : state.results) ?? {});
  const ranks = view?.ranks ?? state.ranks ?? {};
  const shared = state.project.scoring?.shared === true;
  if (shared && state.seats.length > 0) {
    if (state.seats.every((seat) => results[seat.id] === "win")) return "You won together";
    if (state.seats.every((seat) => results[seat.id] === "loss")) return "You lost together";
  }
  const winners = state.seats
    .filter((seat) => results[seat.id] === "win")
    .map((seat) => seat.displayName);
  if (winners.length === 1) return `${winners[0]} wins`;
  if (winners.length > 1) return `${namesSentence(winners)} win`;
  if (state.seats.length > 0 && state.seats.every((seat) => results[seat.id] === "draw")) {
    return "Draw";
  }
  const first = state.seats.find((seat) => ranks[seat.id] === 1);
  if (first !== undefined) return `${first.displayName} wins`;
  return "Game over";
}

export default outcomeText;
