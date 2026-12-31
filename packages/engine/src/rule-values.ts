import type { EntityId, Project } from "./types.js";

interface RuleValues {
  /** Values that some rule reads, directly or through another value. */
  read: ReadonlySet<EntityId>;
  /** Values whose change a rule can notice through a `derived.changed` event. */
  noticed: ReadonlySet<EntityId>;
}

const ruleValuesByProject = new WeakMap<Project, RuleValues>();

const presentationFields = new Set([
  "assets",
  "cardLayouts",
  "highlight",
  "pins",
  "presentation",
  "sheets",
  "valueStyles",
  "workspace",
]);

interface Analysis {
  readonly universe: ReadonlySet<EntityId>;
  readonly read: Set<EntityId>;
  readonly noticed: Set<EntityId>;
  all: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDerivedEventId(value: unknown): boolean {
  if (!isRecord(value) || value.kind !== "eventPayload" || !Array.isArray(value.path)) {
    return false;
  }
  return value.path.length === 1 && value.path[0] === "derivedValueId";
}

/**
 * Return an upper bound on the derived IDs an event condition can match.
 * Null means that the condition does not rule out any ID.
 */
function possibleEventIds(expression: unknown, analysis: Analysis): Set<EntityId> | null {
  if (!isRecord(expression)) return null;
  if (expression.kind === "literal" && typeof expression.value === "boolean") {
    return new Set(expression.value ? analysis.universe : []);
  }
  if (expression.kind === "if") {
    if (!("else" in expression)) return null;
    const thenIds = possibleEventIds(expression.then, analysis);
    const elseIds = possibleEventIds(expression.else, analysis);
    if (thenIds === null || elseIds === null) return null;
    return new Set([...thenIds, ...elseIds]);
  }
  if (expression.kind === "and" || expression.kind === "or") {
    if (!Array.isArray(expression.args) || expression.args.length === 0) return null;
    if (expression.kind === "and") {
      let result = new Set(analysis.universe);
      for (const argument of expression.args) {
        const ids = possibleEventIds(argument, analysis);
        if (ids === null) continue;
        result = new Set([...result].filter((id) => ids.has(id)));
      }
      return result;
    }
    const result = new Set<EntityId>();
    for (const argument of expression.args) {
      const ids = possibleEventIds(argument, analysis);
      if (ids === null) return null;
      for (const id of ids) result.add(id);
    }
    return result;
  }
  // Negation and other operators conservatively read all values.
  if (expression.kind !== "eq" && expression.kind !== "neq") return null;
  if (!Array.isArray(expression.args) || expression.args.length !== 2) return null;
  const firstIsEventId = isDerivedEventId(expression.args[0]);
  const secondIsEventId = isDerivedEventId(expression.args[1]);
  if (firstIsEventId === secondIsEventId) return null;
  const literal = firstIsEventId ? expression.args[1] : expression.args[0];
  if (!isRecord(literal) || literal.kind !== "literal" || !("value" in literal)) {
    return null;
  }
  const id = literal.value;
  if (expression.kind === "neq") {
    if (typeof id !== "string" || !analysis.universe.has(id)) {
      return new Set(analysis.universe);
    }
    return new Set([...analysis.universe].filter((candidate) => candidate !== id));
  }
  if (typeof id !== "string" || !analysis.universe.has(id)) return new Set();
  return new Set([id]);
}

function noticeDerivedChanges(condition: unknown, analysis: Analysis): void {
  if (condition === undefined) {
    analysis.all = true;
    return;
  }
  const ids = possibleEventIds(condition, analysis);
  if (ids === null) {
    analysis.all = true;
    return;
  }
  for (const id of ids) {
    analysis.read.add(id);
    analysis.noticed.add(id);
  }
}

/** Collect expression reads without interpreting a second expression schema. */
function walk(value: unknown, analysis: Analysis): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, analysis);
    return;
  }
  if (!isRecord(value)) return;
  // A literal is data, even when it looks like an expression.
  if (value.kind === "literal") return;
  if (value.kind === "derived" && typeof value.derivedValueId === "string") {
    analysis.read.add(value.derivedValueId);
  }
  if (value.kind === "eventCount" && value.eventType === "derived.changed") {
    noticeDerivedChanges(value.condition, analysis);
  }
  if (
    value.eventType === "derived.changed" &&
    (value.timing === "when" || value.timing === "after")
  ) {
    noticeDerivedChanges(value.condition, analysis);
  }
  // A modifier that ends after a number of events, or with this one, counts these as well.
  const duration = value.duration;
  if (
    isRecord(duration) &&
    (duration.kind === "events" ||
      duration.kind === "sequence" ||
      (duration.kind === "event" && duration.eventType === "derived.changed"))
  ) {
    analysis.all = true;
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === "derivedValues" || presentationFields.has(key)) continue;
    walk(child, analysis);
  }
}

function analyze(project: Project): RuleValues {
  const definitions = new Map(project.derivedValues.map((definition) => [
    definition.id,
    definition,
  ] as const));
  const universe = new Set(definitions.keys());
  const analysis: Analysis = { universe, read: new Set(), noticed: new Set(), all: false };

  // Adjacency evaluation can read a derived link without an adjacentZones expression.
  for (const zone of project.zoneDefinitions) {
    for (const link of zone.adjacency) {
      if (link.kind === "derived" && typeof link.derivedValueId === "string") {
        analysis.read.add(link.derivedValueId);
      }
    }
  }
  walk(project, analysis);
  if (analysis.all) return { read: universe, noticed: universe };

  const pending = [...analysis.read];
  const queued = new Set(pending);
  const visited = new Set<EntityId>();
  while (pending.length > 0) {
    const id = pending.shift()!;
    queued.delete(id);
    if (visited.has(id)) continue;
    visited.add(id);
    const definition = definitions.get(id);
    if (definition === undefined) continue;
    walk(definition.formula, analysis);
    if (analysis.all) return { read: universe, noticed: universe };
    for (const read of analysis.read) {
      if (visited.has(read) || queued.has(read)) continue;
      pending.push(read);
      queued.add(read);
    }
  }

  const known = (ids: ReadonlySet<EntityId>): Set<EntityId> =>
    new Set([...ids].filter((id) => universe.has(id)));
  return { read: known(analysis.read), noticed: known(analysis.noticed) };
}

function ruleValues(project: Project): RuleValues {
  const cached = ruleValuesByProject.get(project);
  if (cached !== undefined) return cached;
  const result = analyze(project);
  ruleValuesByProject.set(project, result);
  return result;
}

/** Derived values that authored rules can observe, directly or transitively. */
export function valuesRulesRead(project: Project): ReadonlySet<EntityId> {
  return ruleValues(project).read;
}

/**
 * Derived values whose changes authored rules can observe. All others need no
 * change report during playouts: they are calculated when something reads them.
 */
export function valuesRulesNotice(project: Project): ReadonlySet<EntityId> {
  return ruleValues(project).noticed;
}
