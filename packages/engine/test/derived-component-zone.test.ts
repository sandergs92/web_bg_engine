import { describe, expect, it } from "vitest";
import { CollectedReads, evaluateExpression, validateRuleDefinitions } from "../src/index.js";
import { setComponentIndexEnabled } from "../src/component-index.js";
import type { Expression, GameState, JsonValue, ZoneAdjacency } from "../src/index.js";
import { expressionContext, expressionState } from "./expressionFixtures.js";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const evaluate = (expression: Expression, state: GameState) =>
  evaluateExpression(expression, expressionContext(state));
const link = (
  id: string,
  zoneId: string,
  targetZoneId: string,
  kind: "zone" | "derived" = "zone",
  derivedValueId: string | null = null,
): ZoneAdjacency => ({ id, zoneId, targetZoneId, kind, derivedValueId });

function fixture(): GameState {
  const state = copy(expressionState());
  state.project.componentDefinitions[0]!.traits = ["trait-東京", "trait-🌍"];
  state.components[0]!.state = "active";
  state.components[0]!.cell = { row: 1, column: 2 };
  state.project.zoneDefinitions[0]!.roleGranted = "role-zone";

  const gridDefinition = copy(state.project.zoneDefinitions[0]!);
  gridDefinition.id = "grid-def";
  gridDefinition.type = "grid";
  gridDefinition.roleGranted = null;
  state.project.zoneDefinitions.push(gridDefinition);
  const grid = copy(state.zones[0]!);
  grid.id = "grid";
  grid.definitionId = "grid-def";
  grid.componentIds = ["g2", "g1", "g3"];
  state.zones.push(grid);
  for (const [id, row, column] of [["g1", 0, 0], ["g2", 0, 0], ["g3", 1, 1]] as const) {
    const component = copy(state.components[0]!);
    component.id = id;
    component.zoneId = "grid";
    component.cell = { row, column };
    component.state = id === "g1" ? "active" : null;
    state.components.push(component);
  }
  return state;
}

const cellComponents = (row: number, column: number): Expression => ({
  kind: "cellComponents", zoneId: l("grid"), cell: l({ row, column }),
});

describe("component and zone reads", () => {
  it("reads values, nulls, Unicode traits, and returns independent objects", () => {
    const state = fixture();
    const before = copy(state);
    expect(evaluate({ kind: "componentState", componentId: l("card") }, state)).toBe("active");
    expect(evaluate({ kind: "componentState", componentId: l("pawn") }, state)).toBeNull();
    expect(evaluate({ kind: "componentDefinition", componentId: l("card") }, state)).toBe("piece");
    const traits = evaluate({ kind: "componentTraits", componentId: l("card") }, state) as string[];
    expect(traits).toEqual(["trait-東京", "trait-🌍"]);
    const cell = evaluate({ kind: "componentCell", componentId: l("card") }, state) as { row: number; column: number };
    expect(cell).toEqual({ row: 1, column: 2 });
    expect(evaluate({ kind: "componentCell", componentId: l("pawn") }, state)).toBeNull();
    expect(evaluate({ kind: "componentCellRow", componentId: l("card") }, state)).toBe(1);
    expect(evaluate({ kind: "componentCellColumn", componentId: l("card") }, state)).toBe(2);
    expect(evaluate({ kind: "componentCellRow", componentId: l("pawn") }, state)).toBeNull();
    expect(evaluate({ kind: "componentCellColumn", componentId: l("pawn") }, state)).toBeNull();
    expect(evaluate({ kind: "componentZoneRole", componentId: l("card") }, state)).toBe("role-zone");
    state.project.zoneDefinitions[0]!.roleGranted = null;
    expect(evaluate({ kind: "componentZoneRole", componentId: l("card") }, state)).toBeNull();
    traits.push("changed");
    cell.row = 99;
    expect(state.project.componentDefinitions[0]!.traits).toEqual(["trait-東京", "trait-🌍"]);
    expect(state.components[0]!.cell).toEqual({ row: 1, column: 2 });
    state.project.zoneDefinitions[0]!.roleGranted = "role-zone";
    expect(state).toEqual(before);
  });

  it("rejects unknown and ambiguous IDs and missing definitions", () => {
    const state = fixture();
    const reads: Expression[] = [
      { kind: "componentState", componentId: l("missing") },
      { kind: "componentDefinition", componentId: l("missing") },
      { kind: "componentTraits", componentId: l("missing") },
      { kind: "componentCell", componentId: l("missing") },
      { kind: "componentCellRow", componentId: l("missing") },
      { kind: "componentCellColumn", componentId: l("missing") },
      { kind: "componentZoneRole", componentId: l("missing") },
    ];
    for (const read of reads) expect(() => evaluate(read, state)).toThrow();
    expect(() => evaluate({ kind: "adjacentZones", zoneId: l("missing") }, state)).toThrow();
    expect(() => evaluate({ kind: "cellComponents", zoneId: l("missing"), cell: l({ row: 0, column: 0 }) }, state)).toThrow();
    state.components.push(copy(state.components[0]!));
    expect(() => evaluate({ kind: "componentState", componentId: l("card") }, state)).toThrow(/Ambiguous/);
    const missingDefinition = fixture();
    missingDefinition.components[0]!.definitionId = "missing";
    expect(() => evaluate({ kind: "componentDefinition", componentId: l("card") }, missingDefinition)).toThrow();
    expect(() => evaluate({ kind: "componentTraits", componentId: l("card") }, missingDefinition)).toThrow();
    const ambiguousZone = fixture();
    ambiguousZone.zones.push(copy(ambiguousZone.zones[0]!));
    expect(() => evaluate({ kind: "adjacentZones", zoneId: l("zone") }, ambiguousZone)).toThrow(/Ambiguous/);
  });
});

