import type {
  ComponentInstance,
  EntityId,
  LayoutDefinition,
  Project,
  Seat,
  ZoneDefinition,
  ZoneInstance,
} from "@web-bg/engine";
import {
  addComponentToLayout,
  firstEmptyGridCell,
  moveComponentInLayout,
  updateLayoutComponent,
} from "./layoutDraft.js";
import { nextComponentInstanceId } from "./layoutEdits.js";

function requireOne<T extends { id: EntityId }>(
  items: readonly T[],
  id: EntityId,
  label: string,
): T {
  const matches = items.filter((item) => item.id === id);
  if (matches.length !== 1) {
    throw new Error(`${label} "${id}" must match exactly one record.`);
  }
  return matches[0]!;
}

function targetZone(
  project: Project,
  layout: LayoutDefinition,
  zoneId: EntityId,
): { zone: ZoneInstance; definition: ZoneDefinition } {
  const zone = requireOne(layout.zones, zoneId, "Zone");
  const definition = requireOne(project.zoneDefinitions, zone.definitionId, "Zone definition");
  return { zone, definition };
}

function firstSeat(seats: readonly Seat[]): EntityId {
  if (seats.length === 0) {
    throw new Error("Per-seat placement requires at least one seat.");
  }
  return seats[0]!.id;
}

/** Create a detached starting instance for a definition dropped onto a zone. */
export function createDroppedInstance(
  project: Project,
  layoutId: EntityId,
  definitionId: EntityId,
  zoneId: EntityId,
  seats: readonly Seat[],
): { layout: LayoutDefinition; instance: ComponentInstance } {
  const layout = requireOne(project.layouts, layoutId, "Layout");
  requireOne(project.componentDefinitions, definitionId, "Component definition");
  const { zone, definition } = targetZone(project, layout, zoneId);
  const instance: ComponentInstance = {
    id: nextComponentInstanceId(project, definitionId),
    definitionId,
    zoneId,
    position: zone.componentIds.length,
    cell: definition.type === "grid" ? firstEmptyGridCell(layout, zoneId) : null,
    state: null,
    owner: definition.perSeat ? firstSeat(seats) : null,
    attributes: [],
    childZoneIds: [],
  };
  return { layout: addComponentToLayout(layout, instance), instance };
}

/** Move an existing starting instance and append it to the target zone. */
export function moveDroppedComponent(
  project: Project,
  layoutId: EntityId,
  componentId: EntityId,
  toZoneId: EntityId,
  seats: readonly Seat[],
): LayoutDefinition {
  const layout = requireOne(project.layouts, layoutId, "Layout");
  const component = requireOne(layout.components, componentId, "Component");
  const { definition } = targetZone(project, layout, toZoneId);
  if (component.zoneId === toZoneId) {
    throw new Error(`Component "${componentId}" is already in zone "${toZoneId}".`);
  }
  const moved = moveComponentInLayout(layout, componentId, toZoneId);
  const movedTarget = requireOne(moved.zones, toZoneId, "Zone");
  const owner = definition.perSeat && component.owner === null
    ? firstSeat(seats)
    : component.owner;
  return updateLayoutComponent(moved, componentId, {
    position: movedTarget.componentIds.length - 1,
    cell: definition.type === "grid"
      ? firstEmptyGridCell(moved, toZoneId, componentId)
      : null,
    owner,
  });
}
