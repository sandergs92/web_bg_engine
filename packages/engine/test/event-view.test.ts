import { describe, expect, it } from "vitest";

import { apply, redactEventsFor } from "../src/index.js";
import type {
  ComponentInstance,
  GameEvent,
  GameState,
  Move,
  SeatId,
  Visibility,
  ZoneDefinition,
} from "../src/types.js";

function definition(
  id: string,
  type: ZoneDefinition["type"],
  visibility: Visibility,
  perSeat = false,
): ZoneDefinition {
  return {
    id,
    name: id,
    type,
    visibility,
    perSeat,
    shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    host: { kind: "table" },
    roleGranted: null,
    owner: null,
    adjacency: [],
  };
}

function component(id: string, zoneId: string, position = 0): ComponentInstance {
  return {
    id,
    definitionId: "card",
    zoneId,
    position,
    cell: null,
    state: null,
    owner: null,
    attributes: [],
    childZoneIds: [],
  };
}

function makeState(): GameState {
  const zoneDefinitions = [
    definition("hidden-def", "stack", "hidden-from-all"),
    definition("hand-def", "hand", "owner-only", true),
    definition("public-def", "pool", "public"),
    definition("public-stack-def", "stack", "public"),
  ];
  const zones = [
    { id: "deck", definitionId: "hidden-def", seatId: null, componentIds: ["draw", "deck-b"] },
    { id: "hidden-deck", definitionId: "hidden-def", seatId: null, componentIds: ["hidden-a", "hidden-b"] },
    { id: "hand::s1", definitionId: "hand-def", seatId: "s1", componentIds: ["hand-card"] },
    { id: "hand::s2", definitionId: "hand-def", seatId: "s2", componentIds: ["other-card"] },
    { id: "table", definitionId: "public-def", seatId: null, componentIds: [] },
    { id: "discard", definitionId: "public-def", seatId: null, componentIds: [] },
    { id: "public-deck", definitionId: "public-stack-def", seatId: null, componentIds: ["public-a", "public-b"] },
  ];
  const components = [
    component("draw", "deck"),
    component("deck-b", "deck", 1),
    component("hidden-a", "hidden-deck"),
    component("hidden-b", "hidden-deck", 1),
    component("hand-card", "hand::s1"),
    component("other-card", "hand::s2"),
    component("public-a", "public-deck"),
    component("public-b", "public-deck", 1),
  ];
  return {
    project: {
      id: "project",
      name: "Project",
      description: "event view fixture",
      table: { width: 10, height: 10, snapGrid: null },
      rulebook: { markdown: "", version: "1", sources: [] },
      componentDefinitions: [{
        id: "card",
        type: "card",
        size: { width: 1, height: 1 },
        quantity: null,
        states: [],
        attributes: [],
        icons: [],
        traits: [],
        keywords: [],
        clauses: [],
      }],
      zoneDefinitions,
      layouts: [],
      attributes: [],
      derivedValues: [],
      coreActions: [],
      standingRules: [],
      phases: [],
      effectTemplates: [],
      vocabulary: [],
    },
    layoutId: "layout",
    seats: ["s1", "s2", "s3"].map((id) => ({
      id,
      kind: "human" as const,
      displayName: id,
      attributes: [],
    })),
    phasePointer: null,
    zones,
    components,
    attributes: [],
    modifiers: [],
    pendingDecision: null,
    openWindows: [],
    generator: { algorithm: "mulberry32", seed: 1, state: 1 },
    sequence: { nextEventSequence: 1, nextMoveSequence: 1 },
  };
}

function move(id: string, type: string, actor: SeatId, payload: Move["payload"]): Move {
  return { id, type, actor, payload };
}

function draw(id: string, componentId: string, actor: SeatId, target = "hand::s1"): Move {
  return move(id, "component.move", actor, {
    componentId,
    toZoneId: target,
    position: null,
    cell: null,
  });
}

function shuffle(id: string, zoneId: string, actor: SeatId = "s1"): Move {
  return move(id, "zone.shuffle", actor, { zoneId });
}

function event(
  sequence: number,
  type: string,
  visibility: Visibility,
  payload: GameEvent["payload"],
  parentSequence: number | null = null,
  viewers: SeatId[] = [],
): GameEvent {
  return {
    sequence,
    actor: "s1",
    type,
    cause: { moveId: "move", clauseId: null, effectId: null, parentSequence },
    payload,
    visibility,
    viewers,
  };
}

function onlyEvent(events: GameEvent[], type: string): GameEvent {
  const matches = events.filter((candidate) => candidate.type === type);
  expect(matches).toHaveLength(1);
  return matches[0]!;
}

