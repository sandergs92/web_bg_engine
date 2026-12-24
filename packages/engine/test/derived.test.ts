import { describe, expect, it } from "vitest";
import { evaluateExpression } from "../src/index.js";
import type { Expression, GameState, JsonValue } from "../src/index.js";
import { expressionContext, expressionState } from "./expressionFixtures.js";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const literal = (value: JsonValue): Expression => ({ kind: "literal", value });
const evaluate = (expression: Expression, state: GameState = expressionState()) =>
  evaluateExpression(expression, expressionContext(state));
const fails = (expression: Expression, state: GameState, message: RegExp) =>
  expect(() => evaluate(expression, state)).toThrow(message);

describe("literal expression evaluation", () => {
  it("clones literal JSON and preserves Unicode exactly", () => {
    const state = expressionState();
    const context = expressionContext(state);
    const input = { text: "Café 東京 🌍", nested: [1] };
    const result = evaluateExpression({ kind: "literal", value: input }, context) as typeof input;
    expect(result).toEqual(input);
    expect(result).not.toBe(input);
    result.nested.push(2);
    expect(input).toEqual({ text: "Café 東京 🌍", nested: [1] });
    expect(evaluate(literal("Zoë 🌍"), state)).toBe("Zoë 🌍");
  });

  it("does not mutate state, context, or literal input", () => {
    const state = expressionState();
    const context = expressionContext(state);
    const expression: Expression = { kind: "literal", value: { nested: [1] } };
    const before = copy({ state, context, expression });
    const result = evaluate(expression, state) as { nested: number[] };
    result.nested.push(2);
    expect({ state, context, expression }).toEqual(before);
  });

  it("rejects unsafe numeric literals", () => {
    fails(literal(Number.MAX_SAFE_INTEGER + 1), expressionState(), /safe integer/);
    fails(literal(1.5), expressionState(), /safe integer/);
  });

  it.each([
    ["zoneCount", { kind: "zoneCount", zoneId: literal("zone") }],
    ["components", { kind: "components", zoneId: literal("zone") }],
    ["seats", { kind: "seats" }],
    ["currentPhase", { kind: "currentPhase" }],
    ["derived", { kind: "derived", derivedValueId: "x" }],
    ["eventCount", { kind: "eventCount", eventType: "move" }],
    ["item", { kind: "item" }],
    ["componentZone", { kind: "componentZone", componentId: literal("card") }],
    ["nextSeat", { kind: "nextSeat", seatId: literal("s1") }],
    ["operator", { kind: "add", args: [literal(1), literal(2)] }],
    ["query", { kind: "count", of: literal([]) }],
  ] as Array<[string, Expression]>)("explicitly rejects later %s expressions", (_name, expression) => {
    fails(expression, expressionState(), /not implemented/);
  });

  it("rejects unknown expression kinds", () => {
    fails({ kind: "mystery" } as unknown as Expression, expressionState(), /unknown/);
  });
});
