import type { CellAddress, ComponentInstance, EntityId, LayoutDefinition } from "@web-bg/engine";

type LayoutComponentPatch = Partial<Omit<ComponentInstance, "id" | "definitionId">>;

function requireOne<T extends { id: EntityId }>(items: readonly T[], id: EntityId, label: string): T {
  const matches = items.filter((item) => item.id === id);
  if (matches.length !== 1) {
    throw new Error(`${label} "${id}" must match exactly one record.`);
  }
  return matches[0]!;
}

/** Check existing records while allowing one target record to be repaired. */
function assertConsistentMembership(layout: LayoutDefinition, exemptId?: EntityId): void {
  if (new Set(layout.zones.map((zone) => zone.id)).size !== layout.zones.length) {
    throw new Error("Layout zone IDs must be unique.");
  }
  for (const component of layout.components) {
    if (component.id === exemptId) continue;
    const memberships = layout.zones.flatMap((zone) =>
      zone.componentIds.filter((id) => id === component.id).map(() => zone.id),
    );
    if (memberships.length !== 1 || memberships[0] !== component.zoneId) {
      throw new Error(`Component "${component.id}" has inconsistent starting zone membership.`);
    }
  }
  for (const zone of layout.zones) {
    for (const id of zone.componentIds) {
      if (layout.components.filter((component) => component.id === id).length !== 1) {
        throw new Error(`Zone "${zone.id}" references an unknown or ambiguous component "${id}".`);
      }
    }
  }
}

/** Find the first free row-major cell, retaining the grid width of excluded members. */
export function firstEmptyGridCell(
  layout: LayoutDefinition,
  zoneId: EntityId,
  excludeComponentId?: EntityId,
): CellAddress {
  const zones = layout.zones.filter((zone) => zone.id === zoneId);
  if (zones.length !== 1) {
    throw new Error(`Zone "${zoneId}" must match exactly one record.`);
  }
  const zone = zones[0]!;
  const members = layout.components.filter(
    (component) => zone.componentIds.includes(component.id) && component.cell !== null,
  );
  const columnCount = members.reduce(
    (width, component) => Math.max(width, component.cell!.column + 1),
    1,
  );
  if (!Number.isSafeInteger(columnCount) || columnCount < 1) {
    throw new Error(`Zone "${zoneId}" has an invalid grid width.`);
  }
  const occupied = new Set(
    members
      .filter((component) => component.id !== excludeComponentId)
      .map((component) => `${component.cell!.row},${component.cell!.column}`),
  );
  for (let index = 0; ; index += 1) {
    const row = Math.floor(index / columnCount);
    const column = index % columnCount;
    if (!occupied.has(`${row},${column}`)) return { row, column };
  }
}

/** Move an instance and make its zone membership atomic. */
export function moveComponentInLayout(
  layout: LayoutDefinition,
  componentId: EntityId,
  toZoneId: EntityId,
): LayoutDefinition {
  requireOne(layout.components, componentId, "Component");
  requireOne(layout.zones, toZoneId, "Zone");
  assertConsistentMembership(layout, componentId);

  const next = structuredClone(layout);
  for (const zone of next.zones) {
    zone.componentIds = zone.componentIds.filter((id) => id !== componentId);
  }
  next.zones.find((zone) => zone.id === toZoneId)!.componentIds.push(componentId);
  next.components.find((component) => component.id === componentId)!.zoneId = toZoneId;
  return next;
}

/** Append a detached instance and its starting zone membership. */
export function addComponentToLayout(
  layout: LayoutDefinition,
  instance: ComponentInstance,
): LayoutDefinition {
  if (layout.components.some((component) => component.id === instance.id)) {
    throw new Error(`Component "${instance.id}" already exists.`);
  }
  if (layout.zones.some((zone) => zone.componentIds.includes(instance.id))) {
    throw new Error(`Component "${instance.id}" is already listed in a zone.`);
  }
  requireOne(layout.zones, instance.zoneId, "Zone");
  assertConsistentMembership(layout);

  const next = structuredClone(layout);
  next.components.push(structuredClone(instance));
  next.zones.find((zone) => zone.id === instance.zoneId)!.componentIds.push(instance.id);
  return next;
}

/** Remove an instance and every starting zone membership for it. */
export function removeComponentFromLayout(
  layout: LayoutDefinition,
  componentId: EntityId,
): LayoutDefinition {
  requireOne(layout.components, componentId, "Component");
  assertConsistentMembership(layout, componentId);

  const next = structuredClone(layout);
  next.components = next.components.filter((component) => component.id !== componentId);
  for (const zone of next.zones) {
    zone.componentIds = zone.componentIds.filter((id) => id !== componentId);
  }
  return next;
}

/** Patch an instance without changing its identity or splitting zone updates. */
export function updateLayoutComponent(
  layout: LayoutDefinition,
  componentId: EntityId,
  patch: LayoutComponentPatch,
): LayoutDefinition {
  requireOne(layout.components, componentId, "Component");
  if ("id" in patch || "definitionId" in patch) {
    throw new Error("Component ID and definition ID are immutable.");
  }

  const moving = patch.zoneId !== undefined;
  if (!moving) assertConsistentMembership(layout);
  const next = moving
    ? moveComponentInLayout(layout, componentId, patch.zoneId!)
    : structuredClone(layout);
  Object.assign(
    next.components.find((component) => component.id === componentId)!,
    structuredClone(patch),
  );
  return next;
}
