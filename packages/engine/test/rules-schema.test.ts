import { describe, expect, it } from "vitest";
import { initializeGame, validateRuleDefinitions } from "../src/index.js";
import type { EffectNode, Expression, JsonValue, ModifierTemplate, Project, Seat } from "../src/types.js";
const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const zone = l("zone-def"), component = l("card-def"), seat = l("s1"), dynamic: Expression = { kind: "sourceComponent" };
const pair: [Expression, Expression] = [l(1), l(1)];
const of: Expression = { kind: "components", zoneId: zone };
const binary = (kind: string): Expression => ({ kind, args: pair } as Expression);
const expressions: Expression[] = [
  l(null), { kind: "attribute", holder: { kind: "game" }, attributeId: "attr" },
  { kind: "attribute", holder: { kind: "seat", seatId: seat }, attributeId: "seat-attr" },
  { kind: "attribute", holder: { kind: "component", componentId: component }, attributeId: "attr" },
  { kind: "zoneCount", zoneId: zone }, of, { kind: "seats" }, { kind: "derived", derivedValueId: "derived" },
  { kind: "eventCount", eventType: "move" },
  { kind: "eventCount", eventType: "move", condition: l(true) },
  { kind: "activeSeat" }, { kind: "currentPhase" }, dynamic,
  { kind: "eventActor" }, { kind: "eventPayload", path: ["nested", "value"] },
  { kind: "componentZone", componentId: component }, { kind: "componentOwner", componentId: component },
  { kind: "componentState", componentId: component },
  { kind: "componentDefinition", componentId: component },
  { kind: "componentTraits", componentId: component },
  { kind: "componentCell", componentId: component },
  { kind: "componentCellRow", componentId: component },
  { kind: "componentCellColumn", componentId: component },
  { kind: "componentZoneRole", componentId: component },
  { kind: "adjacentZones", zoneId: zone },
  { kind: "perSeatZone", zoneId: zone, seatId: seat }, { kind: "nextSeat", seatId: seat }, { kind: "previousSeat", seatId: seat },
  { kind: "filter", of, by: { kind: "eq", args: [{ kind: "item" }, l(1)] } },
  ...["eq", "neq", "lt", "lte", "gt", "gte", "add", "sub", "mul", "div"].map(binary),
  { kind: "and", args: [l(true), { kind: "not", arg: l(false) }] }, { kind: "or", args: [l(true), l(false)] },
  { kind: "count", of }, { kind: "sum", of },
  { kind: "most", of, by: { kind: "attribute", holder: { kind: "item" }, attributeId: "attr" } },
  { kind: "ties", of, by: { kind: "item" } },
];
const move = { type: "move", payload: { componentId: component, toZoneId: zone } };
const generated = { of, move: { type: "move", payload: { componentId: { kind: "item" as const }, toZoneId: zone } } };
const modifiers: ModifierTemplate[] = [
  { id: "m0", sourceId: dynamic, ruleId: "action", ruleSourceId: "source", scope: { kind: "all" }, duration: { kind: "source" }, value: l(1), sourceZoneId: zone },
  { id: "m1", sourceId: dynamic, ruleId: "action", ruleSourceId: "source", scope: { kind: "seat", seatId: dynamic }, duration: { kind: "event", eventType: "move" }, value: l(1) },
  { id: "m2", sourceId: dynamic, ruleId: "action", ruleSourceId: "source", scope: { kind: "component", componentId: dynamic }, duration: { kind: "sequence", endSequence: 0 }, value: l(1) },
  { id: "m3", sourceId: dynamic, ruleId: "action", ruleSourceId: "source", scope: { kind: "zone", zoneId: dynamic }, duration: { kind: "events", count: 1 }, value: l(1) },
];
const compiled: EffectNode = { kind: "sequence", nodes: [
  { kind: "noop" },
  { kind: "sequence", nodes: [{ kind: "if", condition: l(true), then: { kind: "noop" }, else: { kind: "noop" } }] },
  { kind: "moveComponent", componentId: component, toZoneId: zone, position: 0, cell: null },
  { kind: "setAttribute", holder: { kind: "game" }, attributeId: "attr", value: l(2) },
  { kind: "transferAttribute", fromHolder: { kind: "component", componentId: component }, fromAttributeId: "attr", toHolder: { kind: "seat", seatId: seat }, toAttributeId: "seat-attr", amount: l(1) },
  { kind: "shuffle", zoneId: zone },
  { kind: "prompt", seatId: seat, prompt: "Choose", required: false, options: [move], generatedOptions: generated },
  ...modifiers.map((modifier): EffectNode => ({ kind: "startModifier", modifier })),
  { kind: "endModifier", modifierId: l("m0") }, { kind: "endGame", reason: "done" },
] };
const replacementCompiled: EffectNode = { kind: "sequence", nodes: [{ kind: "if", condition: l(true), then: { kind: "noop" }, else: { kind: "replaceEvent", effect: null } }, { kind: "replaceEvent", effect: { kind: "noop" } }] };
const seats: Seat[] = [{ id: "s1", kind: "human", displayName: "One", attributes: [{ id: "seat-attr", definitionId: "seat-attr", name: "Seat", type: "number", value: 1 }] }];
const project: Project = {
  id: "project", name: "Project", description: "", table: { width: 1, height: 1, snapGrid: null },
  rulebook: { markdown: "", version: "1", sources: [{ id: "source", title: "Rules", version: "1", kind: "rulebook" }] },
  componentDefinitions: [{ id: "card-def", type: "token", size: { width: 1, height: 1 }, quantity: 1, states: [], attributes: [{ id: "attr", name: "Attr", type: "number", defaultValue: 1 }], icons: [], traits: [], keywords: [], clauses: [] }],
  zoneDefinitions: [{ id: "zone-def", name: "Zone", type: "pool", shape: { kind: "rectangle", x: 0, y: 0, width: 1, height: 1 }, host: { kind: "table" }, perSeat: false, roleGranted: null, visibility: "public", owner: null, adjacency: [] }],
  layouts: [{ id: "layout", name: "Layout", zones: [{ id: "zone", definitionId: "zone-def", seatId: null, componentIds: ["card"] }], components: [{ id: "card", definitionId: "card-def", zoneId: "zone", position: 0, cell: null, state: null, owner: "s1", attributes: [{ id: "layout-attr", definitionId: "attr", name: "Attr", type: "number", value: 2 }], childZoneIds: [] }], setupScript: [] }],
  attributes: [{ id: "attr", name: "Attr", type: "number", defaultValue: 1 }],
  derivedValues: [{ id: "derived", name: "Derived", formula: l(null), sourceId: "source" }, ...expressions.map((formula, index) => ({ id: `d${index}`, name: `D${index}`, formula, sourceId: "source" }))],
  coreActions: [{ id: "action", name: "Action", condition: l(true), cost: l(0), effectTemplateId: "template", sourceId: "source", moves: [move], generatedMoves: generated, budgetExempt: false }],
  standingRules: [{ id: "standing", name: "Standing", condition: l(true), effectTemplateId: "template", sourceId: "source" }],
  phases: [
    { id: "phase", name: "Phase", parentId: null, active: null, legalMoveIds: ["action"], endCondition: null, sourceId: "source", kind: "phase", nextPhaseId: "end" },
    { id: "end", name: "End", parentId: "phase", active: null, legalMoveIds: [], endCondition: null, sourceId: "source", kind: "end", nextPhaseId: null },
  ],
  effectTemplates: [{ id: "template", name: "Template", textPattern: "", parameters: {}, workspace: {}, compiled, sourceId: "source", trigger: { eventType: "move", timing: "when", optional: false, order: 0, condition: l(true) } }, { id: "replacement-template", name: "Replacement", textPattern: "", parameters: {}, workspace: {}, compiled: replacementCompiled, sourceId: "source", trigger: { eventType: "move", timing: "when", optional: false, order: 1 } }],
  vocabulary: [], scoring: { sourceId: "source", score: l(1), endReason: "done" },
};
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const edit = (fn: (p: Project) => void): Project => { const p = copy(project); fn(p); return p; };
const nodes = (p: Project) => { const n = p.effectTemplates[0]!.compiled; if (n.kind !== "sequence") throw new Error("fixture"); return n.nodes; };
const start = (p: Project, index = 0): ModifierTemplate => (nodes(p)[7 + index] as { modifier: ModifierTemplate }).modifier;
const rejects = (p: Project) => expect(() => validateRuleDefinitions(p, seats)).toThrow();
describe("rule definition reference validation", () => {
  it("accepts every expression/effect variant and initializeGame without mutation", () => {
    const p = copy(project), s = copy(seats), before = copy({ p, s });
    expect(() => validateRuleDefinitions(p, s)).not.toThrow();
    expect(() => initializeGame(p, "layout", s, 1)).not.toThrow();
    expect({ p, s }).toEqual(before);
  });
  it("accepts absent and null core-action effect templates", () => {
    const absent = edit((p) => { Reflect.deleteProperty(p.coreActions[0]!, "effectTemplateId"); });
    const nullEffect = edit((p) => { p.coreActions[0]!.effectTemplateId = null; });
    expect(() => validateRuleDefinitions(absent, seats)).not.toThrow();
    expect(() => validateRuleDefinitions(nullEffect, seats)).not.toThrow();
  });
  it.each(["phase", "any"])("accepts %s triggers without replacement", (eventType) => {
    const p = edit((p) => { p.effectTemplates[0]!.trigger!.eventType = eventType; });
    expect(() => validateRuleDefinitions(p, seats)).not.toThrow();
  });
  it("accepts replacement for a custom core-action move when trigger", () => {
    const p = edit((p) => {
      p.coreActions[0]!.moves[0]!.type = "core-action.custom";
      p.effectTemplates[1]!.trigger!.eventType = "core-action.custom";
    });
    expect(() => validateRuleDefinitions(p, seats)).not.toThrow();
  });
  it("accepts dynamic component and zone IDs in read expressions", () => {
    const dynamicReads: Expression[] = [
      { kind: "componentState", componentId: dynamic },
      { kind: "componentDefinition", componentId: dynamic },
      { kind: "componentTraits", componentId: dynamic },
      { kind: "componentCell", componentId: dynamic },
      { kind: "componentCellRow", componentId: dynamic },
      { kind: "componentCellColumn", componentId: dynamic },
      { kind: "componentZoneRole", componentId: dynamic },
      { kind: "adjacentZones", zoneId: dynamic },
    ];
    for (const formula of dynamicReads) {
      const p = edit((p) => { p.derivedValues[0]!.formula = formula; });
      expect(() => validateRuleDefinitions(p, seats)).not.toThrow();
    }
  });
  it.each([
    ["duplicate source", (p: Project) => p.rulebook.sources.push(copy(p.rulebook.sources[0]!))],
    ["duplicate derived", (p: Project) => p.derivedValues.push(copy(p.derivedValues[0]!))],
    ["duplicate action", (p: Project) => p.coreActions.push(copy(p.coreActions[0]!))],
    ["duplicate standing", (p: Project) => p.standingRules.push(copy(p.standingRules[0]!))],
    ["duplicate phase", (p: Project) => p.phases.push(copy(p.phases[0]!))],
    ["duplicate template", (p: Project) => p.effectTemplates.push(copy(p.effectTemplates[0]!))],
    ["duplicate modifier", (p: Project) => nodes(p).push({ kind: "startModifier", modifier: copy(modifiers[0]!) })],
    ["missing source", (p: Project) => { p.derivedValues[0]!.sourceId = "missing"; }],
    ["missing source field", (p: Project) => { Reflect.deleteProperty(p.derivedValues[0]!, "sourceId"); }],
    ["unknown zone", (p: Project) => { p.derivedValues[0]!.formula = { kind: "zoneCount", zoneId: l("missing") }; }],
    ["unknown component", (p: Project) => { p.derivedValues[0]!.formula = { kind: "componentZone", componentId: l("missing") }; }],
    ["unknown componentState", (p: Project) => { p.derivedValues[0]!.formula = { kind: "componentState", componentId: l("missing") }; }],
    ["unknown componentDefinition", (p: Project) => { p.derivedValues[0]!.formula = { kind: "componentDefinition", componentId: l("missing") }; }],
    ["unknown componentTraits", (p: Project) => { p.derivedValues[0]!.formula = { kind: "componentTraits", componentId: l("missing") }; }],
    ["unknown componentCell", (p: Project) => { p.derivedValues[0]!.formula = { kind: "componentCell", componentId: l("missing") }; }],
    ["unknown componentCellRow", (p: Project) => { p.derivedValues[0]!.formula = { kind: "componentCellRow", componentId: l("missing") }; }],
    ["unknown componentCellColumn", (p: Project) => { p.derivedValues[0]!.formula = { kind: "componentCellColumn", componentId: l("missing") }; }],
    ["unknown componentZoneRole", (p: Project) => { p.derivedValues[0]!.formula = { kind: "componentZoneRole", componentId: l("missing") }; }],
    ["unknown adjacent zone", (p: Project) => { p.derivedValues[0]!.formula = { kind: "adjacentZones", zoneId: l("missing") }; }],
    ["empty eventCount eventType", (p: Project) => { p.derivedValues[0]!.formula = { kind: "eventCount", eventType: "" }; }],
    ["unknown eventCount condition reference", (p: Project) => { p.derivedValues[0]!.formula = { kind: "eventCount", eventType: "move", condition: { kind: "componentState", componentId: l("missing") } }; }],
    ["null eventCount condition", (p: Project) => Object.assign(p.derivedValues[0]!.formula, { kind: "eventCount", eventType: "move", condition: null })],
    ["non-expression eventCount condition", (p: Project) => Object.assign(p.derivedValues[0]!.formula, { kind: "eventCount", eventType: "move", condition: "move" })],
    ["unknown seat", (p: Project) => { p.derivedValues[0]!.formula = { kind: "nextSeat", seatId: l("missing") }; }],
    ["unknown derived", (p: Project) => { p.derivedValues[0]!.formula = { kind: "derived", derivedValueId: "missing" }; }],
    ["unknown attribute", (p: Project) => { p.derivedValues[0]!.formula = { kind: "attribute", holder: { kind: "game" }, attributeId: "missing" }; }],
    ["unknown template", (p: Project) => { p.coreActions[0]!.effectTemplateId = "missing"; }],
    ["core-action resolver replacement reference", (p: Project) => { p.coreActions[0]!.effectTemplateId = "replacement-template"; }],
    ["unknown action", (p: Project) => { p.phases[0]!.legalMoveIds = ["missing"]; }],
    ["unknown modifier rule", (p: Project) => { start(p).ruleId = "missing"; }],
    ["unknown modifier rule source", (p: Project) => { start(p).ruleSourceId = "missing"; }],
    ["unknown end modifier", (p: Project) => Object.assign(nodes(p)[11]!, { modifierId: l("missing") })],
    ["unknown expression", (p: Project) => Object.assign(p.derivedValues[0]!.formula, { kind: "bogus" })],
    ["malformed args", (p: Project) => Object.assign(p.derivedValues[0]!.formula, { kind: "eq", args: [l(1)] })],
    ["malformed path", (p: Project) => Object.assign(p.derivedValues[0]!.formula, { kind: "eventPayload", path: ["x", 1] })],
    ["item outside by", (p: Project) => { p.derivedValues[0]!.formula = { kind: "item" }; }],
    ["item holder outside by", (p: Project) => { p.derivedValues[0]!.formula = { kind: "attribute", holder: { kind: "item" }, attributeId: "attr" }; }],
    ["scalar generated source", (p: Project) => { p.coreActions[0]!.generatedMoves!.of = l("scalar"); }],
    ["after replacement", (p: Project) => { p.effectTemplates[1]!.trigger!.timing = "after"; }],
    ["no-trigger replacement", (p: Project) => { Reflect.deleteProperty(p.effectTemplates[1]!, "trigger"); }],
    ["phase-trigger replacement", (p: Project) => { p.effectTemplates[1]!.trigger!.eventType = "phase"; }],
    ["any-trigger replacement", (p: Project) => { p.effectTemplates[1]!.trigger!.eventType = "any"; }],
    ["standing-rule replacement reference", (p: Project) => { p.standingRules[0]!.effectTemplateId = "replacement-template"; }],
    ["bad trigger order", (p: Project) => Object.assign(p.effectTemplates[0]!.trigger!, { order: "bad" })],
    ["bad trigger condition", (p: Project) => Object.assign(p.effectTemplates[0]!.trigger!, { condition: null })],
    ["missing source zone", (p: Project) => { start(p).duration = { kind: "source" }; Reflect.deleteProperty(start(p), "sourceZoneId"); }],
    ["bad event duration", (p: Project) => { start(p, 1).duration = { kind: "event", eventType: "" }; }],
    ["bad sequence duration", (p: Project) => { start(p, 2).duration = { kind: "sequence", endSequence: -1 }; }],
    ["bad events duration", (p: Project) => { start(p, 3).duration = { kind: "events", count: 0 }; }],
    ["bad position", (p: Project) => Object.assign(nodes(p)[2]!, { position: -1 })],
    ["bad cell", (p: Project) => Object.assign(nodes(p)[2]!, { cell: { row: -1, column: 0 } })],
    ["position and cell", (p: Project) => Object.assign(nodes(p)[2]!, { cell: { row: 0, column: 0 } })],
  ])("%s", (_name, fn) => rejects(edit(fn)));
  it("failed initializeGame is atomic", () => {
    const p = edit((p) => { p.coreActions[0]!.sourceId = "missing"; }), s = copy(seats), before = copy({ p, s });
    expect(() => initializeGame(p, "layout", s, 1)).toThrow();
    expect({ p, s }).toEqual(before);
  });
});
