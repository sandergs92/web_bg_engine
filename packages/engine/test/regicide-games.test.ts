import { describe, expect, it } from "vitest";

import {
  apply,
  createGenerator,
  legalMoves,
  randomInteger,
  redactEventsFor,
  replayGame,
  replayMoves,
  viewFor,
} from "../src/index.js";
import type { GameEvent, GameState, Move } from "../src/index.js";
import { attribute, driver, project, putCards, seats, start } from "./regicideFixtures.js";

const allCards = project.componentDefinitions.map((definition) => definition.id);
const handSizes: Record<number, number> = { 1: 8, 2: 7, 3: 6, 4: 5 };
const seeds = [1, 2, 3];

type Seen = Map<string, Set<string>>;
type PlayedGame = { state: GameState; events: GameEvent[]; moves: Move[] };

function expectedSeat(state: GameState): string | null {
  if (state.status === "ended") return null;
  return state.pendingDecision?.seatId ?? String(attribute(state, "currentSeat"));
}

function hiddenZones(state: GameState, seatId: string): Set<string> {
  return new Set(
    state.zones
      .filter(
        (entry) =>
          project.zoneDefinitions.find((definition) => definition.id === entry.definitionId)!
            .visibility === "hidden-from-all" ||
          (entry.definitionId === "hand" && entry.seatId !== seatId),
      )
      .map((entry) => entry.id),
  );
}

function checkTable(state: GameState, events: readonly GameEvent[], count: number): void {
  const memberships = state.zones.flatMap((entry) => entry.componentIds);
  expect(memberships).toHaveLength(54);
  expect([...memberships].sort()).toEqual([...allCards].sort());
  for (const card of state.components) {
    const containing = state.zones.filter((entry) => entry.componentIds.includes(card.id));
    expect(containing).toHaveLength(1);
    expect(containing[0]?.id).toBe(card.zoneId);
  }
  for (const hand of state.zones.filter((entry) => entry.definitionId === "hand")) {
    expect(hand.componentIds.length).toBeLessThanOrEqual(handSizes[count]!);
  }
  expect(events.map((event) => event.sequence)).toEqual(events.map((_, index) => index + 1));
}

function namedCards(value: unknown): string[] {
  const text = JSON.stringify(value);
  return allCards.filter(
    (id) => text.includes(`"${id}"`) || text.includes(`${id}:`) || text.includes(`:${id}`),
  );
}

/**
 * Secrecy is judged against the authoritative events and state only, never
 * against the redacted stream that is being tested.
 * - The view shows the present: it names no card that is hidden now, also not
 *   one the seat saw earlier.
 * - A movement is openly seen when the card leaves or enters a zone the seat
 *   can see. Exactly then the redacted event names the card.
 * - Any other event names only cards the seat has openly seen before.
 */
function checkPrivacy(state: GameState, newEvents: readonly GameEvent[], seen: Seen): void {
  for (const seat of state.seats) {
    const hidden = hiddenZones(state, seat.id);
    const isOpen = (zoneId: unknown): boolean => typeof zoneId === "string" && !hidden.has(zoneId);
    const inHiddenZone = new Set(
      state.zones.filter((entry) => hidden.has(entry.id)).flatMap((entry) => entry.componentIds),
    );
    const shown = namedCards(viewFor(state, seat.id));
    expect(
      shown.filter((id) => inHiddenZone.has(id)),
      `hidden cards in the view of ${seat.id}`,
    ).toEqual([]);

    const known = seen.get(seat.id)!;
    const redacted = new Map(
      redactEventsFor(newEvents, state, seat.id).map((event) => [event.sequence, event]),
    );
    for (const event of newEvents) {
      const projected = redacted.get(event.sequence);
      if (event.type !== "component.moved") {
        const unknown =
          projected === undefined ? [] : namedCards(projected).filter((id) => !known.has(id));
        expect(unknown, `${event.type} names an unseen card to ${seat.id}`).toEqual([]);
        continue;
      }
      const open = isOpen(event.payload.fromZoneId) || isOpen(event.payload.toZoneId);
      expect(projected?.payload.componentId).toBe(open ? event.payload.componentId : null);
      expect(namedCards(projected)).toEqual(open ? [event.payload.componentId] : []);
      if (open) known.add(String(event.payload.componentId));
    }
  }
}

