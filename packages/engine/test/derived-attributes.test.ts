import { describe, expect, it } from "vitest";
import { evaluateExpression } from "../src/index.js";
import type { EffectHolder, Expression, GameState, JsonValue } from "../src/index.js";
import { expressionContext, expressionState } from "./expressionFixtures.js";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const literal = (value: JsonValue): Expression => ({ kind: "literal", value });
const attribute = (holder: EffectHolder, attributeId: string): Expression => ({
  kind: "attribute", holder, attributeId,
});
const evaluate = (expression: Expression, state: GameState = expressionState()) =>
  evaluateExpression(expression, expressionContext(state));
const fails = (expression: Expression, state: GameState, message: RegExp) =>
  expect(() => evaluate(expression, state)).toThrow(message);

describe("attribute and zone/seat expressions", () => {
  it("reads attributes by definitionId with exact Unicode and cloned objects", () => {
    const state = expressionState();
    expect(evaluate(attribute({ kind: "game" }, "round"), state)).toBe(2);
    expect(evaluate(attribute({ kind: "game" }, "game-name"), state)).toBe("Café");
    expect(evaluate(attribute({ kind: "seat", seatId: literal("s2") }, "name"), state)).toBe("Zoë 🌍");
    const result = evaluate(attribute({ kind: "component", componentId: literal("card") }, "data"), state) as {
      text: string; nested: JsonValue[];
    };
    expect(result).toEqual({ text: "東京", nested: [1, true] });
    expect(result).not.toBe(state.components[0]?.attributes[0]?.value);
    result.text = "changed";
    result.nested.push(false);
    expect(state.components[0]?.attributes[0]?.value).toEqual({ text: "東京", nested: [1, true] });

    state.attributes.push({
      id: "seat-ref", definitionId: "seat-ref", name: "Seat", type: "string", value: "s2",
    });
    const nested = attribute({
      kind: "seat", seatId: attribute({ kind: "game" }, "seat-ref"),
    }, "name");
    expect(evaluate(nested, state)).toBe("Zoë 🌍");
  });

  it("rejects unknown and ambiguous holder and attribute IDs", () => {
    fails(attribute({ kind: "seat", seatId: literal("missing") }, "name"), expressionState(), /Unknown seat/);
    const duplicateSeat = expressionState();
    duplicateSeat.seats.push({ ...duplicateSeat.seats[0]!, id: "s2" });
    fails(attribute({ kind: "seat", seatId: literal("s2") }, "name"), duplicateSeat, /Ambiguous seat/);
    fails(attribute({ kind: "component", componentId: literal("missing") }, "data"), expressionState(), /Unknown component/);
    const duplicateComponent = expressionState();
    duplicateComponent.components.push({ ...duplicateComponent.components[0]!, id: "card" });
    fails(attribute({ kind: "component", componentId: literal("card") }, "data"), duplicateComponent, /Ambiguous component/);
    const duplicateAttribute = expressionState();
    duplicateAttribute.attributes.push({ ...duplicateAttribute.attributes[0]!, id: "other" });
    fails(attribute({ kind: "game" }, "round"), duplicateAttribute, /Ambiguous attribute definition/);
    fails(attribute({ kind: "game" }, "missing"), expressionState(), /Unknown attribute definition/);
  });

  it("rejects invalid holder ID result types and the item holder", () => {
    for (const value of [null, 1, "", ["s1"]]) {
      fails(attribute({ kind: "seat", seatId: literal(value) }, "name"), expressionState(), /non-empty string ID/);
      fails(attribute({ kind: "component", componentId: literal(value) }, "data"), expressionState(), /non-empty string ID/);
    }
    fails(attribute({ kind: "item" }, "data"), expressionState(), /not implemented/);
  });

  it("rejects unsafe numeric attribute results", () => {
    const state = expressionState();
    state.attributes[0]!.value = Number.MAX_SAFE_INTEGER + 1;
    fails(attribute({ kind: "game" }, "round"), state, /safe integer/);
    state.attributes[0]!.value = 1.5;
    fails(attribute({ kind: "game" }, "round"), state, /safe integer/);
  });

  it("reads concrete zones and authoritative seat order with cloned arrays", () => {
    const state = expressionState();
    expect(evaluate({ kind: "zoneCount", zoneId: literal("zone") }, state)).toBe(2);
    const components = evaluate({ kind: "components", zoneId: literal("zone") }, state) as string[];
    expect(components).toEqual(["card", "pawn"]);
    components.push("not-in-state");
    expect(state.zones[0]?.componentIds).toEqual(["card", "pawn"]);
    const seats = evaluate({ kind: "seats" }, state) as string[];
    expect(seats).toEqual(["s2", "s1"]);
    seats.reverse();
    expect(state.seats.map((seat) => seat.id)).toEqual(["s2", "s1"]);
  });

  it("rejects unknown, ambiguous, and invalid zone references", () => {
    fails({ kind: "zoneCount", zoneId: literal("missing") }, expressionState(), /Unknown concrete zone/);
    fails({ kind: "components", zoneId: literal("missing") }, expressionState(), /Unknown concrete zone/);
    const duplicate = expressionState();
    duplicate.zones.push({ ...duplicate.zones[0]!, id: "zone" });
    fails({ kind: "zoneCount", zoneId: literal("zone") }, duplicate, /Ambiguous concrete zone/);
    fails({ kind: "components", zoneId: literal("zone") }, duplicate, /Ambiguous concrete zone/);
    for (const value of [null, 1, "", ["zone"]]) {
      fails({ kind: "zoneCount", zoneId: literal(value) }, expressionState(), /non-empty string ID/);
      fails({ kind: "components", zoneId: literal(value) }, expressionState(), /non-empty string ID/);
    }
  });

  it("reads null and valid current phases and rejects invalid pointers", () => {
    const state = expressionState();
    expect(evaluate({ kind: "currentPhase" }, state)).toBe("phase");
    state.phasePointer = null;
    expect(evaluate({ kind: "currentPhase" }, state)).toBeNull();
    const unknown = expressionState();
    unknown.phasePointer = "missing";
    fails({ kind: "currentPhase" }, unknown, /Unknown current phase/);
    const duplicate = expressionState();
    duplicate.project.phases.push({ ...duplicate.project.phases[0]!, id: "phase" });
    fails({ kind: "currentPhase" }, duplicate, /Ambiguous current phase/);
  });

  it("does not mutate the exact supplied context or state", () => {
    const state = expressionState();
    const context = expressionContext(state);
    const before = copy({ state, context });
    const result = evaluateExpression({
      kind: "attribute",
      holder: { kind: "component", componentId: literal("card") },
      attributeId: "data",
    }, context) as { text: string; nested: JsonValue[] };
    result.text = "changed";
    result.nested.push(false);
    expect(context).toEqual(before.context);
    expect(state).toEqual(before.state);
  });
});
