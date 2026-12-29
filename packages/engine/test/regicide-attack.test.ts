import { describe, expect, it } from "vitest";

import { legalMoves, redactEventsFor } from "../src/index.js";
import {
  answer,
  attribute,
  derivedValue,
  decline,
  hand,
  playCard,
  playComboAndPay,
  playSingleAndPay,
  project,
  putCards,
  start,
  zone,
} from "./regicideFixtures.js";

const allCards = project.componentDefinitions.map((definition) => definition.id);
const without = (...ids: string[]) => allCards.filter((id) => !ids.includes(id));

function scenario(placements: Record<string, readonly string[]>, count = 2) {
  return putCards(start(count).state, placements);
}

function table(
  handIds: readonly string[],
  enemy = "clubs-king",
  extra: Record<string, readonly string[]> = {},
) {
  return scenario({
    enemy: [enemy],
    "hand::s1": handIds,
    "hand::s2": [],
    attack: [],
    "played-cards": [],
    "discard-pile": [],
    "castle-deck": [enemy === "clubs-king" ? "spades-king" : "clubs-king"],
    "tavern-deck": [],
    ...extra,
  });
}

describe("Regicide suit powers", () => {
  it("hearts heals at the full attack value alone and in a combo", () => {
    const alone = playSingleAndPay(
      table(["hearts-3"], "clubs-king", {
        "discard-pile": without("hearts-3", "clubs-king", "spades-king", "clubs-2").slice(0, 5),
        "tavern-deck": ["clubs-2"],
      }),
      "hearts-3",
    );
    expect(zone(alone.state, "tavern-deck").componentIds).toHaveLength(4);
    expect(zone(alone.state, "tavern-deck").componentIds.at(-1)).toBe("clubs-2");
    expect(zone(alone.state, "discard-pile").componentIds).toHaveLength(2);
    expect(zone(alone.state, "healing").componentIds).toEqual([]);

    const combo = playComboAndPay(
      table(["hearts-2", "spades-2"], "clubs-king", {
        "discard-pile": without("hearts-2", "spades-2", "clubs-king", "spades-king").slice(0, 6),
      }),
      ["hearts-2", "spades-2"],
    );
    expect(zone(combo.state, "tavern-deck").componentIds).toHaveLength(4);
    expect(attribute(combo.state, "spadesPlayed")).toBe(4);
  });

  it("diamonds draws at the full attack value alone and in a combo", () => {
    const alone = playSingleAndPay(
      table(["diamonds-3"], "clubs-king", {
        "tavern-deck": without("diamonds-3", "clubs-king", "spades-king").slice(0, 4),
      }),
      "diamonds-3",
    );
    expect(hand(alone.state, "s1")).toHaveLength(2);
    expect(hand(alone.state, "s2")).toHaveLength(1);

    const combo = playComboAndPay(
      table(["diamonds-2", "spades-2"], "clubs-king", {
        "tavern-deck": without("diamonds-2", "spades-2", "clubs-king", "spades-king").slice(0, 5),
      }),
      ["diamonds-2", "spades-2"],
    );
    expect(hand(combo.state, "s1")).toHaveLength(2);
    expect(hand(combo.state, "s2")).toHaveLength(2);
    expect(attribute(combo.state, "spadesPlayed")).toBe(4);
  });

  it("clubs doubles damage alone and in a combo", () => {
    const alone = playSingleAndPay(table(["clubs-3"], "spades-king"), "clubs-3");
    expect(attribute(alone.state, "damageDealt")).toBe(6);
    const combo = playComboAndPay(table(["clubs-2", "spades-2"], "spades-king"), [
      "clubs-2",
      "spades-2",
    ]);
    expect(attribute(combo.state, "damageDealt")).toBe(8);
  });

  it("spades adds activeShields alone and in a combo", () => {
    const alone = playSingleAndPay(table(["spades-3"]), "spades-3");
    expect(attribute(alone.state, "spadesPlayed")).toBe(3);
    expect(derivedValue(alone.state, "activeShields")).toBe(3);
    expect(derivedValue(alone.state, "enemyAttack")).toBe(17);
    const combo = playComboAndPay(table(["spades-2", "hearts-2"]), ["spades-2", "hearts-2"]);
    expect(attribute(combo.state, "spadesPlayed")).toBe(4);
    expect(derivedValue(combo.state, "activeShields")).toBe(4);
  });

  it.each([2, 4])("hearts resolves before diamonds with %i healed cards", (count) => {
    const healed = without("hearts-2", "diamonds-2", "clubs-king", "spades-king").slice(0, count);
    const result = playComboAndPay(
      table(["hearts-2", "diamonds-2"], "clubs-king", {
        "discard-pile": healed,
        "tavern-deck": [],
      }),
      ["hearts-2", "diamonds-2"],
    );
    expect([...hand(result.state, "s1"), ...hand(result.state, "s2")]).toHaveLength(count);
    expect(zone(result.state, "tavern-deck").componentIds).toEqual([]);
    expect(zone(result.state, "discard-pile").componentIds).toEqual([]);
    expect(zone(result.state, "healing").componentIds).toEqual([]);
  });

  it("redacts the hidden healing order for every seat", () => {
    const discarded = without("hearts-3", "clubs-king", "spades-king").slice(0, 3);
    const result = playSingleAndPay(
      table(["hearts-3"], "clubs-king", { "discard-pile": discarded }),
      "hearts-3",
    );
    expect(zone(result.state, "healing").componentIds).toEqual([]);
    for (const seat of ["s1", "s2"]) {
      const events = redactEventsFor(result.events, result.state, seat);
      const healed = events.filter(
        (event) =>
          event.type === "component.moved" &&
          event.payload.fromZoneId === "healing" &&
          event.payload.toZoneId === "tavern-deck",
      );
      expect(healed).toHaveLength(3);
      for (const event of healed) {
        expect(event.payload.componentId).toBeNull();
        expect(event.payload.position).toBeNull();
      }
      expect(
        events.find((event) => event.type === "zone.shuffled" && event.payload.zoneId === "healing")
          ?.payload.order,
      ).toBeUndefined();
    }
  });

  it("diamonds skips full hands and draws clockwise", () => {
    const full = ["clubs-2", "diamonds-2", "hearts-2", "spades-2", "clubs-3", "diamonds-3"];
    const deck = ["hearts-3", "spades-3", "clubs-4", "hearts-4"];
    const state = scenario(
      {
        enemy: ["clubs-king"],
        "castle-deck": ["spades-king"],
        "hand::s1": ["diamonds-4"],
        "hand::s2": full,
        "hand::s3": [],
        attack: [],
        "played-cards": [],
        "discard-pile": [],
        "tavern-deck": deck,
      },
      3,
    );
    const result = playSingleAndPay(state, "diamonds-4");
    expect(hand(result.state, "s1")).toEqual(["hearts-4", "spades-3"]);
    expect(hand(result.state, "s2")).toEqual(full);
    expect(hand(result.state, "s3")).toEqual(["clubs-4", "hearts-3"]);
  });
});

