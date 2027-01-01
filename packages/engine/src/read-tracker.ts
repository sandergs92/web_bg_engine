import { componentsWithId, componentsWithIdIndexed } from "./component-index.js";
import {
  projectDefinitionById,
  projectHasTopVisible,
  projectIsStable,
} from "./project-definitions.js";
import type {
  ComponentRead,
  EntityId,
  EventAudience,
  GameState,
  ModifierInstance,
  Project,
  SeatId,
  ZoneDefinition,
  ZoneInstance,
} from "./types.js";

export function readsUseTopVisible(state: GameState, reads: ReadTracker): boolean {
  if (reads instanceof CollectedReads) {
    if (reads.topVisibleProject === state.project &&
      reads.topVisibleStable === true && reads.topVisible !== undefined) {
      return reads.topVisible;
    }
    if (!projectIsStable(state.project)) return projectHasTopVisible(state.project);
    reads.topVisibleProject = state.project;
    reads.topVisibleStable = true;
    reads.topVisible = projectHasTopVisible(state.project);
    return reads.topVisible;
  }
  return projectHasTopVisible(state.project);
}

export interface ReadTracker {
  zone(zoneId: EntityId): void;
  component?(read: ComponentRead): void;
  event(event: EventAudience): void;
  /** The value depends on how many events there are, not only on who sees them. */
  eventCount?(): void;
}

function copyAudience(audience: EventAudience): EventAudience {
  return { visibility: audience.visibility, viewers: [...audience.viewers] };
}

function hiddenAudience(): EventAudience {
  return { visibility: "hidden-from-all", viewers: [] };
}

function publicAudience(): EventAudience {
  return { visibility: "public", viewers: [] };
}

export function audienceAllows(audience: EventAudience, player: SeatId): boolean {
  return audience.visibility === "public" ||
    (audience.visibility === "owner-only" && audience.viewers.includes(player));
}

/** The union of two audiences: knowledge from either side is enough. */
export function unionAudiences(
  first: EventAudience,
  second: EventAudience,
): EventAudience {
  if (first.visibility === "public" || second.visibility === "public") {
    return publicAudience();
  }
  const viewers = [...new Set([...first.viewers, ...second.viewers])];
  return viewers.length === 0
    ? hiddenAudience()
    : { visibility: "owner-only", viewers };
}

/** Collect reads while optionally forwarding them to an enclosing evaluation. */
export class CollectedReads implements ReadTracker {
  /** All zones touched, retained for old records and diagnostics. */
  zones = new Set<EntityId>();
  /** Reads of a whole zone, rather than of one component in it. */
  directZones?: Set<EntityId>;
  /** Component reads, including the audience at the time of each read. */
  components?: Map<string, ComponentRead>;
  topVisibleProject?: Project;
  topVisibleStable?: boolean;
  topVisible?: boolean;
  events: EventAudience[] = [];
  eventDependent = false;

  constructor(private readonly parent?: ReadTracker) {}

  zone(zoneId: EntityId): void {
    this.zones.add(zoneId);
    if (this.directZones !== undefined) this.directZones.add(zoneId);
    this.parent?.zone(zoneId);
  }

  component(read: ComponentRead): void {
    const key = JSON.stringify([
      read.zoneId,
      read.componentId,
      read.audience.visibility,
      read.audience.viewers,
    ]);
    const components = this.components ??= new Map<string, ComponentRead>();
    this.directZones ??= new Set(this.zones);
    if (!components.has(key)) {
      components.set(key, {
        componentId: read.componentId,
        zoneId: read.zoneId,
        audience: copyAudience(read.audience),
      });
    }
    this.zones.add(read.zoneId);
    if (this.parent?.component !== undefined) this.parent.component(read);
    else this.parent?.zone(read.zoneId);
  }

  componentReadList(): ComponentRead[] {
    return this.components === undefined ? [] : [...this.components.values()];
  }

  event(event: EventAudience): void {
    // Keep only who may see it, never the payload.
    this.events.push({ visibility: event.visibility, viewers: [...event.viewers] });
    this.parent?.event(event);
  }

  eventCount(): void {
    this.eventDependent = true;
    this.parent?.eventCount?.();
  }
}

function definitionFor(
  state: GameState,
  zone: ZoneInstance,
): ZoneDefinition | undefined {
  return projectDefinitionById(
    state.project,
    "zoneDefinitions",
    state.project.zoneDefinitions,
    zone.definitionId,
  );
}

