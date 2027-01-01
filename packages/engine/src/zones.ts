import { requireById } from "./lookup.js";
import { isMissingCell } from "./cells.js";
import { NoChangeError } from "./no-change.js";
import { projectById } from "./project-definitions.js";
import { componentAudience, unionAudiences } from "./read-tracker.js";
import type {
  ApplyResult,
  CellAddress,
  ComponentInstance,
  EntityId,
  GameEvent,
  GameState,
  LayoutDefinition,
  Move,
  SeatId,
  ZoneAdjacency,
  ZoneDefinition,
  ZoneInstance,
} from "./types.js";

function findById<T extends { id: EntityId }>(
  items: readonly T[],
  id: EntityId,
): T | undefined {
  return items.find((item) => item.id === id);
}

function selectedLayout(state: GameState): LayoutDefinition | undefined {
  return findById(state.project.layouts, state.layoutId);
}

function requireZoneDefinition(state: GameState, id: EntityId): ZoneDefinition {
  return projectById(
    state.project,
    "zoneDefinitions",
    state.project.zoneDefinitions,
    id,
    "zone definition",
  );
}

/**
 * Resolve the three authored/concrete forms without guessing between them.
 * Concrete IDs win, then layout template IDs, then definition IDs. A
 * per-seat template or definition resolves to all of its concrete copies;
 * move resolution uses the actor to select one copy when appropriate.
 */
type ZoneReferenceKind = "concrete" | "template" | "definition";

interface ZoneReferenceResolution {
  kind: ZoneReferenceKind;
  zones: ZoneInstance[];
  definition: ZoneDefinition;
}

function expandTemplate(
  state: GameState,
  template: ZoneInstance,
  definition: ZoneDefinition,
): ZoneInstance[] {
  if (!definition.perSeat) {
    const zone = state.zones.find(
      (candidate) =>
        candidate.id === template.id &&
        candidate.definitionId === template.definitionId,
    );
    return zone === undefined ? [] : [zone];
  }

  const copies: ZoneInstance[] = [];
  for (const seat of state.seats) {
    const id = `${template.id}::${seat.id}`;
    const zone = state.zones.find(
      (candidate) =>
        candidate.id === id && candidate.definitionId === template.definitionId,
    );
    if (zone !== undefined) {
      copies.push(zone);
    }
  }
  return copies;
}

function resolveZoneReference(
  state: GameState,
  zoneId: EntityId,
): ZoneReferenceResolution | null {
  const concrete = state.zones.filter((zone) => zone.id === zoneId);
  if (concrete.length > 1) {
    throw new Error(`Ambiguous concrete zone "${zoneId}".`);
  }
  if (concrete.length === 1) {
    const zone = concrete[0] as ZoneInstance;
    return {
      kind: "concrete",
      zones: [zone],
      definition: requireZoneDefinition(state, zone.definitionId),
    };
  }

  const layout = selectedLayout(state);
  const templates = (layout?.zones ?? []).filter((zone) => zone.id === zoneId);
  if (templates.length > 1) {
    throw new Error(`Ambiguous layout zone template "${zoneId}".`);
  }
  if (templates.length === 1) {
    const template = templates[0] as ZoneInstance;
    const definition = requireZoneDefinition(state, template.definitionId);
    return {
      kind: "template",
      zones: expandTemplate(state, template, definition),
      definition,
    };
  }

  const definitions = state.project.zoneDefinitions.filter(
    (definition) => definition.id === zoneId,
  );
  if (definitions.length > 1) {
    throw new Error(`Ambiguous zone definition "${zoneId}".`);
  }
  if (definitions.length === 1) {
    const definition = definitions[0] as ZoneDefinition;
    return {
      kind: "definition",
      zones: state.zones.filter((zone) => zone.definitionId === definition.id),
      definition,
    };
  }

  return null;
}

function tryResolveZoneReference(
  state: GameState,
  zoneId: EntityId,
): ZoneReferenceResolution | null {
  try {
    return resolveZoneReference(state, zoneId);
  } catch {
    // Adjacency is a boolean query: unknown or ambiguous references do not
    // get guessed into a link. Other zone queries retain descriptive errors.
    return null;
  }
}

/** Return the definition for a concrete, template, or definition zone ID. */
export function zoneDefinitionFor(
  state: GameState,
  zoneId: EntityId,
): ZoneDefinition {
  const resolution = resolveZoneReference(state, zoneId);
  if (resolution === null) {
    throw new Error(`Unknown zone "${zoneId}".`);
  }
  return resolution.definition;
}