describe("Regicide companions and combos", () => {
  it("plays an ace alone", () => {
    const result = playSingleAndPay(table(["clubs-ace"]), "clubs-ace");
    expect(attribute(result.state, "damageDealt")).toBe(1);
    expect(zone(result.state, "played-cards").componentIds).toEqual(["clubs-ace"]);
  });

  it("pairs an ace with a card, another ace, or a captured enemy", () => {
    const card = playComboAndPay(table(["clubs-ace", "hearts-5"]), ["clubs-ace", "hearts-5"]);
    expect(attribute(card.state, "damageDealt")).toBe(6);
    const aceState = table(["clubs-ace", "spades-ace", "clubs-2"]);
    const aceFirst = playCard(aceState, "clubs-ace");
    const ace = answer(aceFirst.state, "component.move", { componentId: "spades-ace" });
    expect(ace.state.pendingDecision).toBeNull();
    expect(attribute(ace.state, "damageDealt")).toBe(2);
    expect(hand(ace.state, "s1")).toEqual(["clubs-2"]);
    const captured = playComboAndPay(table(["hearts-ace", "clubs-jack"]), [
      "hearts-ace",
      "clubs-jack",
    ]);
    expect(attribute(captured.state, "damageDealt")).toBe(11);
  });

  it("applies a shared suit power only once", () => {
    const discarded = without("hearts-ace", "hearts-5", "clubs-king", "spades-king").slice(0, 10);
    const result = playComboAndPay(
      table(["hearts-ace", "hearts-5"], "clubs-king", {
        "discard-pile": discarded,
      }),
      ["hearts-ace", "hearts-5"],
    );
    expect(zone(result.state, "tavern-deck").componentIds).toHaveLength(6);
    expect(zone(result.state, "discard-pile").componentIds).toHaveLength(4);
    expect(attribute(result.state, "damageDealt")).toBe(6);
  });

  const allowed = [
    { ids: ["clubs-2", "spades-2"], value: 4 },
    { ids: ["clubs-2", "spades-2", "hearts-2"], value: 6 },
    { ids: ["clubs-2", "spades-2", "hearts-2", "diamonds-2"], value: 8 },
    { ids: ["clubs-3", "spades-3"], value: 6 },
    { ids: ["clubs-3", "spades-3", "hearts-3"], value: 9 },
    { ids: ["clubs-4", "spades-4"], value: 8 },
    { ids: ["clubs-5", "spades-5"], value: 10 },
  ];
  it.each(allowed)("allows a combo of $ids.length cards", ({ ids, value }) => {
    const result = playComboAndPay(table(ids), ids);
    expect(zone(result.state, "played-cards").componentIds).toEqual(ids);
    expect(attribute(result.state, "damageDealt")).toBe(value);
  });

  it.each([
    { attack: ["clubs-6"], candidate: ["spades-6"] },
    { attack: ["clubs-4", "spades-4"], candidate: ["hearts-4"] },
    { attack: ["clubs-5", "spades-5"], candidate: ["hearts-5"] },
    { attack: ["clubs-3", "spades-3", "hearts-3"], candidate: ["diamonds-3"] },
  ])("refuses a combo above ten", ({ attack, candidate }) => {
    const state = scenario({
      enemy: ["clubs-king"],
      "castle-deck": ["spades-king"],
      "hand::s1": candidate,
      "hand::s2": [],
      attack,
      "played-cards": [],
      "discard-pile": [],
      "tavern-deck": [],
    });
    expect(derivedValue(state, "joinable")).toEqual([]);
  });

  it("does not let an ace join an established combo", () => {
    const state = table(["clubs-2", "spades-2", "hearts-ace"]);
    const first = playCard(state, "clubs-2");
    const joined = answer(first.state, "component.move", { componentId: "spades-2" });
    expect(joined.state.pendingDecision).toBeNull();
    expect(hand(joined.state, "s1")).toEqual(["hearts-ace"]);
    expect(zone(joined.state, "played-cards").componentIds).toEqual(["clubs-2", "spades-2"]);
  });

  it("restores the hand when a required combo choice is declined", () => {
    const state = table(["clubs-2", "spades-2", "hearts-3"]);
    const before = hand(state, "s1");
    const first = playCard(state, "clubs-2");
    const declined = decline(first.state);
    expect(declined.events.at(-1)?.type).toBe("move.rejected");
    expect(hand(declined.state, "s1")).toEqual(before);
    expect(zone(declined.state, "attack").componentIds).toEqual([]);
    expect(attribute(declined.state, "damageDealt")).toBe(0);
  });
});

