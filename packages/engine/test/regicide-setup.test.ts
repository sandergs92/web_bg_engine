// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { initializeGame, replayGame, viewFor } from "../src/index.js";
import type { ApplyResult, GameState, Project, Seat, ZoneInstance } from "../src/index.js";

const project = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/regicide.json", import.meta.url),
    "utf8",
  ),
) as Project;
const layoutId = "regicide-layout";

function seats(count: number): Seat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "human",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}

function start(count: number, seed = 7): ApplyResult {
  return initializeGame(project, layoutId, seats(count), seed);
}

function zone(state: GameState, id: string): ZoneInstance {
  const found = state.zones.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Missing zone ${id}.`);
  return found;
}

function rank(state: GameState, componentId: string): unknown {
  const component = state.components.find((entry) => entry.id === componentId);
  return component?.attributes.find((entry) => entry.definitionId === "rank")?.value;
}

function attribute(state: GameState, id: string): unknown {
  return state.attributes.find((entry) => entry.definitionId === id)?.value;
}

function isJester(id: string): boolean {
  return id === "jester-1" || id === "jester-2";
}

function handZones(state: GameState): ZoneInstance[] {
  return state.zones.filter((entry) => entry.definitionId === "hand");
}

const handSizes: Record<number, number> = { 1: 8, 2: 7, 3: 6, 4: 5 };
const tavernJesters: Record<number, number> = { 1: 0, 2: 0, 3: 1, 4: 2 };

describe("Regicide project JSON setup", () => {
  it("contains the complete card and table definitions", () => {
    expect(project.componentDefinitions).toHaveLength(54);
    expect(project.table).toEqual({ width: 900, height: 600, snapGrid: null });
    expect(project.seatRange).toEqual({ minimum: 1, maximum: 4 });
    expect(project.ruleConfig).toEqual({ maxAutomaticIterations: 1000 });
    expect(project.rulebook.sources).toEqual([
      {
        id: "regicide-rulebook",
        title: "Regicide rules (A4)",
        version: "A4-2021-10-19",
        kind: "rulebook",
      },
    ]);
    for (const definition of project.componentDefinitions) {
      expect(definition).toMatchObject({
        type: "card",
        size: { width: 63.5, height: 88 },
        quantity: 1,
      });
      expect(definition.attributes.map((entry) => entry.id)).toEqual([
        "suit",
        "rank",
        "value",
        "attack",
        "health",
      ]);
      expect(definition.appearance?.kind).toBe("card");
    }
    expect(
      project.componentDefinitions.find((entry) => entry.id === "hearts-7")?.attributes,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "suit", defaultValue: "hearts" }),
        expect.objectContaining({ id: "rank", defaultValue: "7" }),
        expect.objectContaining({ id: "value", defaultValue: 7 }),
      ]),
    );
    expect(
      project.componentDefinitions.find((entry) => entry.id === "spades-king")?.attributes,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "value", defaultValue: 20 }),
        expect.objectContaining({ id: "attack", defaultValue: 20 }),
        expect.objectContaining({ id: "health", defaultValue: 40 }),
      ]),
    );
    expect(
      project.componentDefinitions.find((entry) => entry.id === "jester-1")?.attributes,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "suit", defaultValue: "none" }),
        expect.objectContaining({ id: "rank", defaultValue: "jester" }),
        expect.objectContaining({ id: "value", defaultValue: 0 }),
      ]),
    );
  });

  it.each([1, 2, 3, 4])("sets up %i seats without losing or duplicating cards", (count) => {
    const initial = start(count);
    const state = initial.state;
    expect(state.pendingDecision).toBeNull();
    expect(state.phasePointer).toBe("attack");
    expect(attribute(state, "currentSeat")).toBe("s1");

    const enemy = zone(state, "enemy");
    expect(enemy.componentIds).toHaveLength(1);
    expect(rank(state, enemy.componentIds[0]!)).toBe("jack");

    const castleDeck = zone(state, "castle-deck").componentIds;
    expect(castleDeck).toHaveLength(11);
    expect(castleDeck.slice(0, 4).map((id) => rank(state, id))).toEqual(Array(4).fill("king"));
    expect(castleDeck.slice(4, 8).map((id) => rank(state, id))).toEqual(Array(4).fill("queen"));
    expect(castleDeck.slice(8).map((id) => rank(state, id))).toEqual(Array(3).fill("jack"));

    expect(handZones(state).map((hand) => hand.seatId)).toEqual(
      seats(count).map((seat) => seat.id),
    );
    for (const hand of handZones(state)) {
      expect(hand.componentIds).toHaveLength(handSizes[count]!);
    }
    const view = viewFor(state, "s1");
    expect(view.derivedValues?.tavernJesters).toBe(tavernJesters[count]);
    for (let index = 1; index <= count; index += 1) {
      expect(view.derivedValues?.[`maxHand::s${index}`]).toBe(handSizes[count]);
    }

    const tavernJesterCount = zone(state, "tavern-deck").componentIds.filter(isJester).length;
    const handJesterCount = handZones(state)
      .flatMap((hand) => hand.componentIds)
      .filter(isJester).length;
    // Jesters allocated to the Tavern can subsequently be dealt into a hand.
    expect(tavernJesterCount + handJesterCount).toBe(tavernJesters[count]);
    const jesterMoves = initial.events
      .filter(
        (event) => event.type === "component.moved" && isJester(String(event.payload.componentId)),
      )
      .map((event) => `${String(event.payload.fromZoneId)} to ${String(event.payload.toZoneId)}`);
    expect(jesterMoves.filter((step) => step === "jesterBox to tavern-deck")).toHaveLength(
      tavernJesters[count]!,
    );
    expect(jesterMoves.some((step) => step.startsWith("jesterBox to hand"))).toBe(false);
    if (count === 1) {
      expect(zone(state, "jesterBox").componentIds).toEqual([]);
      expect(zone(state, "jester-pool").componentIds).toHaveLength(2);
    } else {
      expect(zone(state, "jesterBox").componentIds).toHaveLength(2 - tavernJesters[count]!);
      expect(zone(state, "jester-pool").componentIds).toEqual([]);
    }

    const memberships = state.zones.flatMap((entry) => entry.componentIds);
    expect(memberships).toHaveLength(54);
    expect(new Set(memberships).size).toBe(54);
    expect([...memberships].sort()).toEqual(
      project.componentDefinitions.map((entry) => entry.id).sort(),
    );
  });

  it("is seed deterministic and changes the layout with another seed", () => {
    for (const count of [1, 2, 3, 4]) {
      expect(start(count, 7)).toEqual(start(count, 7));
      expect(start(count, 7).state.zones).not.toEqual(start(count, 8).state.zones);
    }
  });

  it.each([0, 5])("refuses %i seats", (count) => {
    expect(() => start(count)).toThrow(/seatRange/);
  });

  it.each([1, 2, 3, 4])(
    "shows each of %i seats its own hand and hides every other card ID",
    (count) => {
      const state = start(count).state;
      for (const seat of seats(count)) {
        const view = viewFor(state, seat.id);
        const serialized = JSON.stringify(view);
        const visibleHands = view.zones.filter((entry) => entry.definitionId === "hand");
        expect(visibleHands.map((entry) => entry.id)).toEqual([`hand::${seat.id}`]);
        for (const id of zone(state, `hand::${seat.id}`).componentIds) {
          expect(serialized).toContain(id);
        }
        const hiddenIds = state.zones
          .filter(
            (entry) =>
              entry.id === "castle-deck" ||
              entry.id === "tavern-deck" ||
              (entry.definitionId === "hand" && entry.seatId !== seat.id),
          )
          .flatMap((entry) => entry.componentIds);
        for (const id of hiddenIds) expect(serialized).not.toContain(id);
      }
    },
  );

  it.each([1, 2, 3, 4])("replays setup for %i seats", (count) => {
    const initial = start(count, 19);
    expect(replayGame(project, layoutId, seats(count), 19, [], initial.events)).toEqual(initial);
  });
});
