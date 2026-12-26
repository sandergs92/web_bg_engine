import { describe, expect, it } from "vitest";

import { redactEventsFor, viewFor } from "../src/index.js";
import type {
  ComponentInstance,
  GameEvent,
  GameState,
  SeatId,
  Visibility,
  ZoneDefinition,
  ZoneInstance,
} from "../src/types.js";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function zoneDefinition(
  id: string,
  visibility: Visibility,
  owner: SeatId | null = null,
): ZoneDefinition {
  return { id, name: id, type: "hand", shape: { kind: "rectangle", x: 0, y: 0, width: 1, height: 1 }, host: { kind: "table" }, perSeat: false, roleGranted: null, visibility, owner, adjacency: [] };
}

function zone(id: string, definitionId: string, seatId: SeatId | null, componentIds: string[]): ZoneInstance {
  return { id, definitionId, seatId, componentIds };
}

function component(id: string, zoneId: string, value: string, childZoneIds: string[] = []): ComponentInstance {
  return { id, definitionId: "card", zoneId, position: 0, cell: null, state: null, owner: null, attributes: [{ id: `${id}-attribute`, definitionId: "secret", name: "Secret", type: "string", value }], childZoneIds };
}

function makeState(): GameState {
  return {
    project: {
      id: "project", name: "Project", description: "view fixture",
      table: { width: 1, height: 1, snapGrid: null },
      rulebook: { markdown: "", version: "1", sources: [] }, componentDefinitions: [],
      zoneDefinitions: [
        zoneDefinition("public-def", "public"),
        zoneDefinition("s1-def", "owner-only", "s2"),
        zoneDefinition("s2-def", "owner-only", "s1"),
        zoneDefinition("hidden-def", "hidden-from-all"),
        zoneDefinition("defined-def", "owner-only", "s1"),
      ],
      layouts: [], attributes: [], derivedValues: [], coreActions: [], standingRules: [],
      phases: [], effectTemplates: [], vocabulary: [],
    },
    layoutId: "layout",
    seats: [
      { id: "s1", kind: "human", displayName: "One", attributes: [{ id: "seat-note", definitionId: "note", name: "Note", type: "json", value: { text: "public" } }] },
      { id: "s2", kind: "bot", displayName: "Two", attributes: [] },
    ],
    phasePointer: "phase",
    zones: [
      zone("public", "public-def", null, ["public-card", "hidden-card"]),
      zone("s1-hand", "s1-def", "s1", ["s1-card", "hidden-card"]),
      zone("s2-hand", "s2-def", "s2", ["s2-card"]),
      zone("hidden", "hidden-def", null, ["hidden-card"]),
      zone("defined-owner", "defined-def", null, ["defined-card"]),
    ],
    components: [
      component("public-card", "public", "public-value", ["s1-hand", "s2-hand", "hidden"]),
      component("s1-card", "s1-hand", "s1-secret", ["hidden"]),
      component("s2-card", "s2-hand", "s2-secret"),
      component("hidden-card", "hidden", "hidden-secret"),
      component("defined-card", "defined-owner", "defined-secret"),
    ],
    attributes: [{ id: "game-score", definitionId: "score", name: "Score", type: "number", value: 7 }],
    modifiers: [{ id: "modifier-secret", sourceId: "hidden-card", ruleId: "rule", scope: { kind: "all" }, duration: { kind: "source" }, value: "hidden-secret" }],
    pendingDecision: { id: "decision", kind: "prompt", seatId: "s1", moveId: null, cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null }, options: [{ id: "choose", type: "attribute.set", actor: "s1", payload: { attributeId: "game-score", value: 1 } }], prompt: "s1-private-prompt" },
    openWindows: [{ id: "window-secret", name: "hidden-window", timing: "when", eventSequence: 1, cause: { moveId: "hidden-move", clauseId: null, effectId: null, parentSequence: null }, queuedEffects: [] }],
    generator: { algorithm: "mulberry32", seed: 1, state: 1 },
    sequence: { nextEventSequence: 9, nextMoveSequence: 4 },
  };
}