describe("Regicide immunity and Jester", () => {
  it.each(["hearts", "diamonds", "clubs", "spades"])(
    "%s immunity suppresses only its power",
    (suit) => {
      const card = `${suit}-3`;
      const enemy = `${suit}-king`;
      const extra =
        suit === "hearts" || suit === "diamonds"
          ? {
              [suit === "hearts" ? "discard-pile" : "tavern-deck"]: without(
                card,
                enemy,
                "clubs-king",
                "spades-king",
              ).slice(0, 4),
            }
          : {};
      const result = playSingleAndPay(table([card], enemy, extra), card);
      expect(attribute(result.state, "damageDealt")).toBe(3);
      if (suit === "clubs") expect(attribute(result.state, "damageDealt")).toBe(3);
      if (suit === "spades") {
        expect(attribute(result.state, "spadesPlayed")).toBe(3);
        expect(derivedValue(result.state, "activeShields")).toBe(0);
        expect(derivedValue(result.state, "enemyAttack")).toBe(20);
      }
      if (suit === "hearts") {
        expect(zone(result.state, "discard-pile").componentIds).toHaveLength(4);
        expect(zone(result.state, "tavern-deck").componentIds).toEqual([]);
      }
      if (suit === "diamonds") {
        expect(zone(result.state, "tavern-deck").componentIds).toHaveLength(4);
        expect(hand(result.state, "s2")).toEqual([]);
      }
    },
  );

  it.each(["s1", "s2"])("Jester cancels immunity and lets %s choose the next seat", (seat) => {
    const state = table(["jester-1"]);
    const first = playCard(state, "jester-1");
    expect(first.state.pendingDecision?.options.map((move) => move.payload.seatId)).toEqual([
      "s1",
      "s2",
    ]);
    const result = answer(first.state, "seat.choose", { seatId: seat });
    expect(attribute(result.state, "currentSeat")).toBe(seat);
    expect(attribute(result.state, "immunityCancelled")).toBe(true);
    expect(zone(result.state, "played-cards").componentIds).toEqual(["jester-1"]);
    expect(attribute(result.state, "damageDealt")).toBe(0);
  });

  it("counts earlier spades after Jester cancels immunity", () => {
    const state = scenario({
      enemy: ["spades-king"],
      "castle-deck": ["clubs-king"],
      "hand::s1": ["spades-3", "hearts-king"],
      "hand::s2": ["jester-1"],
      attack: [],
      "played-cards": [],
      "discard-pile": [],
      "tavern-deck": [],
    });
    const first = playSingleAndPay(state, "spades-3");
    const jester = playCard(first.state, "jester-1", "s2");
    const result = answer(jester.state, "seat.choose", { seatId: "s1" });
    expect(attribute(result.state, "spadesPlayed")).toBe(3);
    expect(derivedValue(result.state, "activeShields")).toBe(3);
    expect(derivedValue(result.state, "enemyAttack")).toBe(17);
  });

  it("does not retroactively double clubs played-cards before Jester", () => {
    const state = scenario({
      enemy: ["clubs-king"],
      "castle-deck": ["spades-king"],
      "hand::s1": ["clubs-3", "clubs-2", "hearts-king", "diamonds-king"],
      "hand::s2": ["jester-1"],
      attack: [],
      "played-cards": [],
      "discard-pile": [],
      "tavern-deck": [],
    });
    const first = playSingleAndPay(state, "clubs-3");
    const jester = playCard(first.state, "jester-1", "s2");
    const chosen = answer(jester.state, "seat.choose", { seatId: "s1" });
    expect(attribute(chosen.state, "damageDealt")).toBe(3);
    const result = playSingleAndPay(chosen.state, "clubs-2");
    expect(attribute(result.state, "damageDealt")).toBe(7);
  });
});

