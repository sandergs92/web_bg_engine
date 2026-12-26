import { describe, expect, it } from "vitest";

import { apply, legalMoves, redactEventsFor, replayMoves } from "../src/index.js";
import type { GameEvent, GameState, Move } from "../src/index.js";
import {
  answer, attribute, derivedValue, hand, playCard, playCombo, playSingle,
  project, putCards, setGameAttributes, start, zone,
} from "./regicideFixtures.js";

const allCards = project.componentDefinitions.map((definition) => definition.id);
const without = (...ids: string[]) => allCards.filter((id) => !ids.includes(id));

function scenario(placements: Record<string, readonly string[]>, count = 2) {
  return putCards(start(count).state, placements);
}

function table(
  handIds: readonly string[], enemy = "clubs-king",
  extra: Record<string, readonly string[]> = {},
) {
  return scenario({
    enemy: [enemy], "hand::s1": handIds, "hand::s2": [], attack: [], played: [],
    discard: [], castle: [enemy === "clubs-king" ? "spades-king" : "clubs-king"],
    tavern: [], ...extra,
  });
}

function driver(initial: GameState) {
  let state = initial;
  const moves: Move[] = [];
  const events: GameEvent[] = [];
  const take = (actor: string, type: string, payload: Record<string, unknown> = {}) => {
    const pending = state.pendingDecision;
    const candidates = pending === null ? legalMoves(state, actor) : pending.options;
    const move = candidates.find((candidate) => candidate.type === type &&
      Object.entries(payload).every(([key, value]) =>
        JSON.stringify(candidate.payload[key]) === JSON.stringify(value)));
    if (move === undefined) throw new Error(`No ${type} move for ${actor}.`);
    const result = apply(state, move);
    moves.push(move);
    events.push(...result.events);
    state = result.state;
  };
  return { take, moves, events, get state() { return state; } };
}

