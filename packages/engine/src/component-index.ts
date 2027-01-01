import { requireById } from "./lookup.js";
import type {
  CellAddress,
  ComponentInstance,
  EntityId,
  GameState,
  JsonValue,
  ZoneInstance,
} from "./types.js";

interface IndexedComponent {
  component: ComponentInstance;
  index: number;
}

/** So many questions about one list of pieces are answered before it gets an index. */
const questionsBeforeIndex = 32;

interface ComponentIndex {
  length: number;
  matches: Map<EntityId, readonly IndexedComponent[]>;
}

interface GridIndex {
  componentIds: readonly EntityId[];
  length: number;
  componentLength: number;
  byCell: Map<JsonValue, Map<JsonValue, EntityId[]>>;
}

const componentIndexes = new WeakMap<readonly ComponentInstance[], ComponentIndex>();
const questions = new WeakMap<readonly ComponentInstance[], number>();
const gridIndexes = new WeakMap<
  readonly ComponentInstance[],
  WeakMap<ZoneInstance, GridIndex>
>();
let enabled = true;

/** Internal test switch; the public engine entry point does not export it. */
export function setComponentIndexEnabled(value: boolean): void {
  enabled = value;
}

function buildComponentIndex(
  components: readonly ComponentInstance[],
): ComponentIndex {
  const matches = new Map<EntityId, IndexedComponent[]>();
  components.forEach((component, index) => {
    const found = matches.get(component.id);
    const match = { component, index };
    if (found === undefined) matches.set(component.id, [match]);
    else found.push(match);
  });
  return { length: components.length, matches };
}

function componentIndex(
  components: readonly ComponentInstance[],
): ComponentIndex {
  let index = componentIndexes.get(components);
  if (index === undefined || index.length !== components.length) {
    index = buildComponentIndex(components);
    componentIndexes.set(components, index);
  }
  return index;
}

const noMatches: readonly IndexedComponent[] = [];

function componentMatches(
  components: readonly ComponentInstance[],
  id: EntityId,
): readonly IndexedComponent[] {
  let index = componentIndex(components);
  let matches = index.matches.get(id);
  if (matches !== undefined && matches.some((match) =>
    components[match.index] !== match.component
  )) {
    // Also handle a same-length replacement in a mutable test fixture.
    index = buildComponentIndex(components);
    componentIndexes.set(components, index);
    matches = index.matches.get(id);
  }
  return matches ?? noMatches;
}

/** All pieces with an ID, normally one; an unknown ID gives none. */
export function componentsWithId(
  components: readonly ComponentInstance[],
  id: EntityId,
): readonly ComponentInstance[] {
  if (enabled && componentIndexes.has(components)) {
    return componentMatches(components, id).map((match) => match.component);
  }
  return components.filter((component) => component.id === id);
}

/** Indexed lookup for the repeated visibility checks of a published state. */
export function componentsWithIdIndexed(
  components: readonly ComponentInstance[],
  id: EntityId,
): readonly ComponentInstance[] {
  if (enabled) return componentMatches(components, id).map((match) => match.component);
  return components.filter((component) => component.id === id);
}

/** Look up a component while retaining the old unknown/ambiguous diagnostics. */
export function componentById(
  components: readonly ComponentInstance[],
  id: EntityId,
  label: string,
): ComponentInstance {
  if (!enabled) return requireById(components, id, label);
  if (!componentIndexes.has(components)) {
    const asked = (questions.get(components) ?? 0) + 1;
    if (asked <= questionsBeforeIndex) {
      questions.set(components, asked);
      return requireById(components, id, label);
    }
  }
  const matches = componentMatches(components, id);
  if (matches.length === 0) throw new Error(`Unknown ${label} "${id}".`);
  if (matches.length > 1) throw new Error(`Ambiguous ${label} "${id}".`);
  return matches[0]!.component;
}

function addToCell(
  index: GridIndex,
  cell: CellAddress,
  id: EntityId,
): void {
  let columns = index.byCell.get(cell.row);
  if (columns === undefined) {
    columns = new Map();
    index.byCell.set(cell.row, columns);
  }
  const ids = columns.get(cell.column);
  if (ids === undefined) columns.set(cell.column, [id]);
  else ids.push(id);
}

function buildGridIndex(
  state: GameState,
  zone: ZoneInstance,
  reportRead: ((zoneId: EntityId) => void) | undefined,
): GridIndex {
  const index: GridIndex = {
    componentIds: zone.componentIds,
    length: zone.componentIds.length,
    componentLength: state.components.length,
    byCell: new Map(),
  };
  for (const id of zone.componentIds) {
    const component = componentById(
      state.components,
      id,
      `component in grid zone "${zone.id}"`,
    );
    reportRead?.(component.zoneId);
    if (component.zoneId !== zone.id) {
      throw new Error(`Component "${id}" does not belong to zone "${zone.id}".`);
    }
    if (component.cell === null) {
      throw new Error(`Component "${id}" in grid zone "${zone.id}" has no cell.`);
    }
    addToCell(index, component.cell, id);
  }
  return index;
}

function gridIndex(
  state: GameState,
  zone: ZoneInstance,
  reportRead: ((zoneId: EntityId) => void) | undefined,
): GridIndex {
  let byZone = gridIndexes.get(state.components);
  if (byZone === undefined) {
    byZone = new WeakMap();
    gridIndexes.set(state.components, byZone);
  }
  let index = byZone.get(zone);
  if (
    index === undefined || index.componentIds !== zone.componentIds ||
    index.length !== zone.componentIds.length ||
    index.componentLength !== state.components.length
  ) {
    index = buildGridIndex(state, zone, reportRead);
    byZone.set(zone, index);
  } else if (zone.componentIds.length > 0) {
    // Every piece in a valid index stands in this zone, so one report says it all.
    reportRead?.(zone.id);
  }
  return index;
}

function linearCellComponents(
  state: GameState,
  zone: ZoneInstance,
  cell: CellAddress,
  reportRead: ((zoneId: EntityId) => void) | undefined,
): EntityId[] {
  const result: EntityId[] = [];
  for (const id of zone.componentIds) {
    const component = requireById(
      state.components,
      id,
      `component in grid zone "${zone.id}"`,
    );
    reportRead?.(component.zoneId);
    if (component.zoneId !== zone.id) {
      throw new Error(`Component "${id}" does not belong to zone "${zone.id}".`);
    }
    if (component.cell === null) {
      throw new Error(`Component "${id}" in grid zone "${zone.id}" has no cell.`);
    }
    if (component.cell.row === cell.row && component.cell.column === cell.column) {
      result.push(id);
    }
  }
  return result;
}

/** Return IDs in zone order, with the same validation and read reporting as a scan. */
export function cellComponentsInZone(
  state: GameState,
  zone: ZoneInstance,
  cell: CellAddress,
  reportRead?: (zoneId: EntityId) => void,
): EntityId[] {
  if (!enabled) return linearCellComponents(state, zone, cell, reportRead);
  const index = gridIndex(state, zone, reportRead);
  return [...(index.byCell.get(cell.row)?.get(cell.column) ?? [])];
}
