// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { createHash } from "node:crypto";
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import process from "node:process";
import { describe, expect, it } from "vitest";

import { apply, evaluateExpression, initializeGame, replayGame } from "../src/index.js";
import type {
  DerivedValuesMode,
  GameEvent,
  GameState,
  Move,
  Project,
  SeatResult,
} from "../src/index.js";
import { makeSeats, moveAt } from "./hexFixtures.js";

const sample = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/hex.json", import.meta.url),
    "utf8",
  ),
) as Project;
// @ts-expect-error URL and import.meta.url are supplied by the test runtime.
const fixtureURL = new URL("./fixtures/hex-games.json", import.meta.url);
const writeFixtures = process.env.HEX_WRITE_GAMES === "1";
const seed = 42;

interface PinnedGame {
  layout: string;
  seed: number;
  moves: Move[];
  results: Record<string, SeatResult>;
  /** Checksum of the complete event stream, not the stream itself. */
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

function layoutFor(size: number) {
  const layout = sample.layouts.find((candidate) => candidate.name === `${size} by ${size}`);
  if (layout === undefined) throw new Error(`Missing Hex layout ${size}.`);
  return layout;
}

function refused(events: readonly GameEvent[]): boolean {
  return events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
}

/** A bent red chain, with the opening swap and no blue win. */
function playManual(size: number, values: DerivedValuesMode): PlayedGame {
  const layout = layoutFor(size);
  const initial = initializeGame(sample, layout.id, makeSeats(), seed);
  let state = initial.state;
  const events = [...initial.events];
  const moves: Move[] = [];
  const play = (actor: string, row: number, column: number, action: "place" | "swap" = "place") => {
    const move = moveAt(state, actor, row, column, action);
    const result = apply(state, move, { values });
    if (refused(result.events)) throw new Error(`Refused Hex move ${move.id}.`);
    state = result.state;
    events.push(...result.events);
    moves.push(move);
  };

  play("s1", size - 1, size - 1);
  play("s2", 0, 0, "swap");
  const middle = Math.floor(size / 2);
  const chain = [
    { row: 0, column: middle },
    { row: 1, column: middle },
    { row: 1, column: middle + 1 },
    ...Array.from({ length: size - 2 }, (_, index) => ({
      row: index + 2,
      column: middle + 1,
    })),
  ];
  for (const [index, cell] of chain.entries()) {
    play("s1", cell.row, cell.column);
    if (index === chain.length - 1) continue;
    const blue = index === 0 ? { row: 0, column: 1 } : { row: index, column: 0 };
    play("s2", blue.row, blue.column);
  }
  expect(state.status).toBe("ended");
  expect(Object.values(state.results ?? {}).filter((result) => result === "win")).toHaveLength(1);
  const winningPieces = evaluateExpression(
    {
      kind: "derived",
      derivedValueId: "winningChainPieces",
      seatId: { kind: "literal", value: "s1" },
    },
    { state },
  );
  expect(winningPieces).toHaveLength(chain.length);
  const cells = (winningPieces as string[]).map((id) => {
    const component = state.components.find((candidate) => candidate.id === id);
    if (component?.cell == null) throw new Error(`Missing winning cell ${id}.`);
    return component.cell;
  });
  expect(cells[1]?.column).not.toBe(cells[2]?.column);
  const board = state.zones.find((zone) => zone.id === layout.zones[0]?.id);
  expect(board?.componentIds.length).toBeLessThan(size * size);
  return { state, events, moves };
}

function withoutEventMetadata(state: GameState): GameState {
  const copy = JSON.parse(JSON.stringify(state)) as GameState;
  copy.sequence = { ...copy.sequence, nextEventSequence: 0 };
  copy.turnEvents = [];
  return copy;
}

describe("Hex complete seeded games", () => {
  it("pins whole games with moves, results and event checksums", () => {
    if (!writeFixtures) return;
    const fixtures = [7, 11].map((size) => {
      const game = playManual(size, "all");
      return {
        layout: `${size} by ${size}`,
        seed,
        moves: game.moves,
        results: game.state.results ?? {},
        eventsHash: hashEvents(game.events),
      };
    });
    writeFileSync(fixtureURL, `${JSON.stringify(fixtures, null, 2)}\n`);
  }, 300000);

  it.each([{ size: 7 }, { size: 11 }])(
    "ends and exactly replays the $size by $size board in both modes",
    ({ size }) => {
      const layout = layoutFor(size);
      const game = playManual(size, "all");
      const rulesGame = playManual(size, "rules");
      expect(withoutEventMetadata(rulesGame.state)).toEqual(withoutEventMetadata(game.state));
      expect(rulesGame.moves).toEqual(game.moves);
      const expected = pinned?.find((candidate) => candidate.layout === `${size} by ${size}`);
      if (expected !== undefined) {
        expect(game.moves).toEqual(expected.moves);
        expect(game.state.results).toEqual(expected.results);
        expect(hashEvents(game.events)).toBe(expected.eventsHash);
      }
      const replayed = replayGame(
        sample,
        layout.id,
        makeSeats(),
        seed,
        expected?.moves ?? game.moves,
        game.events,
      );
      expect(replayed).toEqual({ state: game.state, events: game.events });
    },
    30000,
  );
});
