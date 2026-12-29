import { describe, expect, it } from "vitest";

import type {
  CoreActionDefinition,
  CoreActionMove,
  DerivedValueDefinition,
  EffectHolder,
  Expression,
  GeneratedMoves,
} from "../src/types.js";

const literal: Expression = { kind: "literal", value: "Café 東京" };
const pair: [Expression, Expression] = [literal, literal];
const holders: EffectHolder[] = [
  { kind: "game" },
  { kind: "seat", seatId: literal },
  { kind: "component", componentId: literal },
  { kind: "item" },
];
const attributes: Expression[] = holders.map((holder): Expression => ({
  kind: "attribute", holder, attributeId: "score",
}));
const of: Expression = { kind: "components", zoneId: literal };
const unconditionalEventCount: Expression = { kind: "eventCount", eventType: "component.moved" };
const conditionalEventCount: Expression = { kind: "eventCount", eventType: "component.moved", condition: literal };
const by: Expression = { kind: "attribute", holder: { kind: "item" }, attributeId: "score" };
const expressions: Expression[] = [
  literal, ...attributes,
  { kind: "zoneCount", zoneId: literal }, of, { kind: "seats" },
  { kind: "derived", derivedValueId: "derived" },
  unconditionalEventCount, conditionalEventCount,
  { kind: "activeSeat" }, { kind: "currentPhase" }, { kind: "item" },
  { kind: "sourceComponent" }, { kind: "eventActor" },
  { kind: "eventPayload", path: ["nested", "Café 東京"] },
  { kind: "componentZone", componentId: literal },
  { kind: "componentOwner", componentId: literal },
  { kind: "componentState", componentId: literal },
  { kind: "shownValue", componentId: literal },
  { kind: "componentDefinition", componentId: literal },
  { kind: "componentTraits", componentId: literal },
  { kind: "componentCell", componentId: literal },
  { kind: "componentCellRow", componentId: literal },
  { kind: "componentCellColumn", componentId: literal },
  { kind: "componentZoneRole", componentId: literal },
  { kind: "adjacentZones", zoneId: literal },
  { kind: "perSeatZone", zoneId: literal, seatId: literal },
  { kind: "nextSeat", seatId: literal }, { kind: "previousSeat", seatId: literal },
  { kind: "filter", of, by: { kind: "eq", args: [{ kind: "item" }, literal] } },
  { kind: "eq", args: pair }, { kind: "neq", args: pair },
  { kind: "lt", args: pair }, { kind: "lte", args: pair },
  { kind: "gt", args: pair }, { kind: "gte", args: pair },
  { kind: "and", args: [literal, { kind: "not", arg: literal }] },
  { kind: "or", args: [literal, literal] }, { kind: "not", arg: literal },
  { kind: "add", args: pair }, { kind: "sub", args: pair },
  { kind: "mul", args: pair }, { kind: "div", args: pair },
  { kind: "count", of }, { kind: "sum", of },
  { kind: "most", of, by }, { kind: "ties", of, by },
];

const move: CoreActionMove = {
  type: "component.move",
  payload: {
    componentId: { kind: "item" },
    toZoneId: { kind: "perSeatZone", zoneId: literal, seatId: { kind: "nextSeat", seatId: literal } },
  },
};
const generated: GeneratedMoves = { of, move };
const derived: DerivedValueDefinition = { id: "derived", name: "Derived", formula: literal, sourceId: "source-rulebook" };
const action: CoreActionDefinition = {
  id: "action", name: "Action", condition: literal, cost: literal, effectTemplateId: null,
  sourceId: "source-rulebook", moves: [move], generatedMoves: generated, budgetExempt: false,
};
const legacyAction: CoreActionDefinition = {
  id: "legacy", name: "Legacy", condition: literal, cost: literal,
  sourceId: "source-rulebook", moves: [], budgetExempt: true,
};

function roundTrip<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("dynamic rule JSON contracts", () => {
  it("round-trips every expression, holder, and move record", () => {
    const records = [...expressions, ...holders, move, generated, derived, action, legacyAction];
    for (const record of records) expect(roundTrip(record)).toEqual(record);
    expect(roundTrip(literal)).toEqual({ kind: "literal", value: "Café 東京" });
    expect(roundTrip(generated)).toEqual(generated);
  });

  it("emits nothing for absent optional fields and preserves Unicode", () => {
    expect(JSON.stringify(legacyAction)).not.toContain('"generatedMoves"');
    expect(JSON.stringify(legacyAction)).not.toContain('"effectTemplateId"');
    expect(roundTrip(legacyAction)).not.toHaveProperty("effectTemplateId");
    expect(JSON.stringify(unconditionalEventCount)).not.toContain('"condition"');
    expect(roundTrip(literal)).toEqual({ kind: "literal", value: "Café 東京" });
  });
});