function event(
  sequence: number,
  type = "move.applied",
  visibility: Visibility = "public",
  payload: GameEvent["payload"] = { moveType: "zone.move" },
  parentSequence: number | null = null,
  viewers: SeatId[] = [],
): GameEvent {
  return {
    sequence,
    actor: "s1",
    type,
    cause: { moveId: "move", clauseId: "clause", effectId: "effect", parentSequence },
    payload,
    visibility,
    viewers,
  };
}

describe("viewFor", () => {
  it("redacts zones, components, attributes, and nested references", () => {
    const state = makeState();
    const s1 = viewFor(state, "s1");
    const s2 = viewFor(state, "s2");
    expect(s1.zones.map((zone) => zone.id)).toEqual(["public", "s1-hand", "defined-owner"]);
    expect(s2.zones.map((zone) => zone.id)).toEqual(["public", "s2-hand"]);
    expect(s1.components.map((component) => component.id)).toEqual(["public-card", "s1-card", "defined-card"]);
    expect(s2.components.map((component) => component.id)).toEqual(["public-card", "s2-card"]);
    expect(s1.components.find((component) => component.id === "s1-card")?.attributes).toEqual(state.components.find((component) => component.id === "s1-card")?.attributes);
    expect(s2.components.find((component) => component.id === "s2-card")?.attributes).toEqual(state.components.find((component) => component.id === "s2-card")?.attributes);
    expect(s1.zones.find((zone) => zone.id === "public")?.componentIds).toEqual(["public-card"]);
    expect(s1.zones.find((zone) => zone.id === "s1-hand")?.componentIds).toEqual(["s1-card"]);
    expect(s1.components.find((component) => component.id === "public-card")?.childZoneIds).toEqual(["s1-hand"]);
    expect(s2.components.find((component) => component.id === "public-card")?.childZoneIds).toEqual(["s2-hand"]);
    expect(s1.components.find((component) => component.id === "s1-card")?.childZoneIds).toEqual([]);
    for (const view of [s1, s2]) {
      expect(view.zones.some((zone) => zone.id === "hidden")).toBe(false);
      expect(view.components.some((component) => component.id === "hidden-card")).toBe(false);
      expect(JSON.stringify(view)).not.toContain("hidden-secret");
      expect(JSON.stringify(view)).not.toContain("hidden-card");
    }
    expect(JSON.stringify(s1)).not.toContain("s2-secret");
    expect(JSON.stringify(s2)).not.toContain("s1-secret");
    expect(s1.attributes).toEqual(state.attributes);
    expect(s1.seats).toEqual(state.seats);
  });

  it("omits hidden-only and ambiguous memberships", () => {
    const hiddenOnly = makeState();
    for (const zone of hiddenOnly.zones) {
      if (zone.id !== "hidden") {
        zone.componentIds = zone.componentIds.filter((id) => id !== "hidden-card");
      }
    }
    hiddenOnly.components.find((component) => component.id === "hidden-card")!.zoneId = "public";
    const hiddenView = viewFor(hiddenOnly, "s2");
    expect(hiddenView.components.map((component) => component.id)).toEqual(["public-card", "s2-card"]);
    expect(hiddenView.zones.find((zone) => zone.id === "public")?.componentIds).toEqual(["public-card"]);
    expect(JSON.stringify(hiddenView)).not.toContain("hidden-secret");

    const ambiguous = makeState();
    ambiguous.zones.find((zone) => zone.id === "public")!.componentIds.push("s2-card");
    const ambiguousView = viewFor(ambiguous, "s2");
    expect(ambiguousView.components.map((component) => component.id)).toEqual(["public-card"]);
    expect(ambiguousView.zones.find((zone) => zone.id === "s2-hand")?.componentIds).toEqual([]);
    expect(JSON.stringify(ambiguousView)).not.toContain("s2-secret");
  });

  it("omits duplicate component and zone identities", () => {
    const duplicateComponent = makeState();
    const copy = clone(duplicateComponent.components.find((component) => component.id === "public-card")!);
    copy.attributes[0]!.value = "clone-secret";
    duplicateComponent.components.push(copy);
    const componentView = viewFor(duplicateComponent, "s2");
    expect(componentView.components.map((component) => component.id)).toEqual(["s2-card"]);
    expect(componentView.zones.find((zone) => zone.id === "public")?.componentIds).toEqual([]);
    expect(JSON.stringify(componentView)).not.toContain("clone-secret");

    const duplicateZone = makeState();
    const copyZone = clone(duplicateZone.zones.find((zone) => zone.id === "public")!);
    copyZone.componentIds = [];
    duplicateZone.zones.push(copyZone);
    const zoneView = viewFor(duplicateZone, "s2");
    expect(zoneView.zones.map((zone) => zone.id)).toEqual(["s2-hand"]);
    expect(zoneView.components.map((component) => component.id)).toEqual(["s2-card"]);
    expect(JSON.stringify(zoneView)).not.toContain("public-card");
  });

  it("keeps prompts private and omits authoritative and step-3 records", () => {
    const state = makeState();
    const s1 = viewFor(state, "s1");
    const s2 = viewFor(state, "s2");
    expect(s1.pendingDecision).toEqual({ ...state.pendingDecision, canDecline: false });
    expect(s2.pendingDecision).toBeNull();
    expect(JSON.stringify(s2)).not.toContain("s1-private-prompt");
    expect(s1.modifiers).toEqual([]);
    expect(s1.openWindows).toEqual([{
      id: "window-secret",
      name: "hidden-window",
      timing: "when",
      eventSequence: 1,
      cause: state.openWindows[0]!.cause,
    }]);
    expect(JSON.stringify(s1)).not.toContain("modifier-secret");
    expect(JSON.stringify(s1)).not.toContain("queuedEffects");
    expect(Object.keys(s1).sort()).toEqual(["activeSeats", "attributes", "components", "derivedValues", "endReason", "hiddenZones", "legalMoves", "modifiers", "openWindows", "pendingDecision", "phasePointer", "ranking", "ranks", "results", "scores", "seats", "sequence", "status", "waitingFor", "zones"]);
    for (const key of ["project", "layoutId", "generator", "events", "eventLog"]) expect(s1).not.toHaveProperty(key);
  });

  it("exposes active seats and whether a decision can be declined", () => {
    const state = makeState();
    const pending = state.pendingDecision!;
    const continuation = {
      stage: "move" as const,
      originalState: clone(state),
      move: null,
      entries: [],
      emittedCount: 0,
    };
    state.pendingDecision = { ...pending, options: [], required: true, continuation };
    expect(viewFor(state, "s1").pendingDecision?.canDecline).toBe(true);

    state.pendingDecision = {
      ...pending,
      options: [],
      required: false,
      continuation: { ...continuation, stage: "settle" },
    };
    expect(viewFor(state, "s1").pendingDecision?.canDecline).toBe(true);

    state.pendingDecision = {
      ...pending,
      options: [],
      required: true,
      continuation: { ...continuation, stage: "settle" },
    };
    expect(viewFor(state, "s1").pendingDecision?.canDecline).toBe(false);
    expect(viewFor(state, "s1").activeSeats).toEqual(["s1", "s2"]);

    state.status = "ended";
    expect(viewFor(state, "s1").activeSeats).toEqual([]);
  });

  it("requires exactly one matching seat", () => {
    const state = makeState();
    expect(() => viewFor(state, "missing")).toThrow('Unknown player "missing"');
    state.seats.push(state.seats[0]!);
    expect(() => viewFor(state, "s1")).toThrow('Ambiguous player "s1"');
  });

  it("is deterministic, JSON-safe, input-pure, and deeply cloned", () => {
    const state = makeState();
    const before = clone(state);
    const first = viewFor(state, "s1");
    expect(viewFor(state, "s1")).toEqual(first);
    expect(clone(first)).toEqual(first);
    expect(state).toEqual(before);
    const original = state.components.find((component) => component.id === "s1-card")!;
    const projected = first.components.find((component) => component.id === "s1-card")!;
    expect(projected).not.toBe(original);
    expect(projected.attributes).not.toBe(original.attributes);
    projected.attributes[0]!.value = "changed";
    first.seats[0]!.attributes[0]!.value = { text: "changed" };
    first.attributes[0]!.value = 8;
    first.zones[0]!.componentIds.push("changed");
    first.pendingDecision!.prompt = "changed";
    first.sequence.nextEventSequence = 99;
    expect(state).toEqual(before);
  });
});