export function isVisible(
  state: GameState,
  zone: ZoneInstance,
  player: SeatId,
): boolean {
  const definition = definitionFor(state, zone);
  if (definition === undefined) return false;
  if (definition.visibility === "public") return true;
  if (definition.visibility !== "owner-only") return false;
  return (zone.seatId ?? definition.owner) === player;
}

function zoneAudience(
  zone: ZoneInstance,
  definition: ZoneDefinition,
): EventAudience {
  if (definition.visibility === "public") return publicAudience();
  if (definition.visibility === "hidden-from-all") return hiddenAudience();
  const owner = zone.seatId ?? definition.owner;
  return owner === null
    ? hiddenAudience()
    : { visibility: "owner-only", viewers: [owner] };
}

function topShowsFront(
  state: GameState,
  componentId: EntityId,
): boolean {
  const component = componentsWithIdIndexed(state.components, componentId)[0];
  if (component === undefined) return false;
  const definition = projectDefinitionById(
    state.project,
    "componentDefinitions",
    state.project.componentDefinitions,
    component.definitionId,
  );
  if (definition === undefined) return false;
  if (component.state === null) return true;
  if (definition.type === "die" && definition.appearance?.kind === "die") {
    return definition.appearance.faces.some((face) => face.id === component.state);
  }
  const stateDefinition = definition.states.find((candidate) =>
    candidate.id === component.state
  );
  return stateDefinition !== undefined && stateDefinition.side !== "back";
}

/** Who may see one component, including an open top of a stack. */
export function componentAudience(
  state: GameState,
  componentId: EntityId,
): EventAudience {
  const matches = componentsWithId(state.components, componentId);
  if (matches.length !== 1) return hiddenAudience();
  const component = matches[0]!;
  const memberships = state.zones.filter((zone) =>
    zone.id === component.zoneId && zone.componentIds.includes(componentId)
  );
  if (memberships.length !== 1) return hiddenAudience();
  const zone = memberships[0]!;
  const definition = definitionFor(state, zone);
  if (definition === undefined) return hiddenAudience();
  if (definition.visibility === "public") return publicAudience();
  const isOpenTop = definition.topVisible === true &&
    definition.type === "stack" &&
    zone.componentIds.at(-1) === componentId &&
    topShowsFront(state, componentId);
  return isOpenTop ? publicAudience() : zoneAudience(zone, definition);
}

export function componentVisibleTo(
  state: GameState,
  componentId: EntityId,
  player: SeatId,
): boolean {
  return audienceAllows(componentAudience(state, componentId), player);
}

function zoneVisibleById(
  state: GameState,
  zoneId: EntityId,
  player: SeatId,
): boolean {
  const zones = state.zones.filter((zone) => zone.id === zoneId);
  return zones.length === 1 && isVisible(state, zones[0]!, player);
}

function zonePublicById(state: GameState, zoneId: EntityId): boolean {
  const zones = state.zones.filter((zone) => zone.id === zoneId);
  if (zones.length !== 1) return false;
  return definitionFor(state, zones[0]!)?.visibility === "public";
}

/** Restrict an event to the viewers who can see both audiences. */
export function combineAudiences(
  first: EventAudience | undefined,
  second: EventAudience | undefined,
): EventAudience | undefined {
  if (first === undefined) return second;
  if (second === undefined) return first;
  if (first.visibility === "hidden-from-all" || second.visibility === "hidden-from-all") {
    return hiddenAudience();
  }
  if (first.visibility === "public") return second;
  if (second.visibility === "public") return first;
  const viewers = first.viewers.filter((viewer) => second.viewers.includes(viewer));
  return viewers.length === 0
    ? hiddenAudience()
    : { visibility: "owner-only", viewers };
}

export function readsVisibleTo(
  state: GameState,
  reads: CollectedReads,
  player: SeatId,
): boolean {
  for (const zoneId of reads.directZones ?? reads.zones) {
    if (!zoneVisibleById(state, zoneId, player)) return false;
  }
  for (const read of reads.componentReadList()) {
    if (!audienceAllows(read.audience, player)) return false;
    if (!componentVisibleTo(state, read.componentId, player)) return false;
  }
  return reads.events.every((event) =>
    event.visibility === "public" ||
    (event.visibility === "owner-only" && event.viewers.includes(player))
  );
}

export function readsPublic(state: GameState, reads: CollectedReads): boolean {
  for (const zoneId of reads.directZones ?? reads.zones) {
    if (!zonePublicById(state, zoneId)) return false;
  }
  for (const read of reads.componentReadList()) {
    if (read.audience.visibility !== "public") return false;
    if (componentAudience(state, read.componentId).visibility !== "public") return false;
  }
  return reads.events.every((event) => event.visibility === "public");
}

