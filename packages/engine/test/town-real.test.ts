import { describe, expect, it } from "vitest";

import { apply, possibleMoves } from "../src/index.js";
import type { GameState } from "../src/index.js";
import { cloneState } from "./cloneState.js";
import { component, zone } from "./townFixtures.js";
import { randomRealPlayout, startReal } from "./townRealFixtures.js";

function atBuild(state: GameState, seatId: string): GameState {
  const next = cloneState(state);
  next.phasePointer = "build-step";
  next.status = "playing";
  next.pendingDecision = null;
  delete next.phaseRequest;
  const current = next.attributes.find((attribute) => attribute.definitionId === "currentSeat");
  if (current === undefined) throw new Error("Missing currentSeat.");
  current.value = seatId;
  for (const seat of next.seats) {
    const coins = seat.attributes.find((attribute) => attribute.definitionId === "coins");
    if (coins !== undefined) coins.value = 99;
  }
  return next;
}

describe("Dice town real sample", () => {
  it.each([2, 3, 4])("starts every landmark under construction with %i players", (players) => {
    const initial = startReal(players, 42).state;
    for (const seat of initial.seats) {
      const landmarks = zone(initial, `landmarks::${seat.id}`);
      expect(landmarks.componentIds).toHaveLength(4);
      for (const id of landmarks.componentIds) {
        expect(component(initial, id).state, `${seat.id}: ${id}`).toBe("building");
      }
    }
  });

  it.each([2, 3, 4])("lets every player finish every landmark with %i players", (players) => {
    const initial = startReal(players, 42).state;
    for (const seat of initial.seats) {
      const landmarks = zone(initial, `landmarks::${seat.id}`);
      for (const id of landmarks.componentIds) {
        const state = atBuild(initial, seat.id);
        const move = possibleMoves(state, seat.id).find(
          (candidate) =>
            candidate.id.startsWith("finish-landmark:") &&
            candidate.payload.componentId === id,
        );
        expect(move, `${seat.id}: ${id}`).toBeDefined();
        if (move === undefined) continue;
        const result = apply(state, move);
        expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
        expect(component(result.state, id).state).toBe("built");
      }
    }
  });

  it.each([2, 3, 4])("has a winner for every player in 60 random games with %i players", (players) => {
    const winners = new Set<string>();
    for (let seed = 1; seed <= 60; seed += 1) {
      const result = randomRealPlayout(players, seed);
      for (const [seat, outcome] of Object.entries(result.state.results ?? {})) {
        if (outcome === "win") winners.add(seat);
      }
    }
    const expected = Array.from({ length: players }, (_, index) => `s${index + 1}`).sort();
    expect([...winners].sort()).toEqual(expected);
  }, 300000);
});
