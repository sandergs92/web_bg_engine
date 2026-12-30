// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { createHash } from "node:crypto";
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import process from "node:process";
import { describe, expect, it } from "vitest";

import {
  apply,
  initializeGame,
  legalMoves,
  redactEventsFor,
  replayGame,
  viewFor,
} from "../src/index.js";
import type { DerivedValuesMode, GameEvent, GameState, Move, Project } from "../src/index.js";
import { chooseYachtMove, expectedSeat } from "./yachtHeuristics.js";
import { boxIds, diceIds, makeSeats, seatValue, value } from "./yachtFixtures.js";

const sample = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/yacht.json", import.meta.url),
    "utf8",
  ),
) as Project;
// @ts-expect-error URL and import.meta.url are supplied by the test runtime.
const fixtureURL = new URL("./fixtures/yacht-games.json", import.meta.url);
const layoutId = sample.layouts[0]!.id;
const games = [1, 2, 4].flatMap((seats) => [1, 2, 3].map((seed) => ({ seats, seed })));
const writeFixtures = process.env.YACHT_WRITE_GAMES === "1";

interface PinnedGame {
  seats: number;
  seed: number;
  moves: Move[];
  /** Checksum of the whole event stream; the stream itself would take megabytes. */
  eventsHash: string;
  totals: Record<string, number>;
}

interface PlayedGame {
  state: GameState;
  events: GameEvent[];
  moves: Move[];
  totals: Record<string, number>;
}

const pinned = existsSync(fixtureURL)
  ? (JSON.parse(readFileSync(fixtureURL, "utf8")) as PinnedGame[])
  : null;

function hashEvents(events: readonly GameEvent[]): string {
  return createHash("sha256").update(JSON.stringify(events)).digest("hex");
}

function startSample(seats: number, seed: number) {
  return initializeGame(sample, layoutId, makeSeats(seats), seed);
}

function playSeed(seats: number, seed: number, values: DerivedValuesMode): PlayedGame {
  const initial = startSample(seats, seed);
  let state = initial.state;
  const events = [...initial.events];
  const moves: Move[] = [];
  let checkedOpeningRoll = false;
  for (let ply = 0; ply < 1000 && state.status !== "ended"; ply += 1) {
    const actor = expectedSeat(state);
    const offered = legalMoves(state, actor);
    expect(offered.length, `No move for ${actor}`).toBeGreaterThan(0);
    const move = chooseYachtMove(state, offered);
    const result = apply(state, move, { values });
    expect(
      result.events.some(
        (event) => event.type === "move.rejected" || event.type === "move.cancelled",
      ),
    ).toBe(false);
    const rolls = result.events.filter((event) => event.type === "component.rolled");
    if (!checkedOpeningRoll && rolls.length > 0) {
      checkRollViews(state, events, rolls);
      checkedOpeningRoll = true;
    }
    state = result.state;
    events.push(...result.events);
    moves.push(move);
  }
  expect(state.status, `Game did not end for ${seats} seats, seed ${seed}`).toBe("ended");
  const totals: Record<string, number> = {};
  for (const seat of state.seats) totals[seat.id] = calculateTotals(state, seat.id).grandTotal;
  return { state, events, moves, totals };
}

function calculateTotals(state: GameState, seatId: string) {
  const number = (id: string): number => {
    const current = seatValue(state, seatId, id);
    if (typeof current !== "number") throw new Error(`Missing number ${seatId}.${id}.`);
    return current;
  };
  const upper = boxIds.slice(0, 6).reduce((sum, id) => sum + number(id), 0);
  const lower = boxIds.slice(6).reduce((sum, id) => sum + number(id), 0);
  const bonus = upper >= 63 ? 35 : 0;
  const extra = number("fiveKind") === 50 ? number("extraFives") * 100 : 0;
  return {
    upper,
    lower,
    bonus,
    extra,
    grandTotal: upper + lower + bonus + extra,
  };
}

function checkRollViews(
  before: GameState,
  beforeEvents: readonly GameEvent[],
  rolls: readonly GameEvent[],
): void {
  const nextSequence = before.sequence.nextEventSequence;
  for (const seat of before.seats) {
    const view = viewFor(before, seat.id);
    const redacted = redactEventsFor(beforeEvents, before, seat.id);
    expect(
      redacted.some((event) => event.type === "component.rolled" && event.sequence >= nextSequence),
    ).toBe(false);
    for (const roll of rolls) {
      const componentId = roll.payload.componentId;
      if (typeof componentId !== "string") continue;
      const visible = view.components.find((component) => component.id === componentId);
      if (visible === undefined) continue;
      const current = before.components.find((component) => component.id === componentId);
      expect(visible.state).toBe(current?.state ?? null);
      if (roll.payload.state !== current?.state) {
        expect(visible.state).not.toBe(roll.payload.state);
      }
    }
  }
}