describe("Regicide damage and defeat", () => {
  it("adds damage over turns", () => {
    const state = scenario({
      enemy: ["clubs-king"],
      "castle-deck": ["spades-king"],
      "hand::s1": ["clubs-2", "hearts-king"],
      "hand::s2": ["clubs-3", "diamonds-king"],
      attack: [],
      "played-cards": [],
      "discard-pile": [],
      "tavern-deck": [],
    });
    const first = playSingleAndPay(state, "clubs-2");
    const second = playSingleAndPay(first.state, "clubs-3", "s2");
    expect(attribute(second.state, "damageDealt")).toBe(5);
  });

  it("defeats by more and keeps the same seat playing", () => {
    const state = table(["hearts-ace", "clubs-king"], "clubs-jack", {
      "castle-deck": ["spades-king"],
      "tavern-deck": ["clubs-2"],
    });
    const result = playComboAndPay(state, ["hearts-ace", "clubs-king"]);
    expect(zone(result.state, "enemy").componentIds).toEqual(["spades-king"]);
    expect(zone(result.state, "discard-pile").componentIds).toContain("clubs-jack");
    expect(zone(result.state, "tavern-deck").componentIds).not.toContain("clubs-jack");
    expect(attribute(result.state, "currentSeat")).toBe("s1");
    expect(attribute(result.state, "damageDealt")).toBe(0);
  });

  it("puts an exactly defeated enemy on top and draws it next", () => {
    const state = table(["clubs-king", "diamonds-2"], "clubs-jack", {
      "castle-deck": ["spades-king"],
      "tavern-deck": ["clubs-2"],
    });
    const defeated = playSingleAndPay(state, "clubs-king");
    expect(zone(defeated.state, "tavern-deck").componentIds).toEqual(["clubs-2", "clubs-jack"]);
    expect(attribute(defeated.state, "currentSeat")).toBe("s1");
    const drawn = playSingleAndPay(defeated.state, "diamonds-2");
    expect(hand(drawn.state, "s1")).toContain("clubs-jack");
  });

  it.each([
    { card: "clubs-jack", value: 10 },
    { card: "clubs-queen", value: 15 },
    { card: "hearts-king", value: 20 },
  ])("uses captured enemy value $value", ({ card, value }) => {
    const result = playSingleAndPay(table([card]), card);
    expect(attribute(result.state, "damageDealt")).toBe(value);
  });

  it("wins when the last King is defeated", () => {
    const state = scenario({
      enemy: ["spades-king"],
      "castle-deck": [],
      "hand::s1": ["clubs-ace", "clubs-king"],
      "hand::s2": [],
      attack: [],
      "played-cards": [],
      "discard-pile": [],
      "tavern-deck": [],
    });
    const result = playComboAndPay(state, ["clubs-ace", "clubs-king"]);
    expect(result.state.status).toBe("ended");
    expect(result.state.endReason).toBe("Victory");
    expect(attribute(result.state, "won")).toBe(true);
    expect(result.state.results).toEqual({ s1: "win", s2: "win" });
  });
});

describe("Regicide attack performance", () => {
  it("offers a full hand well under a second", () => {
    const state = table([
      "clubs-2",
      "diamonds-2",
      "hearts-2",
      "spades-2",
      "clubs-3",
      "diamonds-3",
      "hearts-3",
    ]);
    const started = Date.now();
    const moves = legalMoves(state, "s1");
    const elapsed = Date.now() - started;
    expect(moves).toHaveLength(8);
    expect(moves.filter((move) => move.type === "turn.yield")).toHaveLength(1);
    expect(elapsed).toBeLessThan(1000);
  });
});
