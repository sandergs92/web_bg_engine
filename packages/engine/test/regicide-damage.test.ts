import { describe, expect, it } from "vitest";

import { legalMoves, replayMoves } from "../src/index.js";
import type { GameState } from "../src/index.js";
import {
  attribute,
  decline,
  derivedValue,
  driver,
  hand,
  project,
  putCards,
  seatAttribute,
  setGameAttributes,
  setSeatAttributes,
  start,
  zone,
} from "./regicideFixtures.js";

const allCards = project.componentDefinitions.map((definition) => definition.id);

function scenario(placements: Record<string, readonly string[]>, count = 2) {
  return putCards(start(count).state, placements);
}

function damageTable(
  handIds: readonly string[],
  activeShields: number,
  count = 2,
  enemy = "clubs-jack",
) {
  const castleDeck = enemy === "clubs-jack" ? "spades-king" : "clubs-jack";
  const available = allCards.filter(
    (id) => !handIds.includes(id) && id !== enemy && id !== castleDeck,
  );
  const placements: Record<string, readonly string[]> = {
    enemy: [enemy],
    "castle-deck": [castleDeck],
    "hand::s1": handIds,
    attack: [],
    "played-cards": [],
    "discard-pile": [],
    "tavern-deck": [],
    "jester-pool": [],
  };
  for (let seat = 2; seat <= count; seat += 1) {
    placements[`hand::s${seat}`] = [available[seat - 2]!];
  }
  return setGameAttributes(scenario(placements, count), { spadesPlayed: activeShields });
}

function yieldDriver(state: GameState) {
  const game = driver(state);
  game.take("s1", "turn.yield");
  return game;
}

function expectOutcome(state: GameState, reason: string, result: "win" | "loss") {
  expect(state.status).toBe("ended");
  expect(state.endReason).toBe(reason);
  for (const seat of state.seats) {
    expect(state.ranks?.[seat.id]).toBe(1);
    expect(state.results?.[seat.id]).toBe(result);
  }
}

function deck(count: number, excluded: readonly string[]): string[] {
  return allCards
    .filter((id) => !excluded.includes(id) && id !== "jester-1" && id !== "jester-2")
    .slice(0, count);
}

function soloFlipState(
  handIds: readonly string[],
  tavernIds: readonly string[],
  jesterPool: readonly string[],
  enemy = "clubs-king",
) {
  const castleDeck = enemy === "spades-king" ? "clubs-king" : "spades-king";
  return scenario(
    {
      enemy: [enemy],
      "castle-deck": [castleDeck],
      "hand::s1": handIds,
      "jester-pool": jesterPool,
      "tavern-deck": tavernIds,
      attack: [],
      "played-cards": [],
      "discard-pile": [],
    },
    1,
  );
}

function sufferWithFlip(tavernIds: readonly string[], jesterPool = ["jester-1"]) {
  const initial = setGameAttributes(
    soloFlipState(["clubs-2", "clubs-ace"], tavernIds, jesterPool, "clubs-jack"),
    { spadesPlayed: 5 },
  );
  const game = driver(initial);
  game.take("s1", "component.move", { componentId: "clubs-2" });
  game.take("s1", "attack.done", { done: true });
  return { initial, game };
}

