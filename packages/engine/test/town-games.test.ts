// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { createHash } from "node:crypto";
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import process from "node:process";
import { describe, expect, it } from "vitest";

import { apply, possibleMoves, replayGame } from "../src/index.js";
import type {
  DerivedValuesMode,
  GameEvent,
  GameState,
  Move,
  SeatResult,
} from "../src/index.js";
import { makeSeats, component, gameValue, seatValue, zone } from "./townFixtures.js";
import { randomRealPlayout, sample, layoutId, startReal } from "./townRealFixtures.js";

// @ts-expect-error URL and import.meta.url are supplied by the test runtime.
const fixtureURL = new URL("./fixtures/town-games.json", import.meta.url);
const writeFixtures = process.env.TOWN_WRITE_GAMES === "1";
const seed = 42;

interface PinnedGame {
  players: number;
  seed: number;
  moves: Move[];
  results: Record<string, SeatResult>;
  eventsHash: string;
}

interface PlayedGame {
  state: GameState;
  events: GameEvent[];
  moves: Move[];
}

const pinned = existsSync(fixtureURL)
  ? (JSON.parse(readFileSync(fixtureURL, "utf8")) as PinnedGame[])
  : null;

function hashEvents(events: readonly GameEvent[]): string {
  return createHash("sha256").update(JSON.stringify(events)).digest("hex");
}

function refused(events: readonly GameEvent[]): boolean {
  return events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
}

function playRandom(players: number, values: DerivedValuesMode): PlayedGame {
  const result = randomRealPlayout(players, seed, 2000, values, true);
  return { state: result.state, events: result.events, moves: result.moves };
}

function normalizeMove(state: GameState, move: Move): Move {
  if (move.type !== "effect.choose" && move.type !== "effect.accept") return move;
  const current = gameValue(state, "currentSeat");
  const actor = state.pendingDecision?.seatId ??
    (typeof current === "string" ? current : move.actor);
  const offered = possibleMoves(state, actor);
  return offered.find((candidate) => {
    if (candidate.type !== move.type || candidate.actor !== move.actor) return false;
    if (move.type === "effect.accept") return candidate.label === move.label;
    return (
      candidate.payload.templateId === move.payload.templateId &&
      candidate.payload.componentId === move.payload.componentId
    );
  }) ?? move;
}

function playRecorded(
  players: number,
  values: DerivedValuesMode,
  moves: readonly Move[],
  allowRefused = true,
): PlayedGame {
  const initial = startReal(players, seed);
  let state = initial.state;
  const events = [...initial.events];
  const recorded: Move[] = [];
  for (const move of moves) {
    const result = apply(state, normalizeMove(state, move), { values });
    if (refused(result.events) && !allowRefused) {
      throw new Error(`Refused Town move ${move.id}.`);
    }
    state = result.state;
    events.push(...result.events);
    recorded.push(move);
  }
  return { state, events, moves: recorded };
}

function withoutEventMetadata(state: GameState): GameState {
  const copy = JSON.parse(JSON.stringify(state)) as GameState;
  copy.sequence = { ...copy.sequence, nextEventSequence: 0 };
  copy.turnEvents = [];
  copy.modifiers = copy.modifiers.map((modifier) => ({
    ...modifier,
    id: "modifier",
    startSequence: 0,
  }));
  return copy;
}

function seatOf(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const holder = value as { kind?: unknown; seatId?: unknown };
  return holder.kind === "seat" && typeof holder.seatId === "string" ? holder.seatId : null;
}

function numberValue(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new Error(`Expected a safe integer, got ${String(value)}.`);
  }
  return value;
}