describe("grid cell reads", () => {
  it("returns zero, one, and two IDs in zone order and preserves component items", () => {
    const state = fixture();
    const before = copy(state);
    expect(evaluate(cellComponents(9, 9), state)).toEqual([]);
    expect(evaluate(cellComponents(1, 1), state)).toEqual(["g3"]);
    const ids = evaluate(cellComponents(0, 0), state) as string[];
    expect(ids).toEqual(["g2", "g1"]);
    const filtered: Expression = {
      kind: "filter", of: cellComponents(0, 0),
      by: { kind: "eq", args: [{ kind: "componentState", componentId: { kind: "item" } }, l("active")] },
    };
    expect(evaluate(filtered, state)).toEqual(["g1"]);
    ids.push("changed");
    expect(state).toEqual(before);
  });

  it("invalidates cell indexes and retains scan diagnostics", () => {
    const state = fixture();
    expect(evaluate(cellComponents(0, 0), state)).toEqual(["g2", "g1"]);

    const replaced = copy(state);
    replaced.components.find((component) => component.id === "g1")!.cell = { row: 2, column: 2 };
    expect(evaluate(cellComponents(0, 0), replaced)).toEqual(["g2"]);
    expect(evaluate(cellComponents(2, 2), replaced)).toEqual(["g1"]);

    const reordered = copy(state);
    reordered.zones.find((zone) => zone.id === "grid")!.componentIds.reverse();
    expect(evaluate(cellComponents(0, 0), reordered)).toEqual(["g1", "g2"]);

    const duplicate = fixture();
    evaluate(cellComponents(0, 0), duplicate);
    duplicate.components.push(copy(duplicate.components.find((component) => component.id === "g1")!));
    expect(() => evaluate(cellComponents(0, 0), duplicate))
      .toThrow(/Ambiguous component in grid zone "grid" "g1"/);

    const missing = fixture();
    evaluate(cellComponents(0, 0), missing);
    missing.zones.find((zone) => zone.id === "grid")!.componentIds.push("missing");
    expect(() => evaluate(cellComponents(0, 0), missing))
      .toThrow(/Unknown component in grid zone "grid" "missing"/);

    setComponentIndexEnabled(false);
    try {
      expect(evaluate(cellComponents(0, 0), state)).toEqual(["g2", "g1"]);
      expect(() => evaluate(cellComponents(0, 0), duplicate))
        .toThrow(/Ambiguous component in grid zone "grid" "g1"/);
    } finally {
      setComponentIndexEnabled(true);
    }
  });

  it("reports stored zone reads when a tracker arrives after indexing", () => {
    const state = fixture();
    evaluate(cellComponents(0, 0), state);
    const reads = new CollectedReads();
    evaluateExpression(cellComponents(0, 0), { ...expressionContext(state), reads });
    expect(reads.zones.has("grid")).toBe(true);
  });

  it("rejects non-grid zones and malformed cell values", () => {
    const state = fixture();
    expect(() => evaluate({ kind: "cellComponents", zoneId: l("zone"), cell: l({ row: 0, column: 0 }) }, state)).toThrow(/grid/);
    const malformed: JsonValue[] = [
      null, [], { row: 0 }, { row: 0, column: 0, extra: true },
      { row: -1, column: 0 }, { row: 0.5, column: 0 },
      { row: Number.MAX_SAFE_INTEGER + 1, column: 0 },
    ];
    for (const cell of malformed) {
      expect(() => evaluate({ kind: "cellComponents", zoneId: l("grid"), cell: l(cell) }, state)).toThrow();
    }
  });

  it("validates both cellComponents expressions", () => {
    const state = copy(expressionState());
    state.project.derivedValues = [{
      id: "cells", name: "Cells", sourceId: "source",
      formula: { kind: "cellComponents", zoneId: l("zone"), cell: l({ row: 0, column: 0 }) },
    }];
    expect(() => validateRuleDefinitions(state.project, state.seats)).not.toThrow();
    state.project.derivedValues[0]!.formula = {
      kind: "cellComponents", zoneId: l("missing"), cell: l({ row: 0, column: 0 }),
    };
    expect(() => validateRuleDefinitions(state.project, state.seats)).toThrow(/Unknown ID/);
  });
});