/** Return the concrete zone currently containing a component. */
export function componentZone(
  state: GameState,
  componentId: EntityId,
): ZoneInstance {
  const component = requireById(
    state.components,
    componentId,
    `component`,
  );
  return requireById(state.zones, component.zoneId, `zone for component "${componentId}"`);
}

/** A component's role is the role granted by its current zone definition. */
export function grantedRoleFor(
  state: GameState,
  componentId: EntityId,
): EntityId | null {
  const zone = componentZone(state, componentId);
  return requireZoneDefinition(state, zone.definitionId).roleGranted;
}

function intersectsZones(
  first: readonly ZoneInstance[],
  second: readonly ZoneInstance[],
): boolean {
  return first.some((left) =>
    second.some((right) => left.id === right.id),
  );
}

/**
 * Check authored direct links in both directions. Derived links are deliberately
 * ignored until derived values are implemented; unknown/ambiguous references
 * simply cannot establish adjacency.
 */
export function areDirectlyAdjacent(
  state: GameState,
  firstZoneId: EntityId,
  secondZoneId: EntityId,
): boolean {
  const first = tryResolveZoneReference(state, firstZoneId);
  const second = tryResolveZoneReference(state, secondZoneId);
  if (
    first === null ||
    second === null ||
    first.zones.length === 0 ||
    second.zones.length === 0
  ) {
    return false;
  }

  for (const definition of state.project.zoneDefinitions) {
    for (const adjacency of definition.adjacency) {
      if (adjacency.kind !== "zone") {
        continue;
      }
      const source = tryResolveZoneReference(state, adjacency.zoneId);
      const target = tryResolveZoneReference(state, adjacency.targetZoneId);
      if (
        source === null ||
        target === null ||
        source.zones.length === 0 ||
        target.zones.length === 0
      ) {
        continue;
      }

      const forward =
        intersectsZones(first.zones, source.zones) &&
        intersectsZones(second.zones, target.zones);
      const reverse =
        intersectsZones(first.zones, target.zones) &&
        intersectsZones(second.zones, source.zones);
      if (forward || reverse) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Return concrete zones connected to a concrete zone, in authoritative order.
 * The callback supplies derived-link enablement without importing the derived
 * evaluator into this module.
 */
export function adjacentZoneIds(
  state: GameState,
  zoneId: EntityId,
  isEnabled: (link: ZoneAdjacency) => boolean,
): EntityId[] {
  const zone = requireById(state.zones, zoneId, "concrete zone");
  const adjacent = new Set<EntityId>();

  for (const definition of state.project.zoneDefinitions) {
    for (const link of definition.adjacency) {
      const source = resolveZoneReference(state, link.zoneId);
      const target = resolveZoneReference(state, link.targetZoneId);
      if (source === null || target === null) {
        const missing = source === null ? link.zoneId : link.targetZoneId;
        const known =
          state.project.zoneDefinitions.some((zone) => zone.id === missing) ||
          state.project.layouts.some((layout) =>
            layout.zones.some((zone) => zone.id === missing),
          );
        if (!known) throw new Error(`Unknown zone "${missing}".`);
        continue;
      }
      if (source.zones.length === 0 || target.zones.length === 0) continue;

      const fromSource = source.zones.some((candidate) => candidate.id === zone.id);
      const fromTarget = target.zones.some((candidate) => candidate.id === zone.id);
      if (!fromSource && !fromTarget) continue;
      if (!isEnabled(link)) continue;

      if (fromSource) {
        for (const candidate of target.zones) {
          if (candidate.id !== zone.id) adjacent.add(candidate.id);
        }
      }
      if (fromTarget) {
        for (const candidate of source.zones) {
          if (candidate.id !== zone.id) adjacent.add(candidate.id);
        }
      }
    }
  }

  const result: EntityId[] = [];
  const seen = new Set<EntityId>();
  for (const candidate of state.zones) {
    if (
      candidate.id !== zone.id && adjacent.has(candidate.id) && !seen.has(candidate.id)
    ) {
      seen.add(candidate.id);
      result.push(candidate.id);
    }
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function readPosition(value: unknown): number | null {
  if (value === null) {
    return null;
  }
  if (!isNonNegativeInteger(value)) {
    throw new RangeError("Move position must be null or a non-negative safe integer.");
  }
  return value;
}

function readCell(value: unknown): CellAddress | null {
  if (value === null) {
    return null;
  }
  if (!isRecord(value)) {
    throw new Error("Move cell must be null or a cell address object.");
  }
  if (!isNonNegativeInteger(value.row) || !isNonNegativeInteger(value.column)) {
    throw new RangeError(
      "Move cell row and column must be non-negative safe integers.",
    );
  }
  return { row: value.row, column: value.column };
}

interface MovePlacement {
  componentId: EntityId;
  toZoneId: EntityId;
  position: number | null;
  cell: CellAddress | null;
}

function readMovePlacement(move: Move): MovePlacement {
  if (!isRecord(move.payload)) {
    throw new Error("component.move payload must be a JSON object.");
  }
  for (const field of ["componentId", "toZoneId", "position", "cell"]) {
    if (!Object.prototype.hasOwnProperty.call(move.payload, field)) {
      throw new Error(`component.move payload is missing "${field}".`);
    }
  }
  const componentId = move.payload.componentId;
  const toZoneId = move.payload.toZoneId;
  if (typeof componentId !== "string" || componentId.length === 0) {
    throw new Error("component.move componentId must be a non-empty string.");
  }
  if (typeof toZoneId !== "string" || toZoneId.length === 0) {
    throw new Error("component.move toZoneId must be a non-empty string.");
  }
  return {
    componentId,
    toZoneId,
    position: readPosition(move.payload.position),
    cell: readCell(move.payload.cell),
  };
}

function resolveMoveTarget(
  state: GameState,
  zoneId: EntityId,
  actor: SeatId,
): { zone: ZoneInstance; definition: ZoneDefinition } {
  const resolution = resolveZoneReference(state, zoneId);
  if (resolution === null) {
    throw new Error(`Unknown target zone "${zoneId}".`);
  }

  if (resolution.kind === "concrete") {
    return { zone: resolution.zones[0] as ZoneInstance, definition: resolution.definition };
  }

  const candidates = resolution.zones;
  if (resolution.definition.perSeat) {
    const actorCandidates = candidates.filter((zone) => zone.seatId === actor);
    if (actorCandidates.length === 1) {
      return {
        zone: actorCandidates[0] as ZoneInstance,
        definition: resolution.definition,
      };
    }
    if (actorCandidates.length > 1) {
      throw new Error(
        `Ambiguous per-seat target zone "${zoneId}" for actor "${actor}".`,
      );
    }
    throw new Error(
      `Per-seat target zone "${zoneId}" has no copy for actor "${actor}".`,
    );
  }

  if (candidates.length === 0) {
    throw new Error(`Target zone "${zoneId}" has no concrete zone instance.`);
  }
  if (candidates.length > 1) {
    throw new Error(`Ambiguous target zone "${zoneId}".`);
  }
  return { zone: candidates[0] as ZoneInstance, definition: resolution.definition };
}

function isPerSeatHand(definition: ZoneDefinition): boolean {
  return definition.type === "hand" && definition.perSeat;
}

function assertHandAccess(
  zone: ZoneInstance,
  definition: ZoneDefinition,
  actor: SeatId,
  label: string,
): void {
  if (isPerSeatHand(definition) && zone.seatId !== actor) {
    throw new Error(
      `${label} per-seat hand "${zone.id}" belongs to seat "${zone.seatId ?? "unknown"}", not actor "${actor}".`,
    );
  }
}

function cellsEqual(first: CellAddress | null, second: CellAddress | null): boolean {
  return (
    first !== null &&
    second !== null &&
    first.row === second.row &&
    first.column === second.column
  );
}

/** Find all zones hosted by a component, including indirect host descendants. */
function descendantZoneIds(state: GameState, component: ComponentInstance): EntityId[] {
  const descendants: EntityId[] = [];
  const visitedZones: EntityId[] = [];
  const visitedComponents: EntityId[] = [component.id];

  const visitComponent = (componentId: EntityId): void => {
    const current = findById(state.components, componentId);
    if (current === undefined) {
      return;
    }
    const childZoneIds = [...current.childZoneIds];
    for (const zone of state.zones) {
      const definition = findById(
        state.project.zoneDefinitions,
        zone.definitionId,
      );
      if (
        definition !== undefined &&
        definition.host.kind !== "table" &&
        definition.host.componentId === componentId &&
        !childZoneIds.includes(zone.id)
      ) {
        childZoneIds.push(zone.id);
      }
    }

    for (const childZoneId of childZoneIds) {
      if (visitedZones.includes(childZoneId)) {
        continue;
      }
      visitedZones.push(childZoneId);
      descendants.push(childZoneId);
      const childZone = findById(state.zones, childZoneId);
      if (childZone === undefined) {
        continue;
      }
      const members = [...childZone.componentIds];
      for (const candidate of state.components) {
        if (candidate.zoneId === childZoneId && !members.includes(candidate.id)) {
          members.push(candidate.id);
        }
      }
      for (const memberId of members) {
        if (visitedComponents.includes(memberId)) {
          continue;
        }
        visitedComponents.push(memberId);
        visitComponent(memberId);
      }
    }
  };

  visitComponent(component.id);
  return descendants;
}

function assertValidTargetPlacement(
  definition: ZoneDefinition,
  placement: MovePlacement,
): void {
  if (definition.type === "pool") {
    if (placement.position !== null || placement.cell !== null) {
      throw new Error("Pool moves require null position and cell.");
    }
    return;
  }
  if (definition.type === "grid") {
    if (placement.cell === null) {
      throw new RangeError("Grid moves require a non-null cell address.");
    }
    const grid = definition.grid;
    if (grid !== undefined &&
      (placement.cell.row >= grid.rows || placement.cell.column >= grid.columns)) {
      throw new RangeError(
        `cell ${placement.cell.row},${placement.cell.column} is outside grid "${definition.id}".`,
      );
    }
    if (grid !== undefined && isMissingCell(definition, placement.cell)) {
      throw new RangeError(
        `cell ${placement.cell.row},${placement.cell.column} is missing ` +
          `from grid "${definition.id}".`,
      );
    }
    return;
  }
  if (placement.cell !== null) {
    throw new Error("Non-grid moves require a null cell.");
  }
}

/** Zones with more pieces than this get a table instead of a scan for each piece. */
const membersScanned = 12;

/** A lookup for a loop over the pieces of a zone; errors are those of a scan. */
function zoneMemberLookup(
  state: GameState,
  zone: ZoneInstance,
): (componentId: EntityId) => ComponentInstance {
  if (zone.componentIds.length <= membersScanned) {
    return (componentId) => requireZoneMember(state, zone, componentId);
  }
  const single = new Map<EntityId, ComponentInstance>();
  const repeated = new Set<EntityId>();
  for (const component of state.components) {
    if (single.has(component.id)) repeated.add(component.id);
    single.set(component.id, component);
  }
  return (componentId) => {
    const component = single.get(componentId);
    if (component === undefined || repeated.has(componentId) || component.zoneId !== zone.id) {
      return requireZoneMember(state, zone, componentId);
    }
    return component;
  };
}

function requireZoneMember(
  state: GameState,
  zone: ZoneInstance,
  componentId: EntityId,
): ComponentInstance {
  const component = requireById(state.components, componentId, `component in zone "${zone.id}"`);
  if (component.zoneId !== zone.id) {
    throw new Error(
      `Component "${componentId}" and zone "${zone.id}" disagree about membership.`,
    );
  }
  return component;
}

function cellMembers(
  state: GameState,
  zone: ZoneInstance,
  cell: CellAddress,
  excludedComponentId?: EntityId,
): EntityId[] {
  const members: EntityId[] = [];
  const memberById = zoneMemberLookup(state, zone);
  for (const componentId of zone.componentIds) {
    if (componentId === excludedComponentId) {
      continue;
    }
    const component = memberById(componentId);
    if (component.cell === null) {
      throw new Error(
        `Component "${componentId}" in grid zone "${zone.id}" has no cell address.`,
      );
    }
    if (cellsEqual(component.cell, cell)) {
      members.push(componentId);
    }
  }
  return members;
}

function originalCellPosition(
  state: GameState,
  zone: ZoneInstance,
  component: ComponentInstance,
): number {
  if (component.cell === null) {
    return -1;
  }
  const members = cellMembers(state, zone, component.cell);
  return members.indexOf(component.id);
}

function replaceComponent(
  state: GameState,
  component: ComponentInstance,
  changes: Partial<ComponentInstance>,
): ComponentInstance {
  const index = state.components.findIndex((candidate) => candidate.id === component.id);
  const replacement = { ...component, ...changes };
  state.components[index] = replacement;
  return replacement;
}

function replaceZone(
  state: GameState,
  zone: ZoneInstance,
  changes: Partial<ZoneInstance>,
): ZoneInstance {
  const index = state.zones.findIndex((candidate) => candidate.id === zone.id);
  const replacement = { ...zone, ...changes };
  state.zones[index] = replacement;
  return replacement;
}

/** Reindex an ordered zone from its concrete component ID array. */
function reindexOrderedZone(state: GameState, zone: ZoneInstance): void {
  const memberById = zoneMemberLookup(state, zone);
  zone.componentIds.forEach((componentId, position) => {
    const component = memberById(componentId);
    if (component.position !== position) {
      replaceComponent(state, component, { position });
    }
  });
}

/** Reindex each grid cell independently while retaining deterministic array order. */
function reindexGridZone(state: GameState, zone: ZoneInstance): void {
  const cellCounts = new Map<string, number>();
  const memberById = zoneMemberLookup(state, zone);
  for (const componentId of zone.componentIds) {
    const component = memberById(componentId);
    if (component.cell === null) {
      throw new Error(
        `Component "${componentId}" in grid zone "${zone.id}" has no cell address.`,
      );
    }
    const key = `${component.cell.row},${component.cell.column}`;
    const count = cellCounts.get(key) ?? 0;
    if (component.position !== count) {
      replaceComponent(state, component, { position: count });
    }
    cellCounts.set(key, count + 1);
  }
}

function gridInsertionIndex(
  zone: ZoneInstance,
  members: readonly EntityId[],
  position: number,
): number {
  if (members.length === 0) {
    return zone.componentIds.length;
  }
  if (position === members.length) {
    const last = members[members.length - 1] as EntityId;
    const index = zone.componentIds.indexOf(last);
    if (index < 0) {
      throw new Error(`Grid cell member "${last}" is missing from zone "${zone.id}".`);
    }
    return index + 1;
  }
  const before = members[position] as EntityId;
  const index = zone.componentIds.indexOf(before);
  if (index < 0) {
    throw new Error(`Grid cell member "${before}" is missing from zone "${zone.id}".`);
  }
  return index;
}

function reindexAfterRemoval(state: GameState, zone: ZoneInstance): void {
  const definition = requireZoneDefinition(state, zone.definitionId);
  if (definition.type === "grid") {
    reindexGridZone(state, zone);
  } else if (definition.type !== "pool") {
    reindexOrderedZone(state, zone);
  }
}

function eventPlacement(
  definition: ZoneDefinition,
  component: ComponentInstance,
): { position: number | null; cell: { row: number; column: number } | null } {
  return {
    // Pool order is explicitly not a position; its numeric state field is only
    // a placeholder required by the JSON component contract.
    position: definition.type === "pool" ? null : component.position,
    cell:
      component.cell === null
        ? null
        : { row: component.cell.row, column: component.cell.column },
  };
}

function topVisibleEventVisibility(
  previousState: GameState,
  state: GameState,
  componentId: EntityId,
): { visibility: ZoneDefinition["visibility"]; viewers: SeatId[] } {
  return unionAudiences(
    componentAudience(previousState, componentId),
    componentAudience(state, componentId),
  );
}

function eventVisibility(
  state: GameState,
  sourceZone: ZoneInstance,
  sourceDefinition: ZoneDefinition,
  targetZone: ZoneInstance,
  targetDefinition: ZoneDefinition,
): { visibility: ZoneDefinition["visibility"]; viewers: SeatId[] } {
  if (
    sourceDefinition.visibility === "public" ||
    targetDefinition.visibility === "public"
  ) {
    return { visibility: "public", viewers: [] };
  }

  const viewers: SeatId[] = [];
  let hasOwnerOnlyZone = false;
  for (const [zone, definition] of [
    [sourceZone, sourceDefinition],
    [targetZone, targetDefinition],
  ] as const) {
    if (definition.visibility !== "owner-only") continue;
    hasOwnerOnlyZone = true;
    const owner = zone.seatId ?? definition.owner;
    if (owner !== null && !viewers.includes(owner)) {
      viewers.push(owner);
    }
  }
  if (hasOwnerOnlyZone) return { visibility: "owner-only", viewers };
  return { visibility: "hidden-from-all", viewers: [] };
}

/**
 * Resolve the core component.move transaction. The public apply dispatcher in
 * the next task translates these descriptive errors into move.rejected events.
 */
export function resolveZoneMove(state: GameState, move: Move, authority: "player" | "rules" = "player"): ApplyResult {
  if (!isRecord(move) || move.type !== "component.move") {
    throw new Error(`Unsupported move type "${String((move as Move | null)?.type)}".`);
  }
  if (typeof move.id !== "string" || move.id.length === 0) {
    throw new Error("Move ID must be a non-empty string.");
  }
  if (typeof move.actor !== "string" || (authority === "player" && move.actor.length === 0)) {
    throw new Error("Move actor must be a non-empty seat ID.");
  }
  if (authority === "player" && !state.seats.some((seat) => seat.id === move.actor)) {
    throw new Error(`Unknown move actor seat "${move.actor}".`);
  }
  const placement = readMovePlacement(move);

  const component = requireById(
    state.components,
    placement.componentId,
    `component`,
  );
  const sourceZone = requireById(
    state.zones,
    component.zoneId,
    `source zone for component "${component.id}"`,
  );
  const sourceDefinition = requireZoneDefinition(state, sourceZone.definitionId);
  const target = resolveMoveTarget(state, placement.toZoneId, move.actor);
  const targetZone = target.zone;
  const targetDefinition = target.definition;

  if (authority === "player") assertHandAccess(sourceZone, sourceDefinition, move.actor, "Source");
  if (authority === "player") assertHandAccess(targetZone, targetDefinition, move.actor, "Target");
  assertValidTargetPlacement(targetDefinition, placement);

  const memberships = state.zones.filter((zone) =>
    zone.componentIds.includes(component.id),
  );
  if (
    memberships.length !== 1 ||
    memberships[0]?.id !== sourceZone.id ||
    sourceZone.componentIds.filter((id) => id === component.id).length !== 1
  ) {
    throw new Error(
      `Component "${component.id}" does not have exactly one consistent source zone membership.`,
    );
  }
  if (
    targetZone.id !== sourceZone.id &&
    targetZone.componentIds.includes(component.id)
  ) {
    throw new Error(
      `Component "${component.id}" is already a member of target zone "${targetZone.id}".`,
    );
  }
  if (
    descendantZoneIds(state, component).includes(targetZone.id)
  ) {
    throw new Error(
      `Component "${component.id}" cannot move into its own descendant zone "${targetZone.id}".`,
    );
  }
  if (sourceDefinition.type === "grid" && component.cell === null) {
    throw new Error(
      `Component "${component.id}" in source grid zone "${sourceZone.id}" has no cell address.`,
    );
  }

  // The arrays and any replaced records belong to this resolver result. All
  // other records remain shared with the input state.
  const nextState: GameState = {
    ...state,
    components: [...state.components],
    zones: [...state.zones],
  };
  let nextComponent = requireById(
    nextState.components,
    component.id,
    `component`,
  );
  let nextSource = requireById(
    nextState.zones,
    sourceZone.id,
    `source zone`,
  );
  let nextTarget =
    nextSource.id === targetZone.id
      ? nextSource
      : requireById(nextState.zones, targetZone.id, `target zone`);
  const nextTargetDefinition = requireZoneDefinition(
    nextState,
    nextTarget.definitionId,
  );
  const originalSourceIds = [...nextSource.componentIds];
  const originalIndex = originalSourceIds.indexOf(nextComponent.id);
  const originalCell = nextComponent.cell === null
    ? null
    : { ...nextComponent.cell };
  const originalCellIndex =
    nextSource.id === nextTarget.id &&
    nextTargetDefinition.type === "grid" &&
    cellsEqual(originalCell, placement.cell)
      ? originalCellPosition(nextState, nextSource, nextComponent)
      : -1;

  nextSource = replaceZone(nextState, nextSource, {
    componentIds: nextSource.componentIds.filter((id) => id !== nextComponent.id),
  });
  if (nextSource.id === nextTarget.id) nextTarget = nextSource;

  if (nextTargetDefinition.type === "pool") {
    if (nextSource.id === nextTarget.id) {
      throw new NoChangeError(`Component "${component.id}" is already in pool "${nextTarget.id}".`);
    }
    nextTarget = replaceZone(nextState, nextTarget, {
      componentIds: [...nextTarget.componentIds, nextComponent.id],
    });
    if (nextSource.id === nextTarget.id) nextSource = nextTarget;
    nextComponent = replaceComponent(nextState, nextComponent, {
      zoneId: nextTarget.id,
      cell: null,
      position: 0,
    });
    reindexAfterRemoval(nextState, nextSource);
  } else if (nextTargetDefinition.type === "grid") {
    const cell = placement.cell;
    if (cell === null) {
      throw new RangeError("Grid moves require a non-null cell address.");
    }
    const members = cellMembers(
      nextState,
      nextTarget,
      cell,
      nextSource.id === nextTarget.id ? nextComponent.id : undefined,
    );
    if (placement.position !== null && placement.position > members.length) {
      throw new RangeError(
        `Grid position ${placement.position} is outside insertion bounds 0..${members.length}.`,
      );
    }
    const finalPosition = placement.position ?? members.length;
    if (
      nextSource.id === nextTarget.id &&
      cellsEqual(originalCell, cell) &&
      finalPosition === originalCellIndex
    ) {
      throw new NoChangeError(`Component "${component.id}" is already at the requested grid position.`);
    }
    const insertionIndex = gridInsertionIndex(
      nextTarget,
      members,
      finalPosition,
    );
    const componentIds = [...nextTarget.componentIds];
    componentIds.splice(insertionIndex, 0, nextComponent.id);
    nextTarget = replaceZone(nextState, nextTarget, { componentIds });
    if (nextSource.id === nextTarget.id) nextSource = nextTarget;
    nextComponent = replaceComponent(nextState, nextComponent, {
      zoneId: nextTarget.id,
      cell: { row: cell.row, column: cell.column },
    });
    reindexGridZone(nextState, nextTarget);
    if (nextSource.id !== nextTarget.id) {
      reindexAfterRemoval(nextState, nextSource);
    }
  } else {
    const maxPosition = nextTarget.componentIds.length;
    if (placement.position !== null && placement.position > maxPosition) {
      throw new RangeError(
        `Position ${placement.position} is outside insertion bounds 0..${maxPosition}.`,
      );
    }
    const finalPosition = placement.position ?? maxPosition;
    if (
      nextSource.id === nextTarget.id &&
      finalPosition === originalIndex
    ) {
      throw new NoChangeError(`Component "${component.id}" is already at the requested position.`);
    }
    const componentIds = [...nextTarget.componentIds];
    componentIds.splice(finalPosition, 0, nextComponent.id);
    nextTarget = replaceZone(nextState, nextTarget, { componentIds });
    if (nextSource.id === nextTarget.id) nextSource = nextTarget;
    nextComponent = replaceComponent(nextState, nextComponent, {
      zoneId: nextTarget.id,
      cell: null,
    });
    reindexOrderedZone(nextState, nextTarget);
    if (nextSource.id !== nextTarget.id) {
      reindexAfterRemoval(nextState, nextSource);
    }
  }

  nextComponent = requireById(nextState.components, component.id, `component`);
  nextSource = requireById(nextState.zones, sourceZone.id, `source zone`);
  nextTarget = nextSource.id === targetZone.id
    ? nextSource
    : requireById(nextState.zones, targetZone.id, `target zone`);

  const visibility = sourceDefinition.topVisible === true ||
    targetDefinition.topVisible === true
    ? topVisibleEventVisibility(state, nextState, nextComponent.id)
    : eventVisibility(
        nextState,
        nextSource,
        sourceDefinition,
        nextTarget,
        nextTargetDefinition,
      );
  const eventPlacementValue = eventPlacement(
    nextTargetDefinition,
    nextComponent,
  );
  const event: GameEvent = {
    sequence: state.sequence.nextEventSequence,
    actor:
      authority === "rules" && !state.seats.some((seat) => seat.id === move.actor)
        ? null
        : move.actor,
    type: "component.moved",
    cause: {
      moveId: move.id,
      clauseId: null,
      effectId: null,
      parentSequence: null,
    },
    payload: {
      componentId: component.id,
      fromZoneId: sourceZone.id,
      toZoneId: targetZone.id,
      position: eventPlacementValue.position,
      cell: eventPlacementValue.cell,
    },
    visibility: visibility.visibility,
    viewers: visibility.viewers,
  };
  nextState.sequence = {
    nextEventSequence: state.sequence.nextEventSequence + 1,
    nextMoveSequence: state.sequence.nextMoveSequence + 1,
  };

  return { state: nextState, events: [event] };
}
