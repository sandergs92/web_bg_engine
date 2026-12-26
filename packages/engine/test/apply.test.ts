import { describe, expect, it } from "vitest";

import { apply } from "../src/index.js";
import type { GameState, Move, ZoneDefinition } from "../src/types.js";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function zone(id: string, type: "stack" | "pool"): ZoneDefinition {
  return { id, name: id, type, shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 }, host: { kind: "table" }, perSeat: false, roleGranted: null, visibility: "public", owner: null, adjacency: [] };
}

function makeState(): GameState {
  return {
    project: {
      id: "p", name: "P", description: "fixture",
      table: { width: 10, height: 10, snapGrid: null },
      rulebook: { markdown: "", version: "1", sources: [] },
      componentDefinitions: [{ id: "cd", type: "token", size: { width: 1, height: 1 }, quantity: null, states: [], attributes: [], icons: [], traits: [], keywords: [], clauses: [] }],
      zoneDefinitions: [zone("source", "stack"), zone("target", "pool")],
      layouts: [{ id: "l", name: "L", zones: [{ id: "source", definitionId: "source", seatId: null, componentIds: ["token"] }, { id: "target", definitionId: "target", seatId: null, componentIds: [] }], components: [{ id: "token", definitionId: "cd", zoneId: "source", position: 0, cell: null, state: null, owner: null, attributes: [], childZoneIds: [] }], setupScript: [] }],
      attributes: [{ id: "points", name: "Points", type: "number", defaultValue: 1 }],
      derivedValues: [], coreActions: [], standingRules: [], phases: [], effectTemplates: [], vocabulary: [],
    },
    layoutId: "l",
    seats: [{ id: "s1", kind: "human", displayName: "One", attributes: [{ id: "bank", definitionId: "points", name: "Bank", type: "number", value: 2 }] }],
    phasePointer: null,
    zones: [
      { id: "source", definitionId: "source", seatId: null, componentIds: ["token"] },
      { id: "target", definitionId: "target", seatId: null, componentIds: [] },
    ],
    components: [{ id: "token", definitionId: "cd", zoneId: "source", position: 0, cell: null, state: null, owner: null, attributes: [], childZoneIds: [] }],
    attributes: [{ id: "score", definitionId: "points", name: "Score", type: "number", value: 1 }],
    modifiers: [], pendingDecision: null, openWindows: [],
    generator: { algorithm: "mulberry32", seed: 1, state: 1 },
    sequence: { nextEventSequence: 5, nextMoveSequence: 7 },
  };
}

function setMove(value: unknown = 2): Move {
  return { id: "set", type: "attribute.set", actor: "s1", payload: { holder: { kind: "game" }, attributeId: "score", value } as Move["payload"] };
}

