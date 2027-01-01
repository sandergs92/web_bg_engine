import { possibleStates } from "./states.js";
import { componentReferences } from "./template-references.js";
import type { Project, Seat } from "./types.js";

export const EMITTED_EVENT_TYPES: readonly string[] = [
  "component.moved",
  "component.stateChanged",
  "component.rolled",
  "attribute.changed",
  "attribute.transferred",
  "zone.shuffled",
  "action.taken",
  "phase.exited",
  "turn.changed",
  "modifier.started",
  "modifier.ended",
  "score.changed",
];

type JsonRecord = Record<string, unknown>;
interface ExpressionCapture {
  hasLegalMove: boolean;
  derived: Set<string>;
  templates: Set<string>;
}
interface Context {
  project: Project;
  zones: Set<string>; components: Set<string>; seats: Set<string>; derived: Set<string>;
  derivedPerSeat: ReadonlyMap<string, boolean>;
  attributes: Set<string>; templates: Set<string>; actions: Set<string>; phases: Set<string>; modifiers: Set<string>;
  rules: Set<string>; sources: Set<string>; modifierRefs: unknown[];
  replacementTemplates: Set<string>; directMoveWhen: Set<string>;
  templateLinks: Map<string, Set<string>>;
  /** Derived values that enable zone links, read by every adjacentZones. */
  linkValues: string[];
  capture?: ExpressionCapture;
}
const asRecord = (value: unknown): JsonRecord => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Expected a JSON record.");
  return value as JsonRecord;
};
const newExpressionCapture = (): ExpressionCapture => ({
  hasLegalMove: false, derived: new Set(), templates: new Set(),
});
function withExpressionCapture<T>(context: Context, capture: ExpressionCapture, body: () => T): T {
  const previous = context.capture;
  context.capture = capture;
  try {
    return body();
  } finally {
    if (previous === undefined) delete context.capture;
    else context.capture = previous;
  }
}
const text = (value: unknown, label: string): void => {
  if (typeof value !== "string" || value.length === 0) throw new Error(`${label} must be a non-empty string.`);
};
const array = (value: unknown, label: string): unknown[] => {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array.`);
  return value;
};
const json = (value: unknown): boolean => {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(json);
  return typeof value === "object" && value !== null && Object.values(value).every(json);
};
function uniqueIds(items: readonly unknown[], label: string): Set<string> {
  const result = new Set<string>();
  for (const item of array(items, label)) {
    const id = asRecord(item).id; text(id, `${label} ID`);
    if (result.has(id as string)) throw new Error(`Duplicate ${label} ID "${String(id)}".`);
    result.add(id as string);
  }
  return result;
}
const assertReference = (id: unknown, namespace: ReadonlySet<string>, label: string): void => {
  if (typeof id !== "string" || id.length === 0 || !namespace.has(id)) throw new Error(`Unknown ${label} "${String(id)}".`);
};
function checkItemDepth(value: unknown, levels: number, label: "item" | "item holder"): void {
  const depth = value === undefined ? 0 : value;
  const valid = typeof depth === "number" && Number.isSafeInteger(depth) && depth >= 0;
  if (!valid || (depth as number) >= levels) {
    if (valid && levels === 0) {
      throw new Error(`${label} is only valid in a by clause or generated move payload.`);
    }
    throw new Error(`${label} depth must be a non-negative safe integer below the available item depth.`);
  }
}
function stringPath(value: unknown, label: string): void {
  if (!Array.isArray(value) || !value.every((part) => typeof part === "string")) throw new Error(`${label} path must be a string array.`);
}
function expression(value: unknown, context: Context, itemLevels = 0): JsonRecord {
  const e = asRecord(value);
  if (context.capture !== undefined) {
    if (e.kind === "hasLegalMove") context.capture.hasLegalMove = true;
    if (e.kind === "derived") context.capture.derived.add(String(e.derivedValueId));
    if (e.kind === "adjacentZones") for (const id of context.linkValues) context.capture.derived.add(id);
  }
  if (["seats", "activeSeat", "currentPhase", "sourceComponent", "eventActor", "turn"].includes(String(e.kind))) return e;
  switch (e.kind) {
    case "literal": if (!("value" in e) || !json(e.value)) throw new Error("Literal expression requires a JSON value."); return e;
    case "attribute": holder(e.holder, context, itemLevels); assertReference(e.attributeId, context.attributes, "attribute"); return e;
    case "zoneCount": case "components": idExpression(e.zoneId, context.zones, context, itemLevels); return e;
    case "cellComponents":
      idExpression(e.zoneId, context.zones, context, itemLevels);
      expression(e.cell, context, itemLevels);
      return e;
    case "cells":
      idExpression(e.zoneId, context.zones, context, itemLevels);
      return e;
    case "adjacentCells":
      idExpression(e.zoneId, context.zones, context, itemLevels);
      expression(e.cell, context, itemLevels);
      if ("axis" in e) expression(e.axis, context, itemLevels);
      return e;
    case "cellAt":
      expression(e.row, context, itemLevels);
      expression(e.column, context, itemLevels);
      return e;
    case "cellRow": case "cellColumn":
      expression(e.cell, context, itemLevels);
      return e;
    case "item": checkItemDepth(e.depth, itemLevels, "item"); return e;
    case "at": expression(e.of, context, itemLevels); expression(e.index, context, itemLevels); return e;
    case "derived": assertReference(e.derivedValueId, context.derived, "derived value"); if ("seatId" in e) idExpression(e.seatId, context.seats, context, itemLevels); return e;
    case "hasLegalMove": idExpression(e.seatId, context.seats, context, itemLevels); return e;
    case "eventCount":
      text(e.eventType, "eventCount eventType");
      if ("condition" in e) expression(e.condition, context, itemLevels);
      return e;
    case "eventPayload": stringPath(e.path, "eventPayload"); return e;
    case "answer": stringPath(e.path, "answer"); return e;
    case "parameter": text(e.name, "parameter name"); return e;
    case "componentZone": case "componentOwner":
    case "componentState": case "shownValue":
    case "componentDefinition": case "componentTraits":
    case "componentCell": case "componentCellRow": case "componentCellColumn":
    case "componentZoneRole": idExpression(e.componentId, context.components, context, itemLevels); return e;
    case "adjacentZones": idExpression(e.zoneId, context.zones, context, itemLevels); return e;
    case "zoneSeat": idExpression(e.zoneId, context.zones, context, itemLevels); return e;
    case "groups":
      expression(e.of, context, itemLevels);
      expression(e.neighbours, context, itemLevels + 1);
      return e;
    case "perSeatZone": idExpression(e.zoneId, context.zones, context, itemLevels); idExpression(e.seatId, context.seats, context, itemLevels); return e;
    case "nextSeat": case "previousSeat": idExpression(e.seatId, context.seats, context, itemLevels); return e;
    case "filter": case "most": case "ties": case "distinct":
      expression(e.of, context, itemLevels); expression(e.by, context, itemLevels + 1); return e;
    case "count": expression(e.of, context, itemLevels); return e;
    case "sum":
      expression(e.of, context, itemLevels);
      if ("by" in e) expression(e.by, context, itemLevels + 1);
      return e;
    case "eq": case "neq": case "lt": case "lte": case "gt": case "gte":
    case "add": case "sub": case "mul": case "div": case "mod": {
      const args = array(e.args, `${String(e.kind)} args`);
      if (args.length !== 2) throw new Error(`${String(e.kind)} requires exactly two args.`);
      for (const arg of args) expression(arg, context, itemLevels); return e;
    }
    case "and": case "or": for (const arg of array(e.args, `${String(e.kind)} args`)) expression(arg, context, itemLevels); return e;
    case "not": expression(e.arg, context, itemLevels); return e;
    case "if": expression(e.condition, context, itemLevels); expression(e.then, context, itemLevels); expression(e.else, context, itemLevels); return e;
    default: throw new Error(`Unknown expression kind "${String(e.kind)}".`);
  }
}
function idExpression(value: unknown, namespace: ReadonlySet<string>, context: Context, itemLevels = 0): JsonRecord {
  const e = expression(value, context, itemLevels); if (e.kind === "literal") assertReference(e.value, namespace, "ID"); return e;
}
function holder(value: unknown, context: Context, itemLevels = 0): void {
  const h = asRecord(value);
  switch (h.kind) {
    case "game": return;
    case "seat": idExpression(h.seatId, context.seats, context, itemLevels); return;
    case "component": idExpression(h.componentId, context.components, context, itemLevels); return;
    case "item": checkItemDepth(h.depth, itemLevels, "item holder"); return;
    default: throw new Error(`Unknown effect holder kind "${String(h.kind)}".`);
  }
}
function selection(
  value: unknown,
  context: Context,
  itemLevels: number,
  payload: JsonRecord,
): void {
  const select = asRecord(value);
  const fields = ["field", "of", "minimum", "maximum", "initial", "label"];
  for (const key of Object.keys(select)) {
    if (!fields.includes(key)) throw new Error(`Unknown move selection field "${key}".`);
  }
  text(select.field, "move selection field");
  if (Object.prototype.hasOwnProperty.call(payload, select.field as string)) {
    throw new Error("Move selection field may not also be in payload.");
  }
  expression(select.of, context, itemLevels);
  expression(select.minimum, context, itemLevels);
  expression(select.maximum, context, itemLevels);
  if ("initial" in select) expression(select.initial, context, itemLevels);
  if ("label" in select) text(select.label, "move selection label");
}
function move(value: unknown, context: Context, itemLevels = 0): void {
  const m = asRecord(value); text(m.type, "move type");
  if ("label" in m) text(m.label, "move label");
  const payload = asRecord(m.payload);
  for (const value of Object.values(payload)) expression(value, context, itemLevels);
  if ("select" in m) selection(m.select, context, itemLevels, payload);
}
function generated(value: unknown, context: Context, itemLevels = 0): void {
  const g = asRecord(value), source = expression(g.of, context, itemLevels);
  if (source.kind === "literal" && !Array.isArray(source.value)) throw new Error("Generated move source must be an array expression.");
  move(g.move, context, itemLevels + 1);
}
const nonNegative = (value: unknown, positive = false): boolean => Number.isSafeInteger(value) && (positive ? (value as number) > 0 : (value as number) >= 0);
export function automaticIterationCap(project: Project): number {
  return project.ruleConfig?.maxAutomaticIterations ?? 100;
}
function validatePhases(project: Project): void {
  if (project.ruleConfig !== undefined && !nonNegative(project.ruleConfig.maxAutomaticIterations, true)) {
    throw new Error("maxAutomaticIterations must be a positive safe integer.");
  }
  if (project.phases.length === 0) return;
  const byId = new Map(project.phases.map((phase) => [phase.id, phase] as const));
  if (project.phases.filter((phase) => phase.parentId === null).length !== 1) {
    throw new Error("Nonempty phases require exactly one root parentId:null.");
  }
  for (const phase of project.phases) {
    const seen = new Set<string>([phase.id]);
    let parentId = phase.parentId;
    while (parentId !== null) {
      const parent = byId.get(parentId);
      if (parent === undefined) throw new Error(`Phase "${phase.id}" has unknown parent "${parentId}".`);
      if (seen.has(parentId)) throw new Error(`Phase parent graph contains a cycle at "${parentId}".`);
      seen.add(parentId);
      parentId = parent.parentId;
    }
    if ("actionBudget" in phase && !nonNegative(phase.actionBudget)) {
      throw new Error(`Phase "${phase.id}" actionBudget must be a non-negative safe integer.`);
    }
    if (phase.kind === "end") {
      if (phase.nextPhaseId !== null) throw new Error(`End phase "${phase.id}" must have nextPhaseId:null.`);
    } else if (phase.nextPhaseId === null || !byId.has(phase.nextPhaseId)) {
      throw new Error(`Non-end phase "${phase.id}" requires an existing nextPhaseId.`);
    }
  }
  if (!project.phases.some((phase) => phase.kind === "end")) throw new Error("Nonempty phases require at least one end phase.");
  if (project.scoring === undefined) throw new Error("Nonempty phases require project.scoring.");
}
function isExpression(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && typeof (value as JsonRecord).kind === "string";
}
function modifier(value: unknown, context: Context, itemLevels = 0): void {
  const m = asRecord(value); text(m.id, "modifier template ID");
  if (context.modifiers.has(m.id as string)) throw new Error(`Duplicate modifier template ID "${String(m.id)}".`);
  context.modifiers.add(m.id as string); assertReference(m.ruleId, context.rules, "modified rule"); assertReference(m.ruleSourceId, context.sources, "rule source");
  idExpression(m.sourceId, context.components, context, itemLevels);
  const scope = asRecord(m.scope);
  switch (scope.kind) {
    case "all": break;
    case "seat": idExpression(scope.seatId, context.seats, context, itemLevels); break;
    case "component": idExpression(scope.componentId, context.components, context, itemLevels); break;
    case "zone": idExpression(scope.zoneId, context.zones, context, itemLevels); break;
    default: throw new Error(`Unknown modifier scope kind "${String(scope.kind)}".`);
  }
  const duration = asRecord(m.duration);
  switch (duration.kind) {
    case "source": if (!("sourceZoneId" in m)) throw new Error("Source duration requires sourceZoneId."); break;
    case "event": text(duration.eventType, "modifier eventType"); break;
    case "sequence": if (!nonNegative(duration.endSequence)) throw new Error("Sequence endSequence must be a non-negative safe integer."); break;
    case "events": if (!nonNegative(duration.count, true)) throw new Error("Events count must be a positive safe integer."); break;
    default: throw new Error(`Unknown modifier duration kind "${String(duration.kind)}".`);
  }
  if ("sourceZoneId" in m) idExpression(m.sourceZoneId, context.zones, context, itemLevels);
  expression(m.value, context, itemLevels);
}
function movePosition(value: unknown, context: Context, itemLevels: number): void {
  if (value === null || value === "top" || value === "bottom") return;
  if (isExpression(value)) { expression(value, context, itemLevels); return; }
  if (!nonNegative(value)) throw new Error("moveComponent position must be a non-negative safe integer or null.");
}
function moveCell(value: unknown, context: Context, itemLevels: number): void {
  if (value === null) return;
  if (isExpression(value)) { expression(value, context, itemLevels); return; }
  const cell = asRecord(value);
  if (!nonNegative(cell.row) || !nonNegative(cell.column)) {
    throw new Error("moveComponent cell must contain non-negative safe integers.");
  }
}
function validatePromptValues(value: string, context: Context): void {
  for (const match of value.matchAll(/\{([^{}]+)\}/g)) {
    const id = match[1]!;
    if (!context.derived.has(id)) {
      throw new Error(`Prompt references unknown derived value "${id}".`);
    }
    if (context.derivedPerSeat.get(id) === true) {
      throw new Error(`Prompt derived value "${id}" must not be per seat.`);
    }
  }
}
function possibleStateIds(
  context: Context,
  componentId: string,
): Set<string> {
  const definitionIds = new Set<string>();
  for (const definition of context.project.componentDefinitions) {
    if (definition.id === componentId) definitionIds.add(definition.id);
  }
  for (const layout of context.project.layouts) {
    for (const component of layout.components) {
      if (component.id === componentId) definitionIds.add(component.definitionId);
    }
  }
  const result = new Set<string>();
  for (const definitionId of definitionIds) {
    const definition = context.project.componentDefinitions.find(
      (candidate) => candidate.id === definitionId,
    );
    if (definition === undefined) continue;
    for (const option of possibleStates(definition)) result.add(option.id);
  }
  return result;
}
function validateStateEffect(
  value: JsonRecord,
  context: Context,
  itemLevels: number,
): void {
  const componentExpression = idExpression(
    value.componentId,
    context.components,
    context,
    itemLevels,
  );
  const stateExpression = expression(value.state, context, itemLevels);
  if (
    stateExpression.kind === "literal" &&
    stateExpression.value !== null &&
    (typeof stateExpression.value !== "string" || stateExpression.value.length === 0)
  ) {
    throw new Error("setState state must be a non-empty ID or null.");
  }
  if (
    componentExpression.kind !== "literal" ||
    stateExpression.kind !== "literal" ||
    stateExpression.value === null
  ) {
    return;
  }
  const componentId = componentExpression.value;
  const stateId = stateExpression.value;
  if (typeof componentId !== "string" || typeof stateId !== "string") return;
  if (!possibleStateIds(context, componentId).has(stateId)) {
    throw new Error(
      `State "${stateId}" does not exist on any possible piece "${componentId}".`,
    );
  }
}
function componentEffectReferences(
  componentExpression: JsonRecord,
  context: Context,
): ReturnType<typeof componentReferences> {
  const definitionIds = new Set<string>();
  if (componentExpression.kind === "literal" &&
    typeof componentExpression.value === "string") {
    const componentId = componentExpression.value;
    for (const definition of context.project.componentDefinitions) {
      if (definition.id === componentId) definitionIds.add(definition.id);
    }
    for (const layout of context.project.layouts) {
      for (const component of layout.components) {
        if (component.id === componentId) definitionIds.add(component.definitionId);
      }
    }
  }
  if (definitionIds.size === 0) {
    for (const definition of context.project.componentDefinitions) {
      definitionIds.add(definition.id);
    }
  }
  for (const id of definitionIds) {
    const definition = context.project.componentDefinitions.find((candidate) =>
      candidate.id === id
    );
    if (definition === undefined) continue;
    for (const clause of definition.clauses) {
      if (clause.status === "mapped" && clause.effectTemplateId !== null) {
        assertReference(clause.effectTemplateId, context.templates, "effect template");
      }
    }
    for (const icon of definition.icons) {
      if (icon.effectTemplateId !== null) {
        assertReference(icon.effectTemplateId, context.templates, "effect template");
      }
    }
  }
  return [...definitionIds].flatMap((id) => {
    const definition = context.project.componentDefinitions.find((candidate) =>
      candidate.id === id
    );
    return definition === undefined
      ? []
      : componentReferences(definition, context.project.effectTemplates);
  });
}

function effect(
  value: unknown,
  context: Context,
  itemLevels = 0,
  replacementAllowed = false,
  ownerTemplateId = "",
  references?: Set<string>,
): void {
  const e = asRecord(value);
  const child = (node: unknown, levels = itemLevels): void => {
    effect(node, context, levels, replacementAllowed, ownerTemplateId, references);
  };
  switch (e.kind) {
    case "noop": return;
    case "sequence": for (const node of array(e.nodes, "sequence nodes")) child(node); return;
    case "if": expression(e.condition, context, itemLevels); child(e.then); if ("else" in e) child(e.else); return;
    case "repeat":
      expression(e.times, context, itemLevels);
      child(e.do, itemLevels + 1);
      return;
    case "forEach":
      expression(e.of, context, itemLevels);
      child(e.do, itemLevels + 1);
      return;
    case "while":
      expression(e.condition, context, itemLevels);
      child(e.do);
      return;
    case "template": {
      const id = e.effectTemplateId;
      assertReference(id, context.templates, "effect template");
      if (ownerTemplateId !== "") {
        const links = context.templateLinks.get(ownerTemplateId) ?? new Set<string>();
        links.add(id as string);
        context.templateLinks.set(ownerTemplateId, links);
      }
      references?.add(id as string);
      context.capture?.templates.add(id as string);
      if ("parameters" in e) {
        for (const parameter of Object.values(asRecord(e.parameters))) expression(parameter, context, itemLevels);
      }
      return;
    }
    case "moveComponent":
      idExpression(e.componentId, context.components, context, itemLevels); idExpression(e.toZoneId, context.zones, context, itemLevels);
      movePosition(e.position, context, itemLevels); moveCell(e.cell, context, itemLevels);
      if (e.position !== null && e.cell !== null) throw new Error("moveComponent position and cell are mutually exclusive"); return;
    case "setAttribute": holder(e.holder, context, itemLevels); assertReference(e.attributeId, context.attributes, "attribute"); expression(e.value, context, itemLevels); return;
    case "transferAttribute":
      holder(e.fromHolder, context, itemLevels); holder(e.toHolder, context, itemLevels);
      assertReference(e.fromAttributeId, context.attributes, "attribute"); assertReference(e.toAttributeId, context.attributes, "attribute");
      expression(e.amount, context, itemLevels); return;
    case "shuffle": idExpression(e.zoneId, context.zones, context, itemLevels); return;
    case "setState":
      validateStateEffect(e, context, itemLevels);
      return;
    case "roll":
      idExpression(e.componentId, context.components, context, itemLevels);
      return;
    case "prompt":
      idExpression(e.seatId, context.seats, context, itemLevels);
      if (typeof e.prompt !== "string" || typeof e.required !== "boolean") throw new Error("prompt requires prompt and required fields.");
      validatePromptValues(e.prompt, context);
      for (const option of array(e.options, "prompt options")) move(option, context, itemLevels);
      if ("generatedOptions" in e) generated(e.generatedOptions, context, itemLevels);
      if ("then" in e) child(e.then); return;
    case "startModifier": modifier(e.modifier, context, itemLevels); return;
    case "endModifier": { const id = expression(e.modifierId, context, itemLevels); if (id.kind === "literal") context.modifierRefs.push(id.value); return; }
    case "componentEffect": {
      const componentExpression = idExpression(
        e.componentId, context.components, context, itemLevels,
      );
      for (const reference of componentEffectReferences(componentExpression, context)) {
        context.capture?.templates.add(reference.template.id);
        references?.add(reference.template.id);
      }
      return;
    }
    case "endPhase":
      if ("nextPhaseId" in e) assertReference(e.nextPhaseId, context.phases, "phase");
      return;
    case "endGame": if (typeof e.reason !== "string") throw new Error("endGame reason must be a string."); return;
    case "replaceEvent":
      if (ownerTemplateId !== "") context.replacementTemplates.add(ownerTemplateId);
      if (!replacementAllowed) throw new Error("replaceEvent is only valid in a direct move when trigger.");
      if (e.effect !== null) child(e.effect); return;
    default: throw new Error(`Unknown effect kind "${String(e.kind)}".`);
  }
}
function validateTemplateGraph(project: Project, context: Context): void {
  const visiting = new Set<string>(), done = new Set<string>();
  const visit = (id: string): boolean => {
    assertReference(id, context.templates, "effect template");
    if (done.has(id)) return context.replacementTemplates.has(id);
    if (visiting.has(id)) throw new Error(`Effect template reference cycle at "${id}".`);
    visiting.add(id);
    let replacement = context.replacementTemplates.has(id);
    for (const reference of context.templateLinks.get(id) ?? []) {
      if (visit(reference)) replacement = true;
    }
    visiting.delete(id); done.add(id);
    if (replacement) context.replacementTemplates.add(id);
    return replacement;
  };
  for (const id of context.templates) visit(id);
  for (const template of project.effectTemplates) {
    if (!context.directMoveWhen.has(template.id) && context.replacementTemplates.has(template.id)) {
      throw new Error(`Template "${template.id}" without a direct move when trigger cannot reach replaceEvent.`);
    }
  }
}
function assertNoReplacementReferences(
  references: ReadonlySet<string>,
  context: Context,
  message: string,
): void {
  for (const id of references) {
    if (context.replacementTemplates.has(id)) throw new Error(message);
  }
}
function validateSeatRange(project: Project): void {
  if (project.seatRange === undefined) return;
  const range = asRecord(project.seatRange);
  if (!nonNegative(range.minimum, true) || !nonNegative(range.maximum, true)
    || (range.minimum as number) > (range.maximum as number)) {
    throw new Error("seatRange minimum and maximum must be positive safe integers with minimum <= maximum.");
  }
}
function addAttributes(target: Set<string>, records: readonly unknown[]): void {
  for (const value of array(records, "attributes")) { const record = asRecord(value); for (const key of ["id", "definitionId"]) if (typeof record[key] === "string") target.add(record[key] as string); }
}
function validateOptionalAttributes(records: readonly unknown[], label: string): void {
  for (const value of array(records, label)) {
    const record = asRecord(value);
    if ("optional" in record && typeof record.optional !== "boolean") {
      throw new Error(`${label} optional must be a boolean.`);
    }
  }
}
interface UsageCaptures {
  derived: ReadonlyMap<string, ExpressionCapture>;
  templates: ReadonlyMap<string, ExpressionCapture>;
  actions: ReadonlyMap<string, ExpressionCapture>;
  phases: ReadonlyMap<string, ExpressionCapture>;
}
function reachesHasLegalMove(start: ExpressionCapture, captures: UsageCaptures): boolean {
  const visited = new Set<ExpressionCapture>();
  const waiting = [start];
  while (waiting.length > 0) {
    const capture = waiting.pop()!;
    if (visited.has(capture)) continue;
    visited.add(capture);
    if (capture.hasLegalMove) return true;
    for (const id of capture.derived) waiting.push(captures.derived.get(id) ?? newExpressionCapture());
    for (const id of capture.templates) waiting.push(captures.templates.get(id) ?? newExpressionCapture());
  }
  return false;
}
function validateHasLegalMoveUsage(captures: UsageCaptures): void {
  for (const [id, capture] of captures.actions) {
    if (reachesHasLegalMove(capture, captures)) {
      throw new Error(`Core action "${id}" cannot reach hasLegalMove in its condition, cost, costEffect, moves, or generatedMoves.`);
    }
  }
  for (const [id, capture] of captures.phases) {
    if (reachesHasLegalMove(capture, captures)) {
      throw new Error(`Phase "${id}" active cannot reach hasLegalMove directly or through a derived value.`);
    }
  }
}

/** Validate authored rule references and expression/effect JSON without evaluating it. */
export function validateRuleDefinitions(project: Project, seats: readonly Seat[]): void {
  for (const zone of project.zoneDefinitions) {
    if (zone.grid === undefined) continue;
    if (zone.type !== "grid" || zone.shape.kind !== "rectangle") {
      throw new Error(`Zone "${zone.id}" grid requires a rectangular grid zone.`);
    }
    const grid = asRecord(zone.grid);
    if (!nonNegative(grid.rows, true) || !nonNegative(grid.columns, true)) {
      throw new Error(`Zone "${zone.id}" grid rows and columns must be positive safe integers.`);
    }
    if (grid.cells !== undefined && grid.cells !== "square" && grid.cells !== "hex") {
      throw new Error(`Zone "${zone.id}" grid cells must be "square" or "hex".`);
    }
    if (grid.missing !== undefined) {
      if (!Array.isArray(grid.missing)) {
        throw new Error(`Zone "${zone.id}" grid missing must be a cell array.`);
      }
      const rows = grid.rows as number;
      const columns = grid.columns as number;
      for (const value of grid.missing) {
        const cell = asRecord(value);
        if (!nonNegative(cell.row) || !nonNegative(cell.column)) {
          throw new Error(`Zone "${zone.id}" grid missing cells need non-negative coordinates.`);
        }
        if ((cell.row as number) >= rows || (cell.column as number) >= columns) {
          throw new Error(`Zone "${zone.id}" grid missing cell is outside the grid.`);
        }
      }
    }
  }
  const sources = uniqueIds(project.rulebook.sources, "rule source"), derived = uniqueIds(project.derivedValues, "derived value");
  const actions = uniqueIds(project.coreActions, "core action"), standing = uniqueIds(project.standingRules, "standing rule");
  const phases = uniqueIds(project.phases, "phase"), templates = uniqueIds(project.effectTemplates, "effect template"), seatIds = uniqueIds(seats, "seat");
  const seatAttributes = project.seatAttributes === undefined ? [] : project.seatAttributes;
  uniqueIds(seatAttributes, "seat attribute");
  validateOptionalAttributes(project.attributes, "game attribute");
  validateOptionalAttributes(seatAttributes, "seat attribute");
  for (const definition of project.componentDefinitions) {
    validateOptionalAttributes(definition.attributes, `component "${definition.id}" attribute`);
  }
  validatePhases(project);
  validateSeatRange(project);
  const zones = new Set(project.zoneDefinitions.map((zone) => zone.id)), components = new Set(project.componentDefinitions.map((component) => component.id));
  for (const layout of project.layouts) {
    for (const zone of layout.zones) {
      zones.add(zone.id);
      const definition = project.zoneDefinitions.find((candidate) => candidate.id === zone.definitionId);
      if (definition?.perSeat === true) {
        for (const seat of seats) zones.add(`${zone.id}::${seat.id}`);
      }
    }
    for (const component of layout.components) components.add(component.id);
  }
  const attributes = new Set<string>(); addAttributes(attributes, project.attributes); addAttributes(attributes, seatAttributes);
  for (const definition of project.componentDefinitions) addAttributes(attributes, definition.attributes);
  for (const seat of seats) addAttributes(attributes, seat.attributes);
  for (const layout of project.layouts) for (const component of layout.components) addAttributes(attributes, component.attributes);
  const context: Context = {
    project,
    zones,
    components,
    seats: seatIds,
    derived,
    derivedPerSeat: new Map(
      project.derivedValues.map((rule) => [rule.id, rule.perSeat === true] as const),
    ),
    attributes,
    templates,
    actions,
    phases,
    modifiers: new Set(),
    rules: new Set([...derived, ...actions, ...standing, ...phases, ...templates]),
    sources,
    modifierRefs: [],
    replacementTemplates: new Set(),
    directMoveWhen: new Set(),
    templateLinks: new Map(),
    linkValues: project.zoneDefinitions.flatMap((zone) => zone.adjacency.flatMap((link) =>
      link.kind === "derived" && link.derivedValueId !== null ? [link.derivedValueId] : [])),
  };
  const derivedCaptures = new Map<string, ExpressionCapture>();
  const actionCaptures = new Map<string, ExpressionCapture>();
  const phaseCaptures = new Map<string, ExpressionCapture>();
  const templateCaptures = new Map<string, ExpressionCapture>();
  for (const rule of project.derivedValues) {
    assertReference(rule.sourceId, sources, "rule source");
    const capture = newExpressionCapture();
    derivedCaptures.set(rule.id, capture);
    withExpressionCapture(context, capture, () => expression(rule.formula, context, rule.perSeat === true ? 1 : 0));
  }
  for (const action of project.coreActions) {
    assertReference(action.sourceId, sources, "rule source");
    const capture = newExpressionCapture();
    actionCaptures.set(action.id, capture);
    withExpressionCapture(context, capture, () => {
      expression(action.condition, context); expression(action.cost, context);
      if (action.effectTemplateId !== null && action.effectTemplateId !== undefined) {
        assertReference(action.effectTemplateId, templates, "effect template");
      }
      for (const option of array(action.moves, "core action moves")) move(option, context, 0);
      if ("generatedMoves" in action) generated(action.generatedMoves, context);
    });
  }
  for (const phase of project.phases) {
    assertReference(phase.sourceId, sources, "rule source");
    const active = phase.active;
    if (active !== null) {
      const capture = newExpressionCapture();
      phaseCaptures.set(phase.id, capture);
      withExpressionCapture(context, capture, () => expression(active, context));
    }
    if (phase.endCondition !== null) expression(phase.endCondition, context);
    for (const id of array(phase.legalMoveIds, "phase legalMoveIds")) assertReference(id, actions, "core action");
  }
  for (const template of project.effectTemplates) {
    assertReference(template.sourceId, sources, "rule source"); let replacementAllowed = false;
    if (template.trigger !== undefined) {
      const trigger = asRecord(template.trigger); text(trigger.eventType, "trigger eventType");
      if (trigger.timing !== "when" && trigger.timing !== "after") throw new Error("Invalid trigger timing.");
      if (trigger.timing === "when" && typeof trigger.eventType === "string" && EMITTED_EVENT_TYPES.includes(trigger.eventType)) {
        throw new Error(`Emitted event "${trigger.eventType}" cannot use a when trigger.`);
      }
      if (typeof trigger.optional !== "boolean") throw new Error("Invalid trigger optional.");
      if (typeof trigger.order === "number") {
        if (!Number.isSafeInteger(trigger.order)) throw new Error("Invalid trigger order.");
      } else {
        expression(trigger.order, context);
      }
      if ("equalOrder" in trigger && trigger.equalOrder !== "ask" && trigger.equalOrder !== "any") {
        throw new Error("Invalid trigger equalOrder.");
      }
      if ("condition" in trigger) expression(trigger.condition, context); replacementAllowed = trigger.timing === "when" && trigger.eventType !== "phase" && trigger.eventType !== "any";
    }
    if (replacementAllowed) context.directMoveWhen.add(template.id);
    const capture = newExpressionCapture();
    templateCaptures.set(template.id, capture);
    withExpressionCapture(context, capture, () => effect(template.compiled, context, 0, replacementAllowed, template.id));
  }
  validateTemplateGraph(project, context);
  for (const action of project.coreActions) {
    const id = action.effectTemplateId;
    if (id !== null && id !== undefined && context.replacementTemplates.has(id)) throw new Error("Core-action resolvers cannot reference replacement templates.");
    if ("costEffect" in action) {
      const capture = actionCaptures.get(action.id);
      withExpressionCapture(context, capture ?? newExpressionCapture(), () => {
        const references = new Set<string>();
        effect(action.costEffect, context, 0, false, "", references);
        assertNoReplacementReferences(references, context, "Core-action costs cannot reference replacement templates.");
      });
    }
  }
  for (const rule of project.standingRules) { assertReference(rule.sourceId, sources, "rule source"); expression(rule.condition, context); assertReference(rule.effectTemplateId, templates, "effect template"); if (context.replacementTemplates.has(rule.effectTemplateId)) throw new Error("Standing rules cannot reference replacement templates."); }
  for (const layout of project.layouts) for (const value of array(layout.setupScript, "layout setupScript")) {
    const step = asRecord(value); assertReference(step.effectTemplateId, templates, "effect template");
    if (context.replacementTemplates.has(step.effectTemplateId as string)) throw new Error("Setup scripts cannot reference replacement templates.");
  }
  if (project.scoring !== undefined) { const scoring = asRecord(project.scoring); assertReference(scoring.sourceId, sources, "rule source"); expression(scoring.score, context, 1); if ("result" in scoring) expression(scoring.result, context, 1); }
  for (const id of context.modifierRefs) assertReference(id, context.modifiers, "modifier template");
  validateHasLegalMoveUsage({
    derived: derivedCaptures, templates: templateCaptures, actions: actionCaptures, phases: phaseCaptures,
  });
}