describe("redactEventsFor", () => {
  it("whitelists public payloads and omits unknown or incomplete events", () => {
    const known = event(1, "move.applied", "public", {
      moveType: "zone.move",
      extra: { secret: "remove" },
    });
    const unknown = event(2, "move.rejected");
    const initialized = event(3, "game.initialized", "public", { layoutId: "layout", seed: 123 });
    const result = redactEventsFor([known, unknown, initialized], makeState(), "s1");
    expect(result).toHaveLength(2);
    expect(result[0]?.payload).toEqual({ moveType: "zone.move" });
    expect(result[0]?.sequence).toBe(1);
    expect(result[1]?.payload).toEqual({ layoutId: "layout" });
  });

  it("keeps public children of hidden events with a null parent", () => {
    const hidden = event(1, "move.applied", "hidden-from-all", {
      nested: { secret: "hidden-nested" },
    });
    const child = event(2, "move.applied", "public", { moveType: "zone.move" }, 1);
    const result = redactEventsFor([hidden, child], makeState(), "s1");
    expect(result.map((item) => item.sequence)).toEqual([2]);
    expect(result[0]?.cause.parentSequence).toBeNull();
    expect(JSON.stringify(result)).not.toContain("hidden-nested");
  });

  it("applies owner-only viewer rules to every listed viewer", () => {
    const sole = event(1, "move.applied", "owner-only", {
      nested: { secret: "owner-nested" },
    }, null, ["s1"]);
    const multi = event(2, "move.applied", "owner-only", { nested: { secret: "multi" } }, null, ["s1", "s2"]);
    const empty = event(3, "move.applied", "owner-only", { nested: { secret: "empty" } });
    const state = makeState();
    const s1 = redactEventsFor([sole, multi, empty], state, "s1");
    expect(s1).toEqual([sole, multi]);
    expect(s1[0]?.payload).toEqual({ nested: { secret: "owner-nested" } });
    expect(redactEventsFor([sole, multi, empty], state, "s2")).toEqual([multi]);
  });

  it("keeps events with missing, future, self, and cyclic parents", () => {
    const external = event(1, "move.applied", "public", { moveType: "zone.move" }, 99);
    const future = event(2, "move.applied", "public", { moveType: "zone.move" }, 3);
    const self = event(3, "move.applied", "public", { moveType: "zone.move" }, 3);
    const root = event(4);
    const cyclicA = event(5, "move.applied", "public", { moveType: "zone.move" }, 6);
    const cyclicB = event(6, "move.applied", "public", { moveType: "zone.move" }, 5);
    const result = redactEventsFor([external, future, self, root, cyclicA, cyclicB], makeState(), "s1");
    expect(result.map((item) => item.sequence)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.map((item) => item.cause.parentSequence)).toEqual([null, null, null, null, null, null]);
  });

  it("retains valid public parents and preserves cause metadata", () => {
    const parent = event(1);
    const child = event(2, "component.moved", "public", {
      componentId: "card", fromZoneId: "public", toZoneId: "public", position: 0, cell: null, extra: "remove",
    }, 1);
    const result = redactEventsFor([parent, child], makeState(), "s1");
    expect(result.map((item) => item.sequence)).toEqual([1, 2]);
    expect(result[1]?.cause).toEqual({ moveId: "move", clauseId: "clause", effectId: "effect", parentSequence: 1 });
    expect(result[1]?.payload).toEqual({ componentId: "card", fromZoneId: "public", toZoneId: "public", position: 0, cell: null });
  });

  it("omits duplicate events and re-links their children", () => {
    const first = event(1);
    const duplicate = event(1);
    const child = event(2, "move.applied", "public", { moveType: "zone.move" }, 1);
    const root = event(3);
    const result = redactEventsFor([first, duplicate, child, root], makeState(), "s1");
    expect(result.map((item) => item.sequence)).toEqual([2, 3]);
    expect(result[0]?.cause.parentSequence).toBeNull();
  });

  it("is pure, deterministic, JSON-safe, and deeply cloned", () => {
    const state = makeState();
    const events = [
      event(1, "move.applied", "owner-only", { nested: { secret: "private" } }, null, ["s1"]),
      event(2, "move.applied", "public", { moveType: "zone.move", extra: "remove" }, 1),
    ];
    const eventsBefore = clone(events);
    const stateBefore = clone(state);
    const first = redactEventsFor(events, state, "s1");
    expect(redactEventsFor(events, state, "s1")).toEqual(first);
    expect(clone(first)).toEqual(first);
    expect(events).toEqual(eventsBefore);
    expect(state).toEqual(stateBefore);
    const owner = first[0]!;
    const child = first[1]!;
    expect(owner).not.toBe(events[0]);
    expect(child).not.toBe(events[1]);
    (owner.payload.nested as { secret: string }).secret = "changed";
    owner.cause.moveId = "changed";
    owner.viewers.push("s2");
    child.payload.moveType = "changed";
    expect(events).toEqual(eventsBefore);
    expect(state).toEqual(stateBefore);
  });

  it("omits unsafe nested public data and strips extra metadata", () => {
    const badCell = event(1, "component.moved", "public", {
      componentId: "card", fromZoneId: "public", toZoneId: "public", position: 0, cell: { row: 0, column: 0, secret: "hidden" },
    });
    const goodCell = event(2, "component.moved", "public", {
      componentId: "card", fromZoneId: "public", toZoneId: "public", position: 0, cell: { row: 1, column: 2 },
    });
    const goodHolder = event(3, "attribute.changed", "public", {
      holder: { kind: "seat", seatId: "s1" }, attributeId: "a", definitionId: "d", value: "ok",
    });
    const badHolder = event(4, "attribute.changed", "public", {
      holder: { kind: "seat", seatId: "s1", secret: "hidden" }, attributeId: "a", definitionId: "d", value: "ok",
    });
    const objectValue = event(5, "attribute.changed", "public", {
      holder: { kind: "game" }, attributeId: "a", definitionId: "d", value: { secret: "hidden" },
    });
    const withMetadata = { ...goodCell, extra: "hidden", cause: { ...goodCell.cause, extra: "hidden" } };
    const result = redactEventsFor([badCell, withMetadata, goodHolder, badHolder, objectValue], makeState(), "s1");
    expect(result.map((item) => item.sequence)).toEqual([2, 3]);
    expect(result[0]?.payload.cell).toEqual({ row: 1, column: 2 });
    expect(result[1]?.payload.holder).toEqual({ kind: "seat", seatId: "s1" });
    expect(Object.keys(result[0]!)).toEqual(["sequence", "actor", "type", "cause", "payload", "visibility", "viewers"]);
    expect(Object.keys(result[0]!.cause)).toEqual(["moveId", "clauseId", "effectId", "parentSequence"]);
  });

  it("retains a multi-level public cause chain", () => {
    const events = [event(1), event(2, "move.applied", "public", { moveType: "zone.move" }, 1), event(3, "move.applied", "public", { moveType: "zone.move" }, 2)];
    expect(redactEventsFor(events, makeState(), "s1").map((item) => item.sequence)).toEqual([1, 2, 3]);
  });

  it("requires string-only shuffle orders", () => {
    const bad = event(1, "zone.shuffled", "public", { zoneId: "z", order: ["a", 1] });
    const good = event(2, "zone.shuffled", "public", { zoneId: "z", order: ["a", "b"] });
    expect(redactEventsFor([bad, good], makeState(), "s1").map((item) => item.sequence)).toEqual([2]);
  });

  it("requires exactly one matching seat", () => {
    const state = makeState();
    expect(() => redactEventsFor([], state, "missing")).toThrow('Unknown player "missing"');
    state.seats.push(state.seats[0]!);
    expect(() => redactEventsFor([], state, "s1")).toThrow('Ambiguous player "s1"');
  });
});