describe("public apply dispatcher", () => {
  it("accepts attribute.set and component.move with ordered causes and sequences", () => {
    const before = makeState();
    const set = apply(before, setMove());
    expect(set.events.map((event) => event.type)).toEqual(["move.applied", "attribute.changed"]);
    expect(set.events.map((event) => event.sequence)).toEqual([5, 6]);
    expect(set.events[0]).toMatchObject({ actor: "s1", cause: { moveId: "set", parentSequence: null }, payload: { moveType: "attribute.set" } });
    expect(set.events[1]?.cause).toMatchObject({ moveId: "set", parentSequence: 5 });
    expect(set.state.attributes[0]?.value).toBe(2);
    expect(set.state.sequence).toEqual({ nextEventSequence: 7, nextMoveSequence: 8 });

    const moved = apply(before, { id: "move", type: "component.move", actor: "s1", payload: { componentId: "token", toZoneId: "target", position: null, cell: null } });
    expect(moved.events.map((event) => event.type)).toEqual(["move.applied", "component.moved"]);
    expect(moved.events.map((event) => event.sequence)).toEqual([5, 6]);
    expect(moved.events[1]?.cause).toMatchObject({ moveId: "move", parentSequence: 5 });
    expect(moved.state.components[0]?.zoneId).toBe("target");
    expect(moved.state.sequence).toEqual({ nextEventSequence: 7, nextMoveSequence: 8 });

    const transferred = apply(before, { id: "transfer-ok", type: "attribute.transfer", actor: "s1", payload: { fromHolder: { kind: "game" }, fromAttributeId: "score", toHolder: { kind: "seat", seatId: "s1" }, toAttributeId: "bank", amount: 1 } });
    expect(transferred.events.map((event) => event.type)).toEqual(["move.applied", "attribute.transferred"]);
    expect(transferred.events[1]?.cause.parentSequence).toBe(5);
    expect(transferred.state.attributes[0]?.value).toBe(0);
    expect(transferred.state.seats[0]?.attributes[0]?.value).toBe(3);
  });

  it("validates optional move labels without using them for matching", () => {
    for (const label of ["", null, 1]) {
      const result = apply(makeState(), { ...setMove(), label } as unknown as Move);
      expect(result.events[0]?.type).toBe("move.rejected");
    }
    const valid = apply(makeState(), { ...setMove(), label: "Set score" });
    expect(valid.events[0]?.type).toBe("move.applied");
  });

  it("fully rolls back insufficient transfers and unsafe fractional sets", () => {
    const before = makeState();
    const expected = clone(before);
    expected.sequence = { nextEventSequence: 6, nextMoveSequence: 8 };
    const transfer = apply(before, { id: "transfer", type: "attribute.transfer", actor: "s1", payload: { fromHolder: { kind: "game" }, fromAttributeId: "score", toHolder: { kind: "seat", seatId: "s1" }, toAttributeId: "bank", amount: 2 } });
    const unsafe = apply(before, setMove(1.5));
    for (const result of [transfer, unsafe]) {
      expect(result.state).toEqual(expected);
      expect(result.events).toHaveLength(1);
      expect(result.events[0]).toMatchObject({ type: "move.rejected", actor: "s1", visibility: "owner-only", viewers: ["s1"] });
    }
    expect(transfer.events[0]?.payload.reason).toMatch(/insufficient/);
    expect(unsafe.events[0]?.payload.reason).toMatch(/safe integer/);
  });

  it("refuses unknown types without logging the original payload", () => {
    const result = apply(makeState(), { id: "unknown", type: "not.real", actor: "s1", payload: { secret: "do-not-log" } });
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ type: "move.rejected", payload: { moveType: "not.real" } });
    expect(result.events[0]?.payload.reason).toMatch(/Unsupported move type/);
    expect(JSON.stringify(result)).not.toContain("do-not-log");
  });

  it("does not persist secret payload IDs in rejection reasons", () => {
    const result = apply(makeState(), { id: "secret", type: "component.move", actor: "s1", payload: { componentId: "do-not-log", toZoneId: "target", position: null, cell: null } });
    expect(result.events[0]?.payload.reason).toBe("unknown/ambiguous");
    expect(JSON.stringify(result)).not.toContain("do-not-log");
  });

  it("redacts cross-seat hand diagnostics from event payloads", () => {
    const state = makeState();
    const hand = zone("hand", "stack");
    hand.type = "hand"; hand.perSeat = true;
    state.project.zoneDefinitions.push(hand);
    state.seats.push({ id: "s2", kind: "human", displayName: "Two", attributes: [] });
    state.zones[0]!.componentIds = [];
    state.zones.push({ id: "hand::s2", definitionId: "hand", seatId: "s2", componentIds: ["token"] });
    state.components[0]!.zoneId = "hand::s2";
    const result = apply(state, { id: "hand-move", type: "component.move", actor: "s1", payload: { componentId: "token", toZoneId: "source", position: null, cell: null } });
    expect(result.events[0]?.payload).toEqual({ moveType: "component.move", reason: "hand access" });
    expect(JSON.stringify(result.events)).not.toContain("hand::s2");
    expect(JSON.stringify(result.events)).not.toContain("s2");
  });

  it("normalizes malformed runtime moves without throwing", () => {
    const before = makeState();
    const malformed: unknown[] = [
      null,
      { type: "attribute.set", actor: "s1", payload: {} },
      { id: "bad", type: "attribute.set", actor: "nobody", payload: {} },
      { id: "bad", type: "attribute.set", actor: "s1", payload: null },
    ];
    const results = malformed.map((move) => apply(before, move as Move));
    expect(results[0]?.events[0]).toMatchObject({ actor: null, visibility: "hidden-from-all", viewers: [], cause: { moveId: null }, payload: { moveType: "unknown" } });
    expect(results[1]?.events[0]).toMatchObject({ actor: "s1", visibility: "owner-only", viewers: ["s1"], cause: { moveId: null }, payload: { moveType: "attribute.set" } });
    expect(results[2]?.events[0]).toMatchObject({ actor: null, visibility: "hidden-from-all", viewers: [], cause: { moveId: "bad" }, payload: { moveType: "attribute.set" } });
    expect(results[3]?.events[0]).toMatchObject({ actor: "s1", visibility: "owner-only", viewers: ["s1"], cause: { moveId: "bad" }, payload: { moveType: "attribute.set" } });
  });

  it("preserves inputs and is deterministic and JSON-round-trippable", () => {
    const before = makeState();
    const move = setMove();
    const inputs = clone({ before, move });
    const first = apply(before, move);
    const second = apply(before, move);
    expect(second).toEqual(first);
    expect({ before, move }).toEqual(inputs);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
    expect(JSON.parse(JSON.stringify(second))).toEqual(second);
  });
});
