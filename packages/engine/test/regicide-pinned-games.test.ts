// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apply, legalMoves, replayGame } from "../src/index.js";
import type { GameEvent, GameState, Move } from "../src/index.js";
import {
  attribute,
  cardAttribute,
  hand,
  layoutId,
  project,
  seatAttribute,
  seats,
  start,
  zone,
} from "./regicideFixtures.js";

type PinnedGame = { seats: number; seed: number; moves: Move[] };
const fixtures = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("./fixtures/regicide-games.json", import.meta.url),
    "utf8",
  ),
) as Record<string, PinnedGame>;
const allCards = project.componentDefinitions.map((definition) => definition.id).sort();

function checkAccounting(state: GameState): void {
  const placed = state.zones.flatMap((entry) => entry.componentIds);
  expect(state.components.map((card) => card.id).sort()).toEqual(allCards);
  expect(placed).toHaveLength(54);
  expect([...placed].sort()).toEqual(allCards);
  for (const card of state.components) {
    const containing = state.zones.filter((entry) => entry.componentIds.includes(card.id));
    expect(containing).toHaveLength(1);
    expect(card.zoneId).toBe(containing[0]?.id);
    // A pool has no order, so its cards all keep position 0.
    const type = project.zoneDefinitions.find(
      (definition) => definition.id === containing[0]?.definitionId,
    )?.type;
    expect(card.position).toBe(type === "pool" ? 0 : containing[0]?.componentIds.indexOf(card.id));
  }
}

function refused(event: GameEvent): boolean {
  return event.type === "move.rejected" || event.type === "move.cancelled";
}

function currentSeat(state: GameState): string {
  const value = attribute(state, "currentSeat");
  if (typeof value !== "string") throw new Error("Missing current seat.");
  return value;
}

function handValue(state: GameState, seatId: string): number {
  return hand(state, seatId).reduce((sum, id) => {
    const value = cardAttribute(state, id, "value");
    if (typeof value !== "number") throw new Error(`Missing value for ${id}.`);
    return sum + value;
  }, 0);
}

function isEnemy(state: GameState, id: string): boolean {
  const rank = cardAttribute(state, id, "rank");
  return rank === "jack" || rank === "queen" || rank === "king";
}

function checkWin(state: GameState): void {
  const enemies = state.components.filter((card) => isEnemy(state, card.id));
  expect(enemies).toHaveLength(12);
  for (const rank of ["jack", "queen", "king"]) {
    expect(enemies.filter((card) => cardAttribute(state, card.id, "rank") === rank)).toHaveLength(
      4,
    );
  }
  for (const id of ["castle-deck", "enemy"]) {
    expect(zone(state, id).componentIds.filter((cardId) => isEnemy(state, cardId))).toEqual([]);
  }
  for (const card of enemies) {
    expect(
      card.zoneId === "tavern-deck" ||
        card.zoneId === "discard-pile" ||
        card.zoneId.startsWith("hand::"),
    ).toBe(true);
  }
}

const outcomes: Record<
  string,
  {
    result: "win" | "loss";
    endReason: string;
    final(state: GameState): void;
  }
> = {
  // Rule 12.7: two Jesters used means Bronze Victory.
  win1: {
    result: "win",
    endReason: "Bronze Victory",
    final(state) {
      expect(attribute(state, "jestersUsed")).toBe(2);
      checkWin(state);
    },
  },
  win2: { result: "win", endReason: "Victory", final: checkWin },
  lossDamage2: {
    result: "loss",
    endReason: "Defeat: the damage could not be covered",
    final(state) {
      const owed = attribute(state, "owed");
      if (typeof owed !== "number") throw new Error("Missing damage owed.");
      expect(handValue(state, currentSeat(state))).toBeLessThan(owed);
    },
  },
  lossNoMove2: {
    result: "loss",
    endReason: "Defeat: no card to play and yielding is not allowed",
    final(state) {
      const current = currentSeat(state);
      const others = state.seats.filter((seat) => seat.id !== current);
      expect(hand(state, current)).toEqual([]);
      expect(others).toHaveLength(1);
      for (const seat of others) expect(seatAttribute(state, seat.id, "yielded")).toBe(true);
    },
  },
};

describe("Pinned Regicide games", () => {
  it("has a pinned game for every expected result", () => {
    expect(Object.keys(fixtures).sort()).toEqual(Object.keys(outcomes).sort());
  });

  it.each(Object.entries(fixtures))(
    "replays %s from the deal to the result",
    (key, game) => {
      const outcome = outcomes[key];
      if (outcome === undefined) throw new Error(`No expected result for ${key}.`);
      const initial = start(game.seats, game.seed);
      let state = initial.state;
      const events = [...initial.events];
      expect(initial.events.some(refused)).toBe(false);
      expect(state.status).toBe("playing");
      checkAccounting(state);

      for (const [index, move] of game.moves.entries()) {
        const offered = legalMoves(state, move.actor);
        if (
          state.pendingDecision?.required === false &&
          state.pendingDecision.seatId === move.actor
        ) {
          offered.push({
            id: "decision.decline",
            type: "decision.decline",
            actor: move.actor,
            payload: {},
          });
        }
        expect(
          offered.map((candidate) => ({ type: candidate.type, payload: candidate.payload })),
        ).toContainEqual({ type: move.type, payload: move.payload });
        const result = apply(state, move);
        expect(result.events.some(refused)).toBe(false);
        state = result.state;
        events.push(...result.events);
        expect(state.status).toBe(index === game.moves.length - 1 ? "ended" : "playing");
        checkAccounting(state);
      }

      for (const seat of state.seats) expect(state.results?.[seat.id]).toBe(outcome.result);
      expect(state.endReason).toBe(outcome.endReason);
      outcome.final(state);
      expect(
        replayGame(project, layoutId, seats(game.seats), game.seed, game.moves, events),
      ).toEqual({ state, events });
    },
    60_000,
  );
});