describe("adjacent zone reads", () => {
  it("handles forward, backward, per-seat, duplicate links, order, and purity", () => {
    const state = fixture();
    state.project.zoneDefinitions[0]!.adjacency = [
      link("a", "zone-def", "grid-def"),
      link("b", "zone", "hand-def"),
      link("c", "zone", "grid"),
    ];
    const before = copy(state);
    const adjacent = { kind: "adjacentZones", zoneId: l("zone") } as Expression;
    const ids = evaluate(adjacent, state) as string[];
    expect(ids).toEqual(["hand::s2", "hand::s1", "grid"]);
    expect(evaluate({ kind: "adjacentZones", zoneId: l("grid") }, state)).toEqual(["zone"]);
    expect(evaluate({ kind: "adjacentZones", zoneId: l("hand::s1") }, state)).toEqual(["zone"]);
    ids.push("zone");
    expect(state).toEqual(before);
    state.project.zoneDefinitions[0]!.adjacency = [link("bad", "zone", "grid", "zone", "enabled")];
    expect(() => evaluate(adjacent, state)).toThrow(/null derived value/);
  });

  it("enables derived links only for true and detects cycles", () => {
    const state = fixture();
    state.project.zoneDefinitions[0]!.adjacency = [
      link("derived", "zone-def", "grid-def", "derived", "enabled"),
    ];
    state.project.derivedValues = [{
      id: "enabled", name: "Enabled", sourceId: "source", formula: l(true),
    }];
    const adjacent = { kind: "adjacentZones", zoneId: l("zone") } as Expression;
    expect(evaluate(adjacent, state)).toEqual(["grid"]);
    for (const value of [false, null] as const) {
      state.project.derivedValues[0]!.formula = l(value);
      expect(evaluate(adjacent, state)).toEqual([]);
    }
    state.project.derivedValues[0]!.formula = l("yes");
    expect(() => evaluate(adjacent, state)).toThrow(/boolean or null/);
    state.project.derivedValues[0]!.formula = { kind: "adjacentZones", zoneId: l("zone") };
    expect(() => evaluate(adjacent, state)).toThrow(/cycle/);
    state.project.derivedValues[0]!.formula = { kind: "item" };
    expect(() => evaluateExpression(adjacent, {
      ...expressionContext(state), item: { kind: "component", id: "card" },
    })).toThrow(/item/);
  });
});