describe("Regicide attack review coverage", () => {
  it("replays a combo with join and done answers followed by a Jester turn", () => {
    const initial = scenario({
      enemy: ["clubs-king"], castle: ["spades-king"],
      "hand::s1": ["clubs-2", "spades-2", "hearts-2"],
      "hand::s2": ["jester-1"], attack: [], played: [], discard: [], tavern: [],
    });
    const game = driver(initial);
    game.take("s1", "component.move", { componentId: "clubs-2" });
    game.take("s1", "component.move", { componentId: "spades-2" });
    game.take("s1", "attack.done", { done: true });
    game.take("s2", "component.move", { componentId: "jester-1" });
    game.take("s2", "seat.choose", { seatId: "s1" });
    expect(game.moves).toHaveLength(5);
    expect(attribute(game.state, "currentSeat")).toBe("s1");
    expect(attribute(game.state, "immunityCancelled")).toBe(true);
    expect(replayMoves(initial, game.moves, game.events)).toEqual({
      state: game.state, events: game.events,
    });
  });

  it("requires the healing shuffle and redacts its order for every seat", () => {
    const discarded = without("hearts-3", "clubs-king", "spades-king").slice(0, 3);
    const result = playSingle(table(["hearts-3"], "clubs-king", { discard: discarded }),
      "hearts-3");
    const shuffle = result.events.find((event) => event.type === "zone.shuffled" &&
      event.payload.zoneId === "healing");
    expect(shuffle).toBeDefined();
    expect(shuffle!.payload.order).toBeDefined();
    for (const seat of ["s1", "s2"]) {
      const redacted = redactEventsFor(result.events, result.state, seat).find((event) =>
        event.type === "zone.shuffled" && event.payload.zoneId === "healing");
      expect(redacted).toBeDefined();
      expect(redacted!.payload).not.toHaveProperty("order");
    }
  });

  it.each(["exact", "over"] as const)(
    "clears played cards and tracking on an %s defeat", (kind) => {
      const played = ["clubs-2", "jester-1", "diamonds-3"];
      const state = setGameAttributes(table(["spades-king"], "clubs-jack", {
        castle: ["hearts-king"], played, discard: [], tavern: [],
      }), {
        damageDealt: kind === "exact" ? 0 : 1,
        spadesPlayed: 7,
        immunityCancelled: true,
      });
      const result = playSingle(state, "spades-king");
      const discarded = zone(result.state, "discard").componentIds;
      expect(discarded).toEqual(expect.arrayContaining([...played, "spades-king"]));
      expect(discarded).toHaveLength(played.length + 1 + (kind === "exact" ? 0 : 1));
      expect(zone(result.state, "played").componentIds).toEqual([]);
      expect(zone(result.state, "attack").componentIds).toEqual([]);
      expect(attribute(result.state, "damageDealt")).toBe(0);
      expect(attribute(result.state, "spadesPlayed")).toBe(0);
      expect(attribute(result.state, "immunityCancelled")).toBe(false);
      if (kind === "exact") expect(zone(result.state, "tavern").componentIds).toContain("clubs-jack");
      else expect(discarded).toContain("clubs-jack");
    });

  it.each([
    { first: "clubs-2", candidate: "spades-3", name: "different ranks" },
    { first: "clubs-ace", candidate: "jester-1", name: "a Jester with an ace" },
    { first: "clubs-2", candidate: "jester-1", name: "a Jester with a number" },
    { first: "clubs-10", candidate: "spades-10", name: "10s" },
    { first: "clubs-jack", candidate: "spades-jack", name: "captured enemies" },
  ])("refuses illegal joins: $name", ({ first, candidate }) => {
    const result = playCard(table([first, candidate]), first);
    expect(result.state.pendingDecision).toBeNull();
    expect(hand(result.state, "s1")).toContain(candidate);
    expect(zone(result.state, "played").componentIds).not.toContain(candidate);
  });

  it("refuses illegal joins: a fifth 2 cannot exist", () => {
    const state = table(["clubs-2", "spades-2", "hearts-2", "diamonds-2", "hearts-ace"]);
    let result = playCard(state, "clubs-2");
    for (const card of ["spades-2", "hearts-2", "diamonds-2"]) {
      result = answer(result.state, "component.move", { componentId: card });
    }
    expect(result.state.pendingDecision).toBeNull();
    expect(hand(result.state, "s1")).toEqual(["hearts-ace"]);
    expect(zone(result.state, "played").componentIds).toHaveLength(4);
    const twos = project.componentDefinitions.filter((definition) =>
      definition.attributes.find((entry) => entry.id === "rank")?.defaultValue === "2");
    expect(twos).toHaveLength(4);
  });

  it.each(["hearts", "diamonds"] as const)(
    "after cancelling, %s of the enemy's suit works", (suit) => {
      const card = `${suit}-3`;
      const enemy = `${suit}-king`;
      const extra = suit === "hearts" ? {
        discard: without(card, enemy, "clubs-king", "spades-king").slice(0, 3),
      } : {
        tavern: without(card, enemy, "clubs-king", "spades-king").slice(0, 3),
      };
      const state = table(["jester-1", card], enemy, extra);
      const jester = playCard(state, "jester-1");
      const chosen = answer(jester.state, "seat.choose", { seatId: "s1" });
      const result = playSingle(chosen.state, card);
      expect(attribute(result.state, "immunityCancelled")).toBe(true);
      if (suit === "hearts") {
        expect(zone(result.state, "tavern").componentIds).toHaveLength(3);
        expect(zone(result.state, "discard").componentIds).toEqual([]);
      } else {
        expect([...hand(result.state, "s1"), ...hand(result.state, "s2")]).toHaveLength(3);
        expect(zone(result.state, "tavern").componentIds).toEqual([]);
      }
    });

  it.each(["hearts", "diamonds"] as const)(
    "red %s played before Jester is not resolved afterwards", (suit) => {
      const card = `${suit}-3`;
      const enemy = `${suit}-king`;
      const discardCards = suit === "hearts"
        ? without(card, enemy, "clubs-king", "spades-king").slice(0, 4) : [];
      const tavernCards = suit === "diamonds"
        ? without(card, enemy, "clubs-king", "spades-king").slice(0, 4) : [];
      const state = scenario({
        enemy: [enemy], castle: ["clubs-king"], "hand::s1": [card],
        "hand::s2": ["jester-1"], attack: [], played: [],
        discard: discardCards, tavern: tavernCards,
      });
      const before = playSingle(state, card);
      if (suit === "hearts") {
        expect(zone(before.state, "discard").componentIds).toHaveLength(4);
        expect(zone(before.state, "tavern").componentIds).toEqual([]);
      } else {
        expect(zone(before.state, "tavern").componentIds).toHaveLength(4);
      }
      const discarded = zone(before.state, "discard").componentIds;
      const tavern = zone(before.state, "tavern").componentIds;
      const jester = playCard(before.state, "jester-1", "s2");
      const after = answer(jester.state, "seat.choose", { seatId: "s1" });
      expect(zone(after.state, "discard").componentIds).toEqual(discarded);
      expect(zone(after.state, "tavern").componentIds).toEqual(tavern);
    });

  it.each([
    { enemy: "clubs-king", cancelled: false },
    { enemy: "spades-king", cancelled: true },
  ])("enemy attack is floored at zero", ({ enemy, cancelled }) => {
    const state = setGameAttributes(table([], enemy), {
      spadesPlayed: 50, immunityCancelled: cancelled,
    });
    expect(derivedValue(state, "shields")).toBe(50);
    expect(derivedValue(state, "enemyAttack")).toBe(0);
  });

  it("applies diamonds of one suit only once", () => {
    const cards = ["diamonds-ace", "diamonds-5"];
    const deck = without(...cards, "clubs-king", "spades-king").slice(0, 12);
    const result = playCombo(table(cards, "clubs-king", { tavern: deck }), cards);
    expect([...hand(result.state, "s1"), ...hand(result.state, "s2")]).toHaveLength(6);
    expect(zone(result.state, "tavern").componentIds).toHaveLength(6);
  });

  it("applies clubs of one suit only once", () => {
    const cards = ["clubs-ace", "clubs-5"];
    const result = playCombo(table(cards, "spades-king"), cards);
    expect(attribute(result.state, "damageDealt")).toBe(12);
  });

  it("applies spades of one suit only once", () => {
    const cards = ["spades-ace", "spades-5"];
    const result = playCombo(table(cards), cards);
    expect(attribute(result.state, "spadesPlayed")).toBe(6);
    expect(derivedValue(result.state, "shields")).toBe(6);
  });
});
