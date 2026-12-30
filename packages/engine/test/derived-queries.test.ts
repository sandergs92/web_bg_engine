import { describe, expect, it } from "vitest";
import { evaluateExpression, validateRuleDefinitions } from "../src/index.js";
import { evaluateItems } from "../src/derived.js";
import { ExpressionCache } from "../src/expression-cache.js";
import type { Expression, ExpressionContext, GameEvent, JsonValue } from "../src/index.js";
import { expressionContext, expressionState } from "./expressionFixtures.js";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const item = (depth?: number): Expression => ({ kind: "item", ...(depth === undefined ? {} : { depth }) });
const attr = (attributeId: string): Expression => ({ kind: "attribute", holder: { kind: "item" }, attributeId });
const payload = (path: string[]): Expression => ({ kind: "eventPayload", path });
const evaluate = (expression: Expression, context = expressionContext()) => evaluateExpression(expression, context);
const all = (cases: Array<[Expression, JsonValue]>, context = expressionContext()) => {
  for (const [expression, expected] of cases) {
    expect(evaluate(expression, context)).toEqual(expected);
  }
};
const event = (actor: string | null, type = "move", value: GameEvent["payload"] = {}): GameEvent => ({
  sequence: 1, actor, type, payload: value, visibility: "public", viewers: [],
  cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
});

describe("items and item-aware queries", () => {
  it("resolves enclosing items, holders, and source item kinds", () => {
    const state = expressionState();
    const context: ExpressionContext = { ...expressionContext(state), item: { kind: "seat", id: "s1" } };
    const controlled: Expression = { kind: "filter", of: { kind: "components", zoneId: l("zone") },
      by: { kind: "eq", args: [{ kind: "componentOwner", componentId: item() }, item(1)] } };
    const controllers: Expression = { kind: "most", of: { kind: "seats" }, by: { kind: "count", of: controlled } };
    expect(evaluate(controllers, context)).toEqual(["s1"]);
    expect(evaluate(item(), { ...context, item: { kind: "component", id: "card" } })).toBe("card");
    expect(evaluate(attr("data"), { ...context, item: { kind: "component", id: "card" } })).toEqual({
      text: "東京", nested: [1, true],
    });
    expect(evaluate(attr("name"), { ...context, item: { kind: "seat", id: "s2" } })).toBe("Zoë 🌍");
    expect(evaluateItems({ kind: "components", zoneId: l("zone") }, context).map((entry) => entry.kind))
      .toEqual(["component", "component"]);
    expect(evaluateItems({ kind: "seats" }, context).map((entry) => entry.kind)).toEqual(["seat", "seat"]);
    expect(() => evaluate(attr("data"), { ...context, item: { kind: "value", value: 1 } }))
      .toThrow(/component or seat/);
    expect(() => evaluate(item(), expressionContext(state))).toThrow(/item/);
  });

  it("evaluates value items and every query, including ties and empty input", () => {
    const values = l([1, 2, 2, 1]);
    const empty = l([]);
    all([
      [{ kind: "count", of: values }, 4], [{ kind: "sum", of: values }, 6], [{ kind: "sum", of: values, by: item() }, 6],
      [{ kind: "filter", of: values, by: { kind: "gt", args: [item(), l(1)] } }, [2, 2]],
      [{ kind: "most", of: values, by: item() }, [2, 2]], [{ kind: "ties", of: values, by: item() }, true], [{ kind: "most", of: values, by: l(1) }, [1, 2, 2, 1]],
      [{ kind: "count", of: empty }, 0], [{ kind: "sum", of: empty }, 0], [{ kind: "filter", of: empty, by: item() }, []],
      [{ kind: "most", of: empty, by: item() }, []], [{ kind: "ties", of: empty, by: item() }, false], [{ kind: "filter", of: l([{ n: 1 }, { n: 2 }]), by: { kind: "eq", args: [item(), l({ n: 2 })] } }, [{ n: 2 }]],
    ]);
    expect(() => evaluate({ kind: "sum", of: l([Number.MAX_SAFE_INTEGER, 1]) })).toThrow(/safe integer/);
  });
});

