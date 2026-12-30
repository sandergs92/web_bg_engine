import type { EntityId, Project } from "@web-bg/engine";

import { EditError } from "../edit.js";
import { references } from "./usedBy.js";
import type { ReferenceParameters } from "./usedBy.js";

type UnknownRecord = Record<string, unknown>;
type ReferenceKind = "zone" | "piece";
type UseMap = Map<string, string>;

function record(value: unknown): UnknownRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function literalString(value: unknown): string | null {
  if (typeof value === "string") return value;
  const item = record(value);
  if (item?.kind === "literal" && typeof item.value === "string") return item.value;
  return null;
}

interface KnownIds {
  zone: Set<string>;
  piece: Set<string>;
}

function knownIds(project: Project): KnownIds {
  const zone = new Set(project.zoneDefinitions.map((item) => item.id));
  const piece = new Set(project.componentDefinitions.map((item) => item.id));
  for (const layout of project.layouts) {
    for (const item of layout.zones) zone.add(item.id);
    for (const item of layout.components) piece.add(item.id);
  }
  return { zone, piece };
}

function key(kind: ReferenceKind, id: string): string {
  return `${kind}:${id}`;
}

/** Use the same reference-key traversal as the other design edit queries. */
function collect(
  value: unknown,
  kind: ReferenceKind,
  ids: ReadonlySet<string>,
  label: string,
  uses: UseMap,
  parameters?: ReferenceParameters,
): void {
  for (const id of ids) {
    const useKey = key(kind, id);
    if (!uses.has(useKey) && references(value, kind, id, false, parameters)) {
      uses.set(useKey, label);
    }
  }
}

function collectParameters(
  parameters: UnknownRecord,
  kind: ReferenceKind,
  ids: ReadonlySet<string>,
  label: string,
  uses: UseMap,
  scope: ReferenceParameters,
): void {
  for (const value of Object.values(parameters)) {
    for (const id of ids) {
      const useKey = key(kind, id);
      if (!uses.has(useKey) && references(value, kind, id, true, scope)) {
        uses.set(useKey, label);
      }
    }
  }
}

function collectDerivedIds(value: unknown, result: Set<string>): void {
  if (Array.isArray(value)) {
    for (const child of value) collectDerivedIds(child, result);
    return;
  }
  const item = record(value);
  if (item === null) return;
  if (item.kind === "derived") {
    const id = literalString(item.derivedValueId);
    if (id !== null) result.add(id);
  }
  for (const child of Object.values(item)) collectDerivedIds(child, result);
}

function collectTemplateIds(value: unknown, result: Set<string>): void {
  if (Array.isArray(value)) {
    for (const child of value) collectTemplateIds(child, result);
    return;
  }
  const item = record(value);
  if (item === null) return;
  if (item.kind === "template" && typeof item.effectTemplateId === "string") {
    result.add(item.effectTemplateId);
  }
  if (typeof item.effectTemplateId === "string") result.add(item.effectTemplateId);
  for (const child of Object.values(item)) collectTemplateIds(child, result);
}

/** Return the first plain-language owner of each literal zone or piece reference. */
export function ruleZoneUses(project: Project, layoutId: EntityId): UseMap {
  const ids = knownIds(project);
  const uses: UseMap = new Map();
  const derivedIds = new Set<string>();
  const templateLabels = new Map<string, string>();
  const add = (value: unknown, label: string, parameters?: ReferenceParameters): void => {
    collect(value, "zone", ids.zone, label, uses, parameters);
    collect(value, "piece", ids.piece, label, uses, parameters);
    collectDerivedIds(value, derivedIds);
  };
  const addParameters = (
    parameters: UnknownRecord,
    label: string,
    scope: ReferenceParameters,
  ): void => {
    collectParameters(parameters, "zone", ids.zone, label, uses, scope);
    collectParameters(parameters, "piece", ids.piece, label, uses, scope);
    collectDerivedIds(parameters, derivedIds);
  };
  const markTemplates = (value: unknown, label: string): void => {
    const found = new Set<string>();
    collectTemplateIds(value, found);
    for (const id of found) {
      if (!templateLabels.has(id)) templateLabels.set(id, label);
    }
  };
  const layout = project.layouts.find((candidate) => candidate.id === layoutId);
  const setupLabel = `The setup of '${layout?.name ?? "this layout"}'`;
  for (const step of layout?.setupScript ?? []) {
    add(step, setupLabel);
    markTemplates(step, setupLabel);
  }
  for (const action of project.coreActions) {
    add(action, `The action '${action.name}'`);
    markTemplates(action, `The action '${action.name}'`);
  }
  for (const phase of project.phases) {
    add(phase, `The step '${phase.name}'`);
    markTemplates(phase, `The step '${phase.name}'`);
  }
  for (const rule of project.standingRules) {
    add(rule, `The rule '${rule.name}'`);
    markTemplates(rule, `The rule '${rule.name}'`);
  }
  if (project.scoring !== undefined) add(project.scoring, "The scoring");
  for (const template of project.effectTemplates) {
    if (template.trigger === undefined) continue;
    const label = `The reaction '${template.name}'`;
    if (!templateLabels.has(template.id)) templateLabels.set(template.id, label);
    add(template, label);
    markTemplates(template, label);
  }
  for (const [id, label] of templateLabels) {
    const template = project.effectTemplates.find((candidate) => candidate.id === id);
    if (template === undefined) continue;
    add(template, label);
    markTemplates(template, label);
  }
  for (const piece of project.componentDefinitions) {
    const label = `The piece '${piece.name?.trim() || piece.type}'`;
    for (const icon of piece.icons) {
      if (icon.effectTemplateId === null || !templateLabels.has(icon.effectTemplateId)) continue;
      const template = project.effectTemplates.find(
        (candidate) => candidate.id === icon.effectTemplateId,
      );
      if (template === undefined) continue;
      const scope = { ...template.parameters, ...icon.parameters };
      add(template, label, scope);
      addParameters(icon.parameters, label, scope);
    }
    for (const clause of piece.clauses) {
      if (clause.status !== "mapped" || clause.effectTemplateId === null) continue;
      if (!templateLabels.has(clause.effectTemplateId)) continue;
      const template = project.effectTemplates.find(
        (candidate) => candidate.id === clause.effectTemplateId,
      );
      if (template === undefined) continue;
      const scope = { ...template.parameters, ...clause.parameters };
      add(template, label, scope);
      addParameters(clause.parameters, label, scope);
    }
  }
  const processed = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const derived of project.derivedValues) {
      if (!derivedIds.has(derived.id) || processed.has(derived.id)) continue;
      processed.add(derived.id);
      changed = true;
      add(derived.formula, `The named value '${derived.name}'`);
    }
  }
  return uses;
}

/** Refuse a removal when a rule or the open layout's setup uses a removed record. */
export function assertNoRuleUses(
  project: Project,
  layoutId: EntityId,
  removedZoneIds: ReadonlySet<string>,
  removedComponentIds: ReadonlySet<string> = new Set(),
): void {
  const uses = ruleZoneUses(project, layoutId);
  for (const zoneId of removedZoneIds) {
    const label = uses.get(key("zone", zoneId));
    if (label !== undefined) throw new EditError(`${label} uses this zone.`);
  }
  for (const componentId of removedComponentIds) {
    const label = uses.get(key("piece", componentId));
    if (label !== undefined) throw new EditError(`${label} uses this piece.`);
  }
}
