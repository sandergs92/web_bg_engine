import type { EntityId, Project } from "./types.js";

export type ProjectDefinitionCollection =
  | "attributes"
  | "componentDefinitions"
  | "zoneDefinitions"
  | "layouts"
  | "phases"
  | "coreActions"
  | "standingRules"
  | "derivedValues"
  | "effectTemplates"
  | "vocabulary";

interface IndexMatch {
  item: { id: EntityId };
  index: number;
}

interface DefinitionIndex {
  items: readonly { id: EntityId }[];
  length: number;
  matches: Map<EntityId, readonly IndexMatch[]>;
}

const indexesByProject = new WeakMap<
  Project,
  Partial<Record<ProjectDefinitionCollection, DefinitionIndex>>
>();
const stableProjects = new WeakSet<Project>();
const noMatches: readonly IndexMatch[] = [];

/** InitializeGame marks its immutable project snapshots before play begins. */
export function markProjectDefinitionsStable(project: Project): void {
  stableProjects.add(project);
}

/** Whether answers about the project may be kept: it is a snapshot that never changes. */
export function projectIsStable(project: Project): boolean {
  return stableProjects.has(project);
}

const topVisibleProjects = new WeakMap<Project, boolean>();

/** Whether a published project needs component-level visibility reads. */
export function projectHasTopVisible(project: Project): boolean {
  if (projectIsStable(project)) {
    const cached = topVisibleProjects.get(project);
    if (cached !== undefined) return cached;
  }
  const value = project.zoneDefinitions.some((zone) => zone.topVisible === true);
  if (projectIsStable(project)) topVisibleProjects.set(project, value);
  return value;
}

function buildIndex(items: readonly { id: EntityId }[]): DefinitionIndex {
  const matches = new Map<EntityId, IndexMatch[]>();
  items.forEach((item, index) => {
    const found = matches.get(item.id);
    const match = { item, index };
    if (found === undefined) matches.set(item.id, [match]);
    else found.push(match);
  });
  return { items, length: items.length, matches };
}

function linearMatches(
  items: readonly { id: EntityId }[],
  id: EntityId,
): readonly IndexMatch[] {
  const matches: IndexMatch[] = [];
  items.forEach((item, index) => {
    if (item.id === id) matches.push({ item, index });
  });
  return matches;
}

function matchesFor(
  project: Project,
  collection: ProjectDefinitionCollection,
  items: readonly { id: EntityId }[],
  id: EntityId,
): readonly IndexMatch[] {
  if (!stableProjects.has(project)) return linearMatches(items, id);
  let projectIndexes = indexesByProject.get(project);
  if (projectIndexes === undefined) {
    projectIndexes = {};
    indexesByProject.set(project, projectIndexes);
  }
  let index = projectIndexes[collection];
  if (index === undefined || index.items !== items || index.length !== items.length) {
    index = buildIndex(items);
    projectIndexes[collection] = index;
  }
  let matches = index.matches.get(id);
  if (matches !== undefined && matches.every((match) =>
    items[match.index] === match.item && match.item.id === id
  )) return matches;
  // A same-length replacement can introduce a new ID or a duplicate.
  index = buildIndex(items);
  projectIndexes[collection] = index;
  matches = index.matches.get(id);
  return matches ?? noMatches;
}

export function projectFirstById<T extends { id: EntityId }>(
  project: Project,
  collection: ProjectDefinitionCollection,
  items: readonly T[],
  id: EntityId,
): T | undefined {
  const matches = matchesFor(project, collection, items, id);
  return matches.length === 0 ? undefined : matches[0]!.item as T;
}

export function projectDefinitionById<T extends { id: EntityId }>(
  project: Project,
  collection: ProjectDefinitionCollection,
  items: readonly T[],
  id: EntityId,
): T | undefined {
  const matches = matchesFor(project, collection, items, id);
  return matches.length === 1 ? matches[0]!.item as T : undefined;
}

/** Look up a project definition without repeatedly scanning its array. */
export function projectById<T extends { id: EntityId }>(
  project: Project,
  collection: ProjectDefinitionCollection,
  items: readonly T[],
  id: EntityId,
  label: string,
): T {
  const matches = matchesFor(project, collection, items, id);
  if (matches.length === 0) throw new Error(`Unknown ${label} "${id}".`);
  if (matches.length > 1) throw new Error(`Ambiguous ${label} "${id}".`);
  return matches[0]!.item as T;
}