describe("per-viewer movement and shuffle events", () => {
  it("shows a hidden-deck draw fully to the hand owner and redacts it for other seats", () => {
    const result = apply(makeState(), draw("draw-move", "draw", "s1"));
    const original = onlyEvent(result.events, "component.moved");
    const events = result.events.map((event) => event === original
      ? { ...event, cause: { ...event.cause, componentId: "draw" } }
      : event);
    const authoritative = onlyEvent(events, "component.moved");
    expect(authoritative.payload).toMatchObject({ componentId: "draw", fromZoneId: "deck", toZoneId: "hand::s1" });
    expect(authoritative.visibility).toBe("owner-only");
    expect(authoritative.viewers).toEqual(["s1"]);
    expect(onlyEvent(result.events, "move.applied")).toMatchObject({
      payload: { moveType: "component.move" },
      visibility: "public",
      viewers: [],
    });

    const owner = onlyEvent(redactEventsFor(events, result.state, "s1"), "component.moved");
    const other = onlyEvent(redactEventsFor(events, result.state, "s2"), "component.moved");
    expect(owner.payload).toEqual(authoritative.payload);
    expect(owner.cause.componentId).toBe("draw");
    expect(other.cause.componentId).toBeUndefined();
    expect(other.payload).toEqual({
      ...authoritative.payload,
      componentId: null,
      position: null,
      cell: null,
    });
  });

  it("shows a card played or discarded from a hand to viewers of the public target", () => {
    for (const target of ["table", "discard"]) {
      const result = apply(makeState(), draw(`play-${target}`, "hand-card", "s1", target));
      const authoritative = onlyEvent(result.events, "component.moved");
      expect(authoritative.visibility).toBe("public");
      for (const seat of ["s1", "s2", "s3"]) {
        const projected = onlyEvent(redactEventsFor(result.events, result.state, seat), "component.moved");
        expect(projected.payload.componentId).toBe("hand-card");
        expect(projected.payload.toZoneId).toBe(target);
      }
    }
  });

  it("keeps shuffle order only for viewers who can see the stack", () => {
    const hidden = apply(makeState(), shuffle("hidden-shuffle", "hidden-deck"));
    expect(onlyEvent(hidden.events, "move.applied").visibility).toBe("public");
    expect(onlyEvent(hidden.events, "zone.shuffled").visibility).toBe("hidden-from-all");
    for (const seat of ["s1", "s2", "s3"]) {
      const projected = onlyEvent(redactEventsFor(hidden.events, hidden.state, seat), "zone.shuffled");
      expect(projected.payload).toEqual({ zoneId: "hidden-deck" });
    }

    const publicResult = apply(makeState(), shuffle("public-shuffle", "public-deck"));
    const authoritative = onlyEvent(publicResult.events, "zone.shuffled");
    expect(authoritative.payload.order).toEqual(expect.any(Array));
    for (const seat of ["s1", "s2", "s3"]) {
      const projected = onlyEvent(redactEventsFor(publicResult.events, publicResult.state, seat), "zone.shuffled");
      expect(projected.payload).toEqual(authoritative.payload);
    }
  });

  it("allows several viewers on an owner-only event", () => {
    const privateEvent = event(1, "move.rejected", "owner-only", {
      moveType: "component.move",
      reason: "private",
    }, null, ["s1", "s2"]);
    const state = makeState();
    expect(redactEventsFor([privateEvent], state, "s1")).toHaveLength(1);
    expect(redactEventsFor([privateEvent], state, "s2")).toHaveLength(1);
    expect(redactEventsFor([privateEvent], state, "s3")).toHaveLength(0);
  });

  it("leaves out a shared event that names a card one viewer cannot see", () => {
    const transfer = event(1, "attribute.transferred", "owner-only", {
      fromHolder: { kind: "component", componentId: "hand-card" },
      toHolder: { kind: "component", componentId: "other-card" },
      amount: 1,
    }, null, ["s1", "s2"]);
    const state = makeState();
    for (const seat of ["s1", "s2", "s3"]) {
      expect(redactEventsFor([transfer], state, seat)).toEqual([]);
    }
    const own = event(1, "attribute.changed", "owner-only", {
      holder: { kind: "component", componentId: "hand-card" }, value: 2,
    }, null, ["s1"]);
    expect(redactEventsFor([own], state, "s1")).toHaveLength(1);
  });

  it("keeps children and links them to the nearest visible ancestor", () => {
    const events = [
      event(1, "move.applied", "public", { moveType: "component.move" }),
      event(2, "move.rejected", "hidden-from-all", { moveType: "component.move", reason: "hidden" }, 1),
      event(3, "move.rejected", "owner-only", { moveType: "component.move", reason: "other" }, 2, ["s2"]),
      event(4, "move.applied", "public", { moveType: "component.move" }, 3),
    ];
    const projected = redactEventsFor(events, makeState(), "s1");
    expect(projected.map((item) => item.sequence)).toEqual([1, 4]);
    expect(projected[1]?.cause.parentSequence).toBe(1);

    const orphan = redactEventsFor(events.slice(1), makeState(), "s1");
    expect(orphan.map((item) => item.sequence)).toEqual([4]);
    expect(orphan[0]?.cause.parentSequence).toBeNull();
  });

  it("does not disclose cross-hand component IDs over seeded games", () => {
    for (const seed of [1, 2, 3, 17]) {
      let state = makeState();
      state.generator = { algorithm: "mulberry32", seed, state: seed };
      const events: GameEvent[] = [];
      const play = (next: Move): void => {
        const result = apply(state, next);
        state = result.state;
        events.push(...result.events);
      };
      play(shuffle(`hidden-shuffle-${seed}`, "hidden-deck"));
      play(draw(`draw-one-${seed}`, "hidden-a", "s1"));
      play(shuffle(`public-shuffle-${seed}`, "public-deck"));
      play(draw(`draw-two-${seed}`, "hidden-b", "s2", "hand::s2"));

      const s1Stream = redactEventsFor(events, state, "s1");
      const s2Stream = redactEventsFor(events, state, "s2");
      expect(JSON.stringify(s1Stream)).not.toContain("hidden-b");
      expect(JSON.stringify(s2Stream)).not.toContain("hidden-a");
      const s1Draw = s1Stream.find((item) => item.type === "component.moved" && item.cause.moveId === `draw-one-${seed}`)!;
      const s2Draw = s2Stream.find((item) => item.type === "component.moved" && item.cause.moveId === `draw-two-${seed}`)!;
      expect(s1Draw.payload.componentId).toBe("hidden-a");
      expect(s2Draw.payload.componentId).toBe("hidden-b");
    }
  });
});
