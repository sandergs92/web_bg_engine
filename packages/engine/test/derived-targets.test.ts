import { describe, expect, it } from "vitest";
import { evaluateExpression } from "../src/index.js";
import type { Expression, GameState, JsonValue } from "../src/index.js";
import { expressionContext, expressionState } from "./expressionFixtures.js";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const literal = (value: JsonValue): Expression => ({ kind: "literal", value });
const componentTarget = (
  kind: "componentZone" | "componentOwner",
  componentId: Expression,
): Expression => ({ kind, componentId });
const seatTarget = (
  kind: "nextSeat" | "previousSeat",
  seatId: Expression,
): Expression => ({ kind, seatId });
const perSeat = (zoneId: Expression, seatId: Expression): Expression => ({
  kind: "perSeatZone", zoneId, seatId,
});
const evaluate = (expression: Expression, state: GameState = expressionState()) =>
  evaluateExpression(expression, expressionContext(state));
const fails = (expression: Expression, state: GameState, message: RegExp) =>
  expect(() => evaluate(expression, state)).toThrow(message);

describe("component and seat targets", () => {
  it("reads component zones and owners, including null owners", () => {
    const state = expressionState();
    expect(evaluate(componentTarget("componentZone", literal("card")), state)).toBe("zone");
    expect(evaluate(componentTarget("componentOwner", literal("card")), state)).toBe("s1");
    expect(evaluate(componentTarget("componentOwner", literal("pawn")), state)).toBeNull();
  });

  it("rejects invalid component references, zones, and owner seats", () => {
    for (const kind of ["componentZone", "componentOwner"] as const) {
      fails(componentTarget(kind, literal("missing")), expressionState(), /Unknown component/);
      const duplicate = expressionState();
      duplicate.components.push({ ...duplicate.components[0]!, id: "card" });
      fails(componentTarget(kind, literal("card")), duplicate, /Ambiguous component/);
    }
    const missingZone = expressionState();
    missingZone.components[0]!.zoneId = "missing";
    fails(componentTarget("componentZone", literal("card")), missingZone, /Unknown concrete zone/);
    const duplicateZone = expressionState();
    duplicateZone.zones.push({ ...duplicateZone.zones[0]!, id: "zone" });
    fails(componentTarget("componentZone", literal("card")), duplicateZone, /Ambiguous concrete zone/);
    const unknownOwner = expressionState();
    unknownOwner.components[0]!.owner = "missing";
    fails(componentTarget("componentOwner", literal("card")), unknownOwner, /Unknown owner seat/);
    const ambiguousOwner = expressionState();
    ambiguousOwner.seats.push({ ...ambiguousOwner.seats[0]!, id: "s1" });
    fails(componentTarget("componentOwner", literal("card")), ambiguousOwner, /Ambiguous owner seat/);
  });

  it("resolves per-seat templates to matching concrete copies", () => {
    const state = expressionState();
    expect(evaluate(perSeat(literal("hand"), literal("s2")), state)).toBe("hand::s2");
    expect(evaluate(perSeat(literal("hand"), literal("s1")), state)).toBe("hand::s1");
  });

  it("rejects invalid per-seat layouts, templates, definitions, and seats", () => {
    fails(perSeat(literal("missing"), literal("s2")), expressionState(), /Unknown layout zone template/);
    const ambiguousTemplate = expressionState();
    const layout = ambiguousTemplate.project.layouts[0]!;
    layout.zones.push({ ...layout.zones[1]!, id: "hand" });
    fails(perSeat(literal("hand"), literal("s2")), ambiguousTemplate, /Ambiguous layout zone template/);
    fails(perSeat(literal("zone"), literal("s2")), expressionState(), /not a per-seat template/);
    fails(perSeat(literal("hand"), literal("missing")), expressionState(), /Unknown seat/);
    const ambiguousSeat = expressionState();
    ambiguousSeat.seats.push({ ...ambiguousSeat.seats[0]!, id: "s2" });
    fails(perSeat(literal("hand"), literal("s2")), ambiguousSeat, /Ambiguous seat/);
    const unknownLayout = { ...expressionState(), layoutId: "missing" };
    fails(perSeat(literal("hand"), literal("s2")), unknownLayout, /Unknown selected layout/);
    const ambiguousLayout = expressionState();
    ambiguousLayout.project.layouts.push({ ...ambiguousLayout.project.layouts[0]! });
    fails(perSeat(literal("hand"), literal("s2")), ambiguousLayout, /Ambiguous selected layout/);
    const unknownDefinition = expressionState();
    unknownDefinition.project.layouts[0]!.zones[1]!.definitionId = "missing";
    fails(perSeat(literal("hand"), literal("s2")), unknownDefinition, /Unknown zone definition/);
    const ambiguousDefinition = expressionState();
    ambiguousDefinition.project.zoneDefinitions.push({
      ...ambiguousDefinition.project.zoneDefinitions[1]!,
    });
    fails(perSeat(literal("hand"), literal("s2")), ambiguousDefinition, /Ambiguous zone definition/);
  });

  it("rejects missing, ambiguous, and mismatched per-seat copies", () => {
    const missing = expressionState();
    missing.zones = missing.zones.filter((zone) => zone.id !== "hand::s2");
    fails(perSeat(literal("hand"), literal("s2")), missing, /Unknown concrete per-seat zone/);
    const ambiguous = expressionState();
    const copyToDuplicate = ambiguous.zones.find((zone) => zone.id === "hand::s2")!;
    ambiguous.zones.push({ ...copyToDuplicate });
    fails(perSeat(literal("hand"), literal("s2")), ambiguous, /Ambiguous concrete per-seat zone/);
    const wrongDefinition = expressionState();
    wrongDefinition.zones.find((zone) => zone.id === "hand::s2")!.definitionId = "zone-def";
    fails(perSeat(literal("hand"), literal("s2")), wrongDefinition, /does not match/);
    const wrongSeat = expressionState();
    wrongSeat.zones.find((zone) => zone.id === "hand::s2")!.seatId = "s1";
    fails(perSeat(literal("hand"), literal("s2")), wrongSeat, /does not match/);
  });

  it("wraps next and previous seats in authoritative order", () => {
    const state = expressionState();
    state.seats.push({ id: "s3", kind: "human", displayName: "Third", attributes: [] });
    expect(evaluate(seatTarget("nextSeat", literal("s2")), state)).toBe("s1");
    expect(evaluate(seatTarget("nextSeat", literal("s1")), state)).toBe("s3");
    expect(evaluate(seatTarget("nextSeat", literal("s3")), state)).toBe("s2");
    expect(evaluate(seatTarget("previousSeat", literal("s2")), state)).toBe("s3");
    expect(evaluate(seatTarget("previousSeat", literal("s3")), state)).toBe("s1");
    expect(evaluate(seatTarget("previousSeat", literal("s1")), state)).toBe("s2");
  });

  it("rejects duplicate neighboring target seats in both directions", () => {
    const state = expressionState();
    state.seats.push({ ...state.seats[1]! });
    fails(seatTarget("nextSeat", literal("s2")), state, /Ambiguous seat/);
    fails(seatTarget("previousSeat", literal("s2")), state, /Ambiguous seat/);
  });

  it("rejects unknown, ambiguous, empty, and invalid seat targets", () => {
    for (const kind of ["nextSeat", "previousSeat"] as const) {
      fails(seatTarget(kind, literal("missing")), expressionState(), /Unknown seat/);
      const duplicate = expressionState();
      duplicate.seats.push({ ...duplicate.seats[0]!, id: "s2" });
      fails(seatTarget(kind, literal("s2")), duplicate, /Ambiguous seat/);
      const empty = expressionState();
      empty.seats = [];
      fails(seatTarget(kind, literal("s2")), empty, /empty seat order/);
    }
    for (const value of [null, 1, "", ["s2"]]) {
      fails(seatTarget("nextSeat", literal(value)), expressionState(), /non-empty string ID/);
      fails(seatTarget("previousSeat", literal(value)), expressionState(), /non-empty string ID/);
    }
  });

  it("rejects invalid component, zone-template, and per-seat ID result types", () => {
    for (const value of [null, 1, "", ["card"]]) {
      fails(componentTarget("componentZone", literal(value)), expressionState(), /non-empty string ID/);
      fails(componentTarget("componentOwner", literal(value)), expressionState(), /non-empty string ID/);
    }
    for (const value of [null, 1, "", ["hand"]]) {
      fails(perSeat(literal(value), literal("s2")), expressionState(), /non-empty string ID/);
      fails(perSeat(literal("hand"), literal(value)), expressionState(), /non-empty string ID/);
    }
  });

  it("does not mutate target inputs, state, or the supplied context", () => {
    const state = expressionState();
    const context = expressionContext(state);
    const expressions: Expression[] = [
      componentTarget("componentZone", literal("card")),
      componentTarget("componentOwner", literal("pawn")),
      perSeat(literal("hand"), literal("s2")),
      seatTarget("nextSeat", literal("s2")),
      seatTarget("previousSeat", literal("s2")),
    ];
    const before = copy({ state, context, expressions });
    for (const expression of expressions) evaluateExpression(expression, context);
    expect({ state, context, expressions }).toEqual(before);
  });
});