function chooseMove(
  state: GameState,
  random: ReturnType<typeof createGenerator>,
): {
  move: Move;
  random: ReturnType<typeof createGenerator>;
} {
  const actor = expectedSeat(state);
  if (actor === null) throw new Error("Cannot choose a move after the game has ended.");
  const offered = legalMoves(state, actor);
  const nonYields = offered.filter((move) => move.type !== "turn.yield");
  const candidates = nonYields.length > 0 ? nonYields : offered;
  if (candidates.length === 0) throw new Error(`No legal move for ${actor}.`);
  const choice = randomInteger(random, 0, candidates.length - 1);
  return { move: candidates[choice.value]!, random: choice.state };
}

function playSeed(count: number, seed: number): PlayedGame {
  const initial = start(count, seed);
  let state = initial.state;
  const events = [...initial.events];
  const moves: Move[] = [];
  const seen: Seen = new Map(state.seats.map((seat) => [seat.id, new Set<string>()]));
  let random = createGenerator(seed);
  checkTable(state, events, count);
  checkPrivacy(state, initial.events, seen);

  for (let ply = 0; ply < 1000 && state.status !== "ended"; ply += 1) {
    const expected = expectedSeat(state);
    expect(expected).not.toBeNull();
    for (const seat of state.seats) {
      const offered = legalMoves(state, seat.id);
      if (seat.id === expected)
        expect(offered.length, `empty moves for ${seat.id}`).toBeGreaterThan(0);
      else expect(offered, `unexpected moves for ${seat.id}`).toEqual([]);
    }
    const selected = chooseMove(state, random);
    random = selected.random;
    const result = apply(state, selected.move);
    expect(
      result.events.some(
        (event) => event.type === "move.rejected" || event.type === "move.cancelled",
      ),
    ).toBe(false);
    state = result.state;
    events.push(...result.events);
    moves.push(selected.move);
    checkTable(state, events, count);
    checkPrivacy(state, result.events, seen);
  }

  expect(state.status, `game did not end for ${count} seats, seed ${seed}`).toBe("ended");
  for (const seat of state.seats) {
    expect(state.ranks?.[seat.id]).toBe(1);
    expect(legalMoves(state, seat.id)).toEqual([]);
  }
  const results = Object.values(state.results ?? {});
  expect(results).toHaveLength(count);
  expect(new Set(results).size).toBe(1);
  const result = results[0];
  expect(result).toMatch(/^(win|loss)$/);
  for (const seat of state.seats) expect(state.results?.[seat.id]).toBe(result);
  expect(replayGame(project, "regicide-layout", seats(count), seed, moves, events)).toEqual({
    state,
    events,
  });
  return { state, events, moves };
}

describe("Regicide complete seeded games", () => {
  it.each([1, 2, 3, 4].flatMap((count) => seeds.map((seed) => ({ count, seed }))))(
    "ends and replays $count seats with seed $seed",
    ({ count, seed }) => {
      playSeed(count, seed);
    },
    20000,
  );

  it("replays a late-game position won by the last King", () => {
    const initial = putCards(start(2, 7).state, {
      enemy: ["spades-king"],
      "castle-deck": [],
      "hand::s1": ["clubs-ace", "clubs-king"],
      "hand::s2": [],
      attack: [],
      "played-cards": [],
      "discard-pile": [],
      "tavern-deck": [],
    });
    const game = driver(initial);
    game.take("s1", "component.move", { componentId: "clubs-ace" });
    game.take("s1", "component.move", { componentId: "clubs-king" });
    expect(game.state.status).toBe("ended");
    expect(game.state.endReason).toBe("Victory");
    expect(game.state.results).toEqual({ s1: "win", s2: "win" });
    expect(game.state.ranks).toEqual({ s1: 1, s2: 1 });
    expect(replayMoves(initial, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });
});