function checkConservation(initial: GameState, final: GameState, events: readonly GameEvent[]): void {
  const initialIds = new Set(initial.components.map((piece) => piece.id));
  expect(new Set(final.components.map((piece) => piece.id))).toEqual(initialIds);
  const counts = (state: GameState): Record<string, number> => {
    const result: Record<string, number> = {};
    for (const piece of state.components) {
      result[piece.definitionId] = (result[piece.definitionId] ?? 0) + 1;
    }
    return result;
  };
  expect(counts(final)).toEqual(counts(initial));
  const coins = new Map(initial.seats.map((seat) => [seat.id, seatValue(initial, seat.id, "coins")]));
  const rejectedMoves = new Set(
    events.flatMap((event) =>
      (event.type === "move.rejected" || event.type === "move.cancelled") &&
      typeof event.cause.moveId === "string"
        ? [event.cause.moveId]
        : [],
    ),
  );
  for (const event of events) {
    if (rejectedMoves.has(event.cause.moveId ?? "")) continue;
    if (event.type === "attribute.changed") {
      const seat = seatOf(event.payload.holder);
      if (seat !== null && event.payload.attributeId === "coins") {
        const value = numberValue(event.payload.value);
        expect(value).toBeGreaterThanOrEqual(0);
        coins.set(seat, value);
      }
    }
    if (event.type === "attribute.transferred") {
      const from = seatOf(event.payload.fromHolder);
      const to = seatOf(event.payload.toHolder);
      const fromValue = numberValue(event.payload.fromValue);
      const toValue = numberValue(event.payload.toValue);
      if (from !== null && to !== null) {
        const before = numberValue(coins.get(from)) + numberValue(coins.get(to));
        expect(fromValue + toValue).toBe(before);
      }
      if (from !== null) coins.set(from, fromValue);
      if (to !== null) coins.set(to, toValue);
    }
  }
  for (const seat of final.seats) expect(seatValue(final, seat.id, "coins")).toBeGreaterThanOrEqual(0);
  for (const seat of final.seats) {
    const town = zone(final, `town::${seat.id}`);
    const purple = new Map<string, number>();
    for (const id of town.componentIds) {
      const piece = component(final, id);
      const definition = final.project.componentDefinitions.find(
        (candidate) => candidate.id === piece.definitionId,
      );
      if (definition?.attributes.find((attribute) => attribute.id === "colour")?.defaultValue !== "purple") {
        continue;
      }
      purple.set(piece.definitionId, (purple.get(piece.definitionId) ?? 0) + 1);
    }
    for (const count of purple.values()) expect(count).toBeLessThanOrEqual(1);
  }
}

describe("Dice town complete seeded games", () => {
  it("pins whole games with moves, results and event checksums", () => {
    if (!writeFixtures) return;
    const fixtures = [2, 3, 4].map((players) => {
      const game = playRandom(players, "all");
      return {
        players,
        seed,
        moves: game.moves,
        results: game.state.results ?? {},
        eventsHash: hashEvents(game.events),
      };
    });
    writeFileSync(fixtureURL, `${JSON.stringify(fixtures, null, 2)}\n`);
  }, 300000);

  it.each([2, 3, 4])("ends and exactly replays the %i-player game in both modes", (players) => {
    const expected = pinned?.find((candidate) => candidate.players === players);
    const generated = expected === undefined ? playRandom(players, "all") : null;
    const moves = expected?.moves ?? generated!.moves;
    const game = playRecorded(players, "all", moves);
    const rulesGame = playRecorded(players, "rules", moves);
    expect(withoutEventMetadata(rulesGame.state)).toEqual(withoutEventMetadata(game.state));
    expect(rulesGame.moves).toEqual(game.moves);
    if (expected !== undefined) {
      expect(game.moves).toEqual(expected.moves);
      expect(game.state.results).toEqual(expected.results);
      expect(hashEvents(game.events)).toBe(expected.eventsHash);
    }
    checkConservation(startReal(players, seed).state, game.state, game.events);
    const replayed = replayGame(
      sample,
      layoutId,
      makeSeats(players),
      seed,
      moves,
      game.events,
    );
    expect(replayed).toEqual({ state: game.state, events: game.events });
  }, 300000);
});