describe("array access and dynamic context", () => {
  it("supports at indexes and safe payload/answer/parameter paths", () => {
    const array = l([{ n: 1 }, 2, 3]);
    all([
      [{ kind: "at", of: array, index: l(-1) }, 3], [{ kind: "at", of: array, index: l(-3) }, { n: 1 }], [{ kind: "at", of: array, index: l(-4) }, null], [{ kind: "at", of: array, index: l(3) }, null],
    ]);
    const context: ExpressionContext = {
      ...expressionContext(), sourceComponentId: "card",
      event: event("s1", "move", { nested: { value: { x: 1 } }, list: ["a", "b"] }),
      answer: { choice: { id: "s2" } }, parameters: { amount: { n: 2 } },
    };
    all([
      [{ kind: "sourceComponent" }, "card"], [{ kind: "eventActor" }, "s1"], [payload(["nested", "value"]), { x: 1 }], [payload(["list", "1"]), "b"],
      [payload(["list", "01"]), null], [payload(["__proto__"]), null], [payload(["missing"]), null], [{ kind: "answer", path: ["choice"] }, { id: "s2" }],
      [{ kind: "answer", path: ["__proto__"] }, null], [{ kind: "parameter", name: "amount" }, { n: 2 }], [{ kind: "parameter", name: "missing" }, null], [{ kind: "parameter", name: "__proto__" }, null],
    ], context);
    expect(evaluate(payload([]), context)).toEqual(context.event?.payload);
    expect(evaluate({ kind: "answer", path: [] }, context)).toEqual(context.answer);
  });

  it("counts turn events with eventActor/eventPayload conditions", () => {
    const state = expressionState();
    state.turnEvents = [
      event("s1", "move", { kind: "yes" }), event("s2", "move", { kind: "yes" }), event("s1", "other", { kind: "yes" }), event("s1", "move", { kind: "no" }),
    ];
    const context = expressionContext(state);
    expect(evaluate({ kind: "eventCount", eventType: "move" }, context)).toBe(3);
    const condition: Expression = { kind: "and", args: [
      { kind: "eq", args: [{ kind: "eventActor" }, l("s1")] }, { kind: "eq", args: [payload(["kind"]), l("yes")] },
    ] };
    expect(evaluate({ kind: "eventCount", eventType: "move", condition }, context)).toBe(1);
    expect(evaluate(
      { kind: "eventCount", eventType: "move", condition },
      { ...context, expressionCache: new ExpressionCache() },
    )).toBe(1);
    delete state.turnEvents;
    expect(evaluate({ kind: "eventCount", eventType: "move" }, context)).toBe(0);
  });
});

describe("query errors, purity, and validation", () => {
  it("rejects invalid types/depths and does not expose mutable values", () => {
    const state = expressionState();
    state.turnEvents = [event("s1")];
    const context = expressionContext(state);
    const before = copy({ state, context });
    const invalid: Expression[] = [
      { kind: "count", of: l(1) }, { kind: "filter", of: l([1]), by: l(1) }, { kind: "most", of: l([1]), by: l("bad") },
      { kind: "sum", of: l([1]), by: l(1.5) }, { kind: "at", of: l([]), index: l(1.5) }, { kind: "eventCount", eventType: "move", condition: l(1) },
    ];
    for (const expression of invalid) {
      expect(() => evaluate(expression, context)).toThrow();
    }
    const valueContext: ExpressionContext = {
      ...context, item: { kind: "value", value: { nested: [1] } },
    };
    const result = evaluate(item(), valueContext) as { nested: number[] };
    expect(result).toEqual({ nested: [1] });
    expect(valueContext.item).toEqual({ kind: "value", value: { nested: [1] } });
    expect({ state, context }).toEqual(before);
    expect(() => evaluate(item(-1), valueContext)).toThrow(/depth/);
  });

  it("validates new expressions and rejects depth 1 in one by clause", () => {
    const state = expressionState();
    state.project.derivedValues = [{
      id: "d", name: "D", sourceId: "source",
      formula: { kind: "filter", of: l([1]), by: item(1) },
    }];
    expect(() => validateRuleDefinitions(state.project, state.seats)).toThrow(/depth/);
    const valid: Expression[] = [
      { kind: "at", of: l([1]), index: l(0) }, { kind: "answer", path: [] }, { kind: "parameter", name: "x" }, { kind: "sum", of: l([1]), by: item() },
    ];
    for (const formula of valid) {
      state.project.derivedValues[0]!.formula = formula;
      expect(() => validateRuleDefinitions(state.project, state.seats)).not.toThrow();
    }
  });
});
