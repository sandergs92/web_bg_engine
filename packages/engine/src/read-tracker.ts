import { componentsWithId } from "./component-index.js";
import { projectDefinitionById } from "./project-definitions.js";
import type {
  EntityId,
  EventAudience,
  GameState,
  SeatId,
  ZoneDefinition,
  ZoneInstance,
} from "./types.js";

export interface ReadTracker {
  zone(zoneId: EntityId): void;
  event(event: EventAudience): void;
  /** The value depends on how many events there are, not only on who sees them. */
  eventCount?(): void;
}

/** Collect reads while optionally forwarding them to an enclosing evaluation. */
export class CollectedReads implements ReadTracker {
  zones = new Set<EntityId>();
  events: EventAudience[] = [];
  eventDependent = false;

  constructor(private readonly parent?: ReadTracker) {}

  zone(zoneId: EntityId): void {
    this.zones.add(zoneId);
    this.parent?.zone(zoneId);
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
    return { visibility: "hidden-from-all", viewers: [] };
  }
  if (first.visibility === "public") return second;
  if (second.visibility === "public") return first;
  const viewers = first.viewers.filter((viewer) => second.viewers.includes(viewer));
  return viewers.length === 0
    ? { visibility: "hidden-from-all", viewers: [] }
    : { visibility: "owner-only", viewers };
}

export function readsVisibleTo(
  state: GameState,
  reads: CollectedReads,
  player: SeatId,
): boolean {
  for (const zoneId of reads.zones) {
    if (!zoneVisibleById(state, zoneId, player)) return false;
  }
  return reads.events.every((event) =>
    event.visibility === "public" ||
    (event.visibility === "owner-only" && event.viewers.includes(player))
  );
}

export function readsPublic(state: GameState, reads: CollectedReads): boolean {
  for (const zoneId of reads.zones) {
    if (!zonePublicById(state, zoneId)) return false;
  }
  return reads.events.every((event) => event.visibility === "public");
}

/** Who may see something that depends on these reads. */
export function audienceFor(state: GameState, reads: CollectedReads): EventAudience {
  if (readsPublic(state, reads)) return { visibility: "public", viewers: [] };
  const viewers = state.seats
    .filter((seat) => readsVisibleTo(state, reads, seat.id))
    .map((seat) => seat.id);
  return viewers.length === 0
    ? { visibility: "hidden-from-all", viewers: [] }
    : { visibility: "owner-only", viewers };
}

export function reportComponentReads(
  state: GameState,
  componentId: EntityId | null | undefined,
  reads: ReadTracker | undefined,
): void {
  if (reads === undefined || componentId == null) return;
  for (const component of componentsWithId(state.components, componentId)) {
    reads.zone(component.zoneId);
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
