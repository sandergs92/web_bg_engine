import { describe, expect, it } from "vitest";

import {
  CollectedReads,
  evaluateExpression,
  validateRuleDefinitions,
  valuesRulesRead,
  viewFor,
} from "../src/index.js";
import { evaluateItems } from "../src/derived.js";
import {
  derivedMemoForState,
  setDerivedMemoEnabled,
} from "../src/derived-memo.js";
import { setComponentIndexEnabled } from "../src/component-index.js";
import {
  ExpressionCache,
  expressionIsInvariant,
  setExpressionCacheEnabled,
} from "../src/expression-cache.js";
import type { Expression, GameState, JsonValue } from "../src/index.js";
import { expressionContext, expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const item = (): Expression => ({ kind: "item" });

function evaluate(expression: Expression, state: GameState = expressionState()): JsonValue {
  return evaluateExpression(expression, expressionContext(state));
}

describe("T2 expressions", () => {
  it("reads the seat of a concrete zone and reports that zone read", () => {
    const state = expressionState();
    const reads = new CollectedReads();
    const expression: Expression = { kind: "zoneSeat", zoneId: l("hand::s1") };
    expect(evaluateExpression(expression, { state, reads })).toBe("s1");
    expect(evaluate({ kind: "zoneSeat", zoneId: l("zone") }, state)).toBeNull();
    expect([...reads.zones]).toEqual(["hand::s1"]);
    expect(() => evaluate({ kind: "zoneSeat", zoneId: l("missing") }, state))
      .toThrow(/Unknown concrete zone/);
    state.zones.find((zone) => zone.id === "hand::s1")!.seatId = "missing";
    expect(() => evaluate({ kind: "zoneSeat", zoneId: l("hand::s1") }, state))
      .toThrow(/Unknown seat/);
  });

  it("keeps component, seat and value kinds through distinct", () => {
    const state = expressionState();
    const extra = {
      ...state.components.find((component) => component.id === "pawn")!,
      id: "pawn-2",
      owner: "s1",
    };
    state.components.push(extra);
    state.zones[0]!.componentIds.push("pawn-2");
    const components: Expression = {
      kind: "distinct",
      of: { kind: "components", zoneId: l("zone") },
      by: { kind: "componentOwner", componentId: item() },
    };
    expect(evaluate(components, state)).toEqual(["card", "pawn"]);
    expect(evaluateItems(components, expressionContext(state)).map((entry) => entry.kind))
      .toEqual(["component", "component"]);

    const seats: Expression = { kind: "distinct", of: { kind: "seats" }, by: item() };
    expect(evaluate(seats, state)).toEqual(["s2", "s1"]);
    expect(evaluateItems(seats, expressionContext(state)).map((entry) => entry.kind))
      .toEqual(["seat", "seat"]);

    const values: Expression = {
      kind: "distinct",
      of: l([1, 2, 2, 1, { a: 1, b: 2 }, { b: 2, a: 1 }]),
      by: item(),
    };
    expect(evaluate(values, state)).toEqual([1, 2, { a: 1, b: 2 }]);
  });

  it("validates both expressions and judges item-dependent cache use", () => {
    const state = expressionState();
    const zoneSeat: Expression = { kind: "zoneSeat", zoneId: l("zone") };
    const distinct: Expression = {
      kind: "distinct",
      of: { kind: "components", zoneId: l("zone") },
      by: { kind: "componentDefinition", componentId: item() },
    };
    state.project.derivedValues = [
      { id: "seat", name: "Seat", sourceId: "source", formula: zoneSeat },
      { id: "unique", name: "Unique", sourceId: "source", formula: distinct },
    ];
    expect(() => validateRuleDefinitions(state.project, state.seats)).not.toThrow();
    state.project.derivedValues[0]!.formula = { kind: "zoneSeat", zoneId: l("hand::s1") };
    expect(() => validateRuleDefinitions(state.project, state.seats)).not.toThrow();
    expect(expressionIsInvariant(zoneSeat)).toBe(true);
    expect(expressionIsInvariant({ kind: "zoneSeat", zoneId: item() })).toBe(false);
    expect(expressionIsInvariant(distinct)).toBe(false);
    expect(expressionIsInvariant({
      kind: "distinct", of: { kind: "components", zoneId: l("zone") }, by: l("same"),
    })).toBe(true);
  });

  it("omits derived values whose zoneSeat or distinct reads are hidden", () => {
    const state = expressionState();
    state.project.derivedValues = [
      {
        id: "seat", name: "Seat", sourceId: "source",
        formula: { kind: "zoneSeat", zoneId: l("hand::s1") },
      },
      {
        id: "unique", name: "Unique", sourceId: "source",
        formula: {
          kind: "distinct",
          of: { kind: "components", zoneId: l("hand::s1") },
          by: { kind: "componentOwner", componentId: item() },
        },
      },
    ];
    expect(viewFor(state, "s1").derivedValues?.seat).toBe("s1");
    expect(viewFor(state, "s1").derivedValues?.unique).toEqual([]);
    expect(viewFor(state, "s2").derivedValues?.seat).toBeUndefined();
    expect(viewFor(state, "s2").derivedValues?.unique).toBeUndefined();
  });

  it("matches with the named-value, component and expression caches disabled", () => {
    const fixture = (): GameState => {
      const state = expressionState();
      const card = state.components.find((component) => component.id === "card")!;
      const pawn = state.components.find((component) => component.id === "pawn")!;
      card.zoneId = "hand::s1";
      pawn.zoneId = "hand::s1";
      state.components.push({ ...pawn, id: "pawn-2", owner: "s1" });
      state.zones.find((zone) => zone.id === "zone")!.componentIds = [];
      state.zones.find((zone) => zone.id === "hand::s1")!.componentIds = [
        "card", "pawn", "pawn-2",
      ];
      return state;
    };
    const expressions: Expression[] = [
      {
        kind: "zoneSeat",
        zoneId: { kind: "componentZone", componentId: l("card") },
      },
      {
        kind: "distinct",
        of: { kind: "components", zoneId: l("hand::s1") },
        by: { kind: "componentOwner", componentId: item() },
      },
      { kind: "distinct", of: { kind: "seats" }, by: item() },
    ];
    const evaluateAll = (state: GameState): JsonValue[] => expressions.map((expression) =>
      evaluateExpression(expression, {
        state,
        reads: new CollectedReads(),
        derivedMemo: derivedMemoForState(state),
        expressionCache: new ExpressionCache(),
      }));
    setDerivedMemoEnabled(false);
    setComponentIndexEnabled(false);
    setExpressionCacheEnabled(false);
    try {
      const expected = evaluateAll(fixture());
      setDerivedMemoEnabled(true);
      setComponentIndexEnabled(true);
      setExpressionCacheEnabled(true);
      expect(evaluateAll(fixture())).toEqual(expected);
    } finally {
      setDerivedMemoEnabled(true);
      setComponentIndexEnabled(true);
      setExpressionCacheEnabled(true);
    }
  });

  it("includes derived reads in trigger orders and distinct clauses", () => {
    const state = expressionState();
    const order: Expression = {
      kind: "add",
      args: [
        { kind: "derived", derivedValueId: "priority" },
        { kind: "count", of: {
          kind: "distinct",
          of: { kind: "seats" },
          by: { kind: "derived", derivedValueId: "group" },
        } },
      ],
    };
    state.project.derivedValues = [
      { id: "priority", name: "Priority", sourceId: "source", formula: l(1) },
      { id: "group", name: "Group", sourceId: "source", formula: l("all") },
    ];
    state.project.effectTemplates = [{
      id: "ordered", name: "Ordered", textPattern: "", parameters: {}, workspace: {},
      compiled: { kind: "noop" }, sourceId: "source",
      trigger: { eventType: "attribute.set", timing: "when", optional: false, order },
    }];
    expect([...valuesRulesRead(state.project)].sort()).toEqual(["group", "priority"]);
  });
});