/** Who may see something that depends on these reads. */
export function audienceFor(state: GameState, reads: CollectedReads): EventAudience {
  if (readsPublic(state, reads)) return publicAudience();
  const viewers = state.seats
    .filter((seat) => readsVisibleTo(state, reads, seat.id))
    .map((seat) => seat.id);
  return viewers.length === 0
    ? hiddenAudience()
    : { visibility: "owner-only", viewers };
}

export function reportComponentReads(
  state: GameState,
  componentId: EntityId | null | undefined,
  reads: ReadTracker | undefined,
): void {
  if (reads === undefined || componentId == null) return;
  if (!readsUseTopVisible(state, reads)) {
    for (const component of componentsWithId(state.components, componentId)) {
      reads.zone(component.zoneId);
    }
    return;
  }
  for (const component of componentsWithId(state.components, componentId)) {
    const zone = state.zones.find((candidate) =>
      candidate.id === component.zoneId && candidate.componentIds.includes(component.id)
    );
    const definition = zone === undefined ? undefined : definitionFor(state, zone);
    if (definition?.topVisible !== true) {
      reads.zone(component.zoneId);
      continue;
    }
    const read: ComponentRead = {
      componentId: component.id,
      zoneId: component.zoneId,
      audience: componentAudience(state, component.id),
    };
    if (reads.component !== undefined) reads.component(read);
    else reads.zone(component.zoneId);
  }
}

export function reportZoneRead(
  state: GameState,
  zoneId: EntityId,
  reads: ReadTracker | undefined,
): void {
  if (reads !== undefined && state.zones.some((zone) => zone.id === zoneId)) {
    reads.zone(zoneId);
  }
}

/** Replay the persisted reads of a modifier without losing component distinctions. */
export function reportModifierReads(
  state: GameState,
  modifier: Pick<
    ModifierInstance,
    "sourceId" | "readZoneIds" | "readDirectZoneIds" | "readComponents" | "readAudiences"
  >,
  reads: ReadTracker | undefined,
): void {
  if (reads === undefined) return;
  const directZoneIds = modifier.readDirectZoneIds;
  const componentReads = modifier.readComponents;
  if (directZoneIds !== undefined && componentReads !== undefined) {
    for (const zoneId of directZoneIds) reads.zone(zoneId);
    for (const read of componentReads) {
      if (reads.component !== undefined) reads.component(read);
      else reads.zone(read.zoneId);
    }
  } else if (modifier.readZoneIds !== undefined) {
    for (const zoneId of modifier.readZoneIds) reads.zone(zoneId);
  } else {
    reportComponentReads(state, modifier.sourceId, reads);
  }
  for (const audience of modifier.readAudiences ?? []) reads.event(audience);
}

/** Report component and concrete-zone IDs anywhere in a literal move payload. */
export function reportMovePayloadReads(
  state: GameState,
  payload: unknown,
  reads: ReadTracker | undefined,
): void {
  if (reads === undefined) return;
  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      reportComponentReads(state, value, reads);
      reportZoneRead(state, value, reads);
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item);
    } else if (typeof value === "object" && value !== null) {
      for (const item of Object.values(value)) visit(item);
    }
  };
  visit(payload);
}

/** Whether a JSON value names a component that this seat cannot see. */
export function containsHiddenComponent(
  state: GameState,
  value: unknown,
  player: SeatId,
  cache?: Map<string, boolean>,
): boolean {
  if (typeof value === "string") {
    if (cache?.has(value) === true) return cache.get(value)!;
    const hidden = componentsWithId(state.components, value).length > 0 &&
      !componentVisibleTo(state, value, player);
    cache?.set(value, hidden);
    return hidden;
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsHiddenComponent(state, item, player, cache));
  }
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).some(([key, item]) =>
      containsHiddenComponent(state, key, player, cache) ||
      containsHiddenComponent(state, item, player, cache)
    );
  }
  return false;
}

/** Whether a generated core-action move names no hidden component. */
export function moveVisibleTo(
  state: GameState,
  move: { payload: unknown; select?: { of: unknown } },
  player: SeatId,
  cache?: Map<string, boolean>,
): boolean {
  return !containsHiddenComponent(state, move.payload, player, cache) &&
    !containsHiddenComponent(state, move.select?.of, player, cache);
}