/** A player receives only the event prefix emitted before the current state. */
function checkNoFutureRoll(
  state: GameState,
  events: readonly GameEvent[],
  includeViews = false,
): void {
  const nextSequence = state.sequence.nextEventSequence;
  const pastEvents = events.filter((event) => event.sequence < nextSequence);
  for (const seat of state.seats) {
    const redacted = redactEventsFor(pastEvents, state, seat.id);
    expect(JSON.stringify(redacted)).not.toContain('"generator"');
    expect(redacted.some((event) => event.sequence >= nextSequence)).toBe(false);
    expect(
      redacted.some((event) => event.type === "component.rolled" && event.sequence >= nextSequence),
    ).toBe(false);
    if (!includeViews) continue;
    const playerView = viewFor(state, seat.id);
    expect(playerView).not.toHaveProperty("generator");
    expect(JSON.stringify(playerView)).not.toContain('"generator"');
    for (const component of playerView.components) {
      const current = state.components.find((candidate) => candidate.id === component.id);
      expect(component.state).toBe(current?.state ?? null);
    }
  }
}

function checkGame(game: PlayedGame, seats: number): void {
  const { state, events, moves } = game;
  expect(state.status).toBe("ended");
  expect(state.turn).toBe(seats * 13);
  expect(
    events.filter((event) => event.type === "phase.entered" && event.payload.phaseId === "turn"),
  ).toHaveLength(seats * 13);
  checkNoFutureRoll(state, events, true);
  for (const seat of state.seats) {
    const attributes = boxIds.map((id) => seatValue(state, seat.id, id));
    expect(attributes).toHaveLength(13);
    expect(attributes.every((attribute) => attribute !== null)).toBe(true);
    expect(
      moves.filter((move) => move.actor === seat.id && move.type.startsWith("custom.score-")),
    ).toHaveLength(13);
    if (seats > 1) {
      expect(
        events.filter(
          (event) =>
            event.type === "attribute.changed" &&
            event.payload.attributeId === "currentSeat" &&
            event.payload.value === seat.id,
        ),
      ).toHaveLength(13);
    }
    for (const id of boxIds) {
      const changes = events.filter((event) => {
        if (event.type !== "attribute.changed" || event.actor !== seat.id) return false;
        const holder = event.payload.holder;
        if (typeof holder !== "object" || holder === null || Array.isArray(holder)) return false;
        const record = holder as Record<string, unknown>;
        return (
          record.kind === "seat" &&
          record.seatId === seat.id &&
          event.payload.attributeId === id &&
          event.payload.value !== null
        );
      });
      expect(changes, `${seat.id}.${id} was not filled exactly once`).toHaveLength(1);
    }
    const totals = calculateTotals(state, seat.id);
    expect(game.totals[seat.id]).toBe(totals.grandTotal);
    expect(state.scores?.[seat.id]).toBe(totals.grandTotal);
    expect(value(state, "grandTotal", seat.id)).toBe(totals.grandTotal);
    expect(value(state, "boxesFilled", seat.id)).toBe(13);
  }
  expect(seats).toBe(state.seats.length);
  expect(diceIds).toHaveLength(5);
}

function withoutEventMetadata(state: GameState): GameState {
  const copy = JSON.parse(JSON.stringify(state)) as GameState;
  copy.sequence = { ...copy.sequence, nextEventSequence: 0 };
  copy.turnEvents = [];
  return copy;
}

describe("Yacht complete seeded games", () => {
  it("pins whole games", () => {
    if (!writeFixtures) return;
    const fixtures = games.map(({ seats, seed }) => {
      const game = playSeed(seats, seed, "all");
      checkGame(game, seats);
      return {
        seats,
        seed,
        moves: game.moves,
        eventsHash: hashEvents(game.events),
        totals: game.totals,
      };
    });
    writeFileSync(fixtureURL, `${JSON.stringify(fixtures, null, 2)}\n`);
  }, 300000);

  it.each(games)(
    "ends and replays $seats seats with seed $seed",
    ({ seats, seed }) => {
      const game = playSeed(seats, seed, "all");
      checkGame(game, seats);
      const rulesGame = playSeed(seats, seed, "rules");
      expect(withoutEventMetadata(rulesGame.state)).toEqual(withoutEventMetadata(game.state));
      expect(rulesGame.moves).toEqual(game.moves);
      const expected = pinned?.find(
        (candidate) => candidate.seats === seats && candidate.seed === seed,
      );
      if (expected !== undefined) {
        expect(game.moves).toEqual(expected.moves);
        expect(hashEvents(game.events)).toBe(expected.eventsHash);
        expect(game.totals).toEqual(expected.totals);
      }
      const replayed = replayGame(
        sample,
        layoutId,
        makeSeats(seats),
        seed,
        expected?.moves ?? game.moves,
        game.events,
      );
      expect(replayed).toEqual({ state: game.state, events: game.events });
    },
    20000,
  );
});
