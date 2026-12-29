import { describe, expect, it } from "vitest";

import { legalMoves } from "../src/index.js";
import {
  attribute,
  driver,
  hand,
  playSingleAndPay,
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

function sufferWithFlip(tavernIds: readonly string[], jesterPool: readonly string[]) {
  const initial = setGameAttributes(
    soloFlipState(["clubs-2", "clubs-ace"], tavernIds, jesterPool, "clubs-jack"),
    { spadesPlayed: 5 },
  );
  const game = driver(initial);
  game.take("s1", "component.move", { componentId: "clubs-2" });
  game.take("s1", "attack.done", { done: true });
  return game;
}

describe("Regicide review edge cases", () => {
  it("advances to s2 after s1 pays damage with three seats", () => {
    const initial = damageTable(["clubs-2"], 8, 3);
    const game = driver(initial);
    game.take("s1", "turn.yield");
    game.pay("clubs-2");
    expect(attribute(game.state, "currentSeat")).toBe("s2");
    expect(game.state.status).toBe("playing");
  });

  it("clears yielded when an ordinary card is played-cards", () => {
    const initial = setSeatAttributes(
      setGameAttributes(
        scenario({
          enemy: ["clubs-queen"],
          "castle-deck": ["spades-king"],
          "hand::s1": ["clubs-king", "clubs-2"],
          "hand::s2": ["diamonds-2"],
          attack: [],
          "played-cards": [],
          "discard-pile": [],
          "tavern-deck": [],
          "jester-pool": [],
        }),
        { spadesPlayed: 20 },
      ),
      { s1: { yielded: true } },
    );
    const result = playSingleAndPay(initial, "clubs-king");
    expect(seatAttribute(result.state, "s1", "yielded")).toBe(false);
    expect(result.state.status).toBe("playing");
  });

  it("offers the second Jester with an empty Tavern and loses only after both", () => {
    const game = sufferWithFlip([], ["jester-1", "jester-2"]);
    game.take("s1", "jester.flip");
    expect(game.state.pendingDecision?.required).toBe(false);
    expect(game.state.pendingDecision?.options.some((move) => move.type === "jester.flip")).toBe(
      true,
    );
    expect(game.state.status).toBe("playing");
    expect(attribute(game.state, "jestersUsed")).toBe(1);
    game.take("s1", "jester.flip");
    expect(attribute(game.state, "jestersUsed")).toBe(2);
    expect(game.state.status).toBe("ended");
    expect(game.state.endReason).toBe("Defeat: the damage could not be covered");
  });

  it("does not lose on entering attack with an empty hand and a Jester left", () => {
    const initial = setGameAttributes(
      soloFlipState(["clubs-king"], [], ["jester-1"], "clubs-queen"),
      { spadesPlayed: 20 },
    );
    const game = driver(initial);
    game.take("s1", "component.move", { componentId: "clubs-king" });
    expect(hand(game.state, "s1")).toEqual([]);
    expect(zone(game.state, "jester-pool").componentIds).toHaveLength(1);
    expect(game.state.phasePointer).toBe("attack");
    expect(game.state.status).toBe("playing");
    expect(legalMoves(game.state, "s1").some((move) => move.type === "jester.flip")).toBe(true);
  });
});
