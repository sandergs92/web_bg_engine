import { describe, expect, it } from "vitest";

import { viewFor } from "../src/index.js";
import type {
  ComponentInstance,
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
    expect(s1.pendingDecision).toEqual(state.pendingDecision);
    expect(s2.pendingDecision).toBeNull();
    expect(JSON.stringify(s2)).not.toContain("s1-private-prompt");
    expect(s1.modifiers).toEqual([]);
    expect(s1.openWindows).toEqual([]);
    expect(JSON.stringify(s1)).not.toContain("modifier-secret");
    expect(JSON.stringify(s1)).not.toContain("window-secret");
    expect(Object.keys(s1).sort()).toEqual(["attributes", "components", "modifiers", "openWindows", "pendingDecision", "phasePointer", "seats", "sequence", "zones"]);
    for (const key of ["project", "layoutId", "generator", "events", "eventLog"]) expect(s1).not.toHaveProperty(key);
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