describe("Regicide damage, yielding and losing", () => {
  it.each([
    { activeShields: 7, owed: 3 },
    { activeShields: 10, owed: 0 },
    { activeShields: 12, owed: 0 },
  ])("floors damage at zero with $activeShields activeShields", ({ activeShields, owed }) => {
    const state = damageTable(["clubs-4"], activeShields);
    expect(derivedValue(state, "enemyAttack")).toBe(owed);
    const game = yieldDriver(state);
    if (owed > 0) game.pay("clubs-4");
    expect(attribute(game.state, "owed")).toBe(0);
    expect(attribute(game.state, "currentSeat")).toBe("s2");
    expect(game.state.status).toBe("playing");
    expect(zone(game.state, "discard-pile").componentIds).toEqual(owed > 0 ? ["clubs-4"] : []);
  });

  it("replays a yield round with one payment answer per card", () => {
    const initial = damageTable(["clubs-2", "hearts-3", "spades-4"], 5);
    const game = yieldDriver(initial);
    expect(game.state.pendingDecision?.required).toBe(true);
    game.pay("clubs-2");
    expect(attribute(game.state, "owed")).toBe(3);
    expect(game.state.pendingDecision?.required).toBe(true);
    expect(hand(game.state, "s1")).toEqual(["hearts-3", "spades-4"]);
    game.pay("hearts-3");
    expect(attribute(game.state, "owed")).toBe(0);
    expect(game.state.pendingDecision).toBeNull();
    expect(hand(game.state, "s1")).toEqual(["spades-4"]);
    expect(zone(game.state, "discard-pile").componentIds).toEqual(["clubs-2", "hearts-3"]);
    expect(game.moves).toHaveLength(3);
    expect(replayMoves(initial, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });

  it.each([
    { card: "clubs-2", owed: 2, name: "exact" },
    { card: "clubs-4", owed: 3, name: "over" },
  ])("accepts an $name payment and allows an empty hand", ({ card, owed }) => {
    const state = damageTable([card], 10 - owed);
    const game = yieldDriver(state);
    game.pay(card);
    expect(attribute(game.state, "owed")).toBe(0);
    expect(hand(game.state, "s1")).toEqual([]);
    expect(game.state.status).toBe("playing");
  });

  it("uses a zero-value Jester and an ace as real payments", () => {
    const game = yieldDriver(damageTable(["jester-1", "clubs-ace", "clubs-2"], 7, 3));
    game.pay("jester-1");
    expect(attribute(game.state, "owed")).toBe(3);
    game.pay("clubs-ace");
    expect(attribute(game.state, "owed")).toBe(2);
    game.pay("clubs-2");
    expect(attribute(game.state, "owed")).toBe(0);
    expect(game.state.pendingDecision).toBeNull();
  });

  it("rejects a refused required payment without changing the table", () => {
    const game = yieldDriver(damageTable(["clubs-2", "hearts-3"], 8));
    const before = hand(game.state, "s1");
    const rejected = decline(game.state);
    expect(rejected.events.at(-1)?.type).toBe("move.rejected");
    expect(hand(rejected.state, "s1")).toEqual(before);
    expect(attribute(rejected.state, "owed")).toBe(2);
    expect(zone(rejected.state, "discard-pile").componentIds).toEqual([]);
    expect(rejected.state.pendingDecision).not.toBeNull();
  });

  it("loses when the whole hand cannot cover damage and replays", () => {
    const initial = damageTable(["clubs-ace"], 0, 2, "clubs-king");
    const before = hand(initial, "s1");
    const game = yieldDriver(initial);
    expectOutcome(game.state, "Defeat: the damage could not be covered", "loss");
    expect(hand(game.state, "s1")).toEqual(before);
    expect(zone(game.state, "discard-pile").componentIds).toEqual([]);
    expect(replayMoves(initial, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });

  it("loses when no card or yield is legal on entering attack", () => {
    const initial = setSeatAttributes(
      scenario({
        enemy: ["clubs-jack"],
        "castle-deck": ["spades-king"],
        "hand::s1": ["clubs-king"],
        "hand::s2": [],
        attack: [],
        "played-cards": [],
        "discard-pile": [],
        "tavern-deck": [],
        "jester-pool": [],
      }),
      { s2: { yielded: true } },
    );
    const game = driver(initial);
    game.take("s1", "component.move", { componentId: "clubs-king" });
    expectOutcome(game.state, "Defeat: no card to play and yielding is not allowed", "loss");
    expect(replayMoves(initial, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });

  it.each([2, 3, 4])("enforces the other-seat yield limit with %i seats", (count) => {
    const yielded = Object.fromEntries(
      Array.from({ length: count }, (_, index) => [`s${index + 1}`, { yielded: true }]),
    );
    let state = setSeatAttributes(start(count).state, yielded);
    state = setSeatAttributes(state, { s1: { yielded: false } });
    expect(legalMoves(state, "s1").some((move) => move.type === "turn.yield")).toBe(false);
    state = setSeatAttributes(state, { [`s${count}`]: { yielded: false } });
    expect(legalMoves(state, "s1").some((move) => move.type === "turn.yield")).toBe(true);
  });

  it("refuses solo yield unless soloMayYield is enabled", () => {
    const state = start(1).state;
    expect(legalMoves(state, "s1").some((move) => move.type === "turn.yield")).toBe(false);
    const allowed = setGameAttributes(state, { soloMayYield: true });
    expect(legalMoves(allowed, "s1").some((move) => move.type === "turn.yield")).toBe(true);
  });

  it("clears yield when a Jester changes the next seat", () => {
    let state = scenario(
      {
        enemy: ["clubs-king"],
        "castle-deck": ["spades-king"],
        "hand::s1": ["jester-1"],
        "hand::s2": ["clubs-2"],
        "hand::s3": ["clubs-3"],
        attack: [],
        "played-cards": [],
        "discard-pile": [],
        "tavern-deck": [],
        "jester-pool": [],
      },
      3,
    );
    state = setSeatAttributes(state, {
      s1: { yielded: true },
      s2: { yielded: true },
      s3: { yielded: true },
    });
    const game = driver(state);
    game.take("s1", "component.move", { componentId: "jester-1" });
    game.take("s1", "seat.choose", { seatId: "s3" });
    expect(attribute(game.state, "currentSeat")).toBe("s3");
    expect(seatAttribute(game.state, "s1", "yielded")).toBe(false);
    expect(legalMoves(game.state, "s3").some((move) => move.type === "turn.yield")).toBe(true);
  });
});

describe("Regicide solo Jester flips", () => {
  it("flips twice in attack, refills to eight and replays", () => {
    const excluded = ["clubs-2", "clubs-king", "spades-king"];
    const initial = soloFlipState(["clubs-2"], deck(16, excluded), ["jester-1", "jester-2"]);
    const game = driver(initial);
    game.take("s1", "jester.flip");
    expect(hand(game.state, "s1")).toHaveLength(8);
    game.take("s1", "jester.flip");
    expect(attribute(game.state, "jestersUsed")).toBe(2);
    expect(zone(game.state, "jester-pool").componentIds).toEqual([]);
    expect(hand(game.state, "s1")).toHaveLength(8);
    expect(zone(game.state, "discard-pile").componentIds).toHaveLength(9);
    expect(game.state.status).toBe("playing");
    expect(replayMoves(initial, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });

  it("flips twice in suffer-damage before paying and replays", () => {
    const excluded = ["clubs-2", "clubs-ace", "clubs-jack", "spades-king"];
    const { initial, game } = sufferWithFlip(deck(16, excluded), ["jester-1", "jester-2"]);
    expect(game.state.pendingDecision?.required).toBe(false);
    game.take("s1", "jester.flip");
    expect(game.state.pendingDecision?.required).toBe(false);
    game.take("s1", "jester.flip");
    expect(game.state.pendingDecision?.required).toBe(true);
    game.pay();
    expect(attribute(game.state, "jestersUsed")).toBe(2);
    expect(attribute(game.state, "owed")).toBe(0);
    expect(game.state.phasePointer).toBe("attack");
    expect(game.state.status).toBe("playing");
    expect(replayMoves(initial, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });

  it("stops offering flips after an optional decline", () => {
    const excluded = ["clubs-2", "clubs-ace", "clubs-jack", "spades-king"];
    const { game } = sufferWithFlip(deck(8, excluded), ["jester-1", "jester-2"]);
    game.take("s1", "jester.flip");
    const declined = decline(game.state);
    expect(attribute(declined.state, "jestersUsed")).toBe(1);
    expect(hand(declined.state, "s1")).toHaveLength(8);
    expect(zone(declined.state, "jester-pool").componentIds).toHaveLength(1);
    expect(declined.state.pendingDecision?.required).toBe(true);
  });

  it("refills against Diamonds without cancelling immunity", () => {
    const excluded = ["clubs-2", "diamonds-king", "clubs-king"];
    const initial = soloFlipState(["clubs-2"], deck(8, excluded), ["jester-1"], "diamonds-king");
    const game = driver(initial);
    game.take("s1", "jester.flip");
    expect(hand(game.state, "s1")).toHaveLength(8);
    expect(attribute(game.state, "immunityCancelled")).toBe(false);
    expect(attribute(game.state, "damageDealt")).toBe(0);
    expect(attribute(game.state, "drawsLeft")).toBe(0);
  });

  it("checks losing after a flip-jester refills from an empty Tavern", () => {
    const { game } = sufferWithFlip([]);
    game.take("s1", "jester.flip");
    expectOutcome(game.state, "Defeat: the damage could not be covered", "loss");
  });

  it("lets a flip-jester save the player from the damage loss", () => {
    const { game } = sufferWithFlip(["clubs-king", "clubs-3"]);
    game.take("s1", "jester.flip");
    expect(game.state.pendingDecision?.required).toBe(true);
    game.pay("clubs-king");
    expect(game.state.status).toBe("playing");
    expect(game.state.endReason).toBeNull();
    expect(hand(game.state, "s1")).toContain("clubs-3");
  });
});

describe("Regicide victory and last-card timing", () => {
  it.each([
    { used: 0, reason: "Gold Victory" },
    { used: 1, reason: "Silver Victory" },
    { used: 2, reason: "Bronze Victory" },
  ])("awards $reason after $used Jesters", ({ used, reason }) => {
    const initial = setGameAttributes(
      scenario(
        {
          enemy: ["spades-king"],
          "castle-deck": [],
          "hand::s1": ["clubs-ace", "clubs-king"],
          attack: [],
          "played-cards": [],
          "discard-pile": [],
          "tavern-deck": [],
          "jester-pool": [],
        },
        1,
      ),
      { jestersUsed: used },
    );
    const game = driver(initial);
    game.take("s1", "component.move", { componentId: "clubs-ace" });
    game.take("s1", "component.move", { componentId: "clubs-king" });
    expectOutcome(game.state, reason, "win");
    expect(replayMoves(initial, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });

  it("awards a shared victory to every seat", () => {
    const initial = scenario({
      enemy: ["spades-king"],
      "castle-deck": [],
      "hand::s1": ["clubs-ace", "clubs-king"],
      "hand::s2": ["diamonds-2"],
      attack: [],
      "played-cards": [],
      "discard-pile": [],
      "tavern-deck": [],
      "jester-pool": [],
    });
    const game = driver(initial);
    game.take("s1", "component.move", { componentId: "clubs-ace" });
    game.take("s1", "component.move", { componentId: "clubs-king" });
    expectOutcome(game.state, "Victory", "win");
    expect(replayMoves(initial, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });

  it("does not end when the played-cards card was the last in hand", () => {
    const state = setSeatAttributes(
      setGameAttributes(
        scenario({
          enemy: ["clubs-queen"],
          "castle-deck": ["spades-king"],
          "hand::s1": ["clubs-king"],
          "hand::s2": [],
          attack: [],
          "played-cards": [],
          "discard-pile": [],
          "tavern-deck": [],
          "jester-pool": [],
        }),
        { spadesPlayed: 20 },
      ),
      {
        s1: { yielded: true },
        s2: { yielded: true },
      },
    );
    const game = driver(state);
    game.take("s1", "component.move", { componentId: "clubs-king" });
    expect(hand(game.state, "s1")).toEqual([]);
    expect(game.state.status).toBe("playing");
    expect(game.state.endReason).toBeNull();
    expect(attribute(game.state, "currentSeat")).toBe("s2");
    expect(legalMoves(game.state, "s2").some((move) => move.type === "turn.yield")).toBe(true);
  });
});
