import type {
  EntityId,
  Project,
  ZoneAdjacency,
  ZoneDefinition,
  ZoneInstance,
  ZoneShape,
  ZoneType,
} from "@web-bg/engine";

import { EditError } from "../edit.js";
import { newId, replaceById, requireOne, wholeNumber } from "./common.js";

function finitePoint(point: { x: number; y: number }): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function validateShape(shape: ZoneShape): void {
  if (shape.kind === "rectangle") {
    if (![shape.x, shape.y].every(Number.isFinite)) {
      throw new EditError("That number is outside the allowed range.");
    }
    if (
      !Number.isFinite(shape.width) ||
      !Number.isFinite(shape.height) ||
      shape.width <= 0 ||
      shape.height <= 0
    ) {
      throw new EditError("That zone is too small.");
    }
    return;
  }
  if (!Array.isArray(shape.points) || shape.points.length < 3) {
    throw new EditError("A free shape needs at least three points.");
  }
  if (!shape.points.every(finitePoint)) {
    throw new EditError("That number is outside the allowed range.");
  }
  const xs = shape.points.map((point) => point.x);
  const ys = shape.points.map((point) => point.y);
  if (Math.max(...xs) === Math.min(...xs) || Math.max(...ys) === Math.min(...ys)) {
    throw new EditError("That zone is too small.");
  }
}

function copyShape(shape: ZoneShape): ZoneShape {
  validateShape(shape);
  return structuredClone(shape);
}

function layoutZone(zone: ZoneDefinition): ZoneInstance {
  return {
    id: zone.id,
    definitionId: zone.id,
    seatId: null,
    componentIds: [],
  };
}

/** Add a zone definition and its empty template to every table layout. */
export function addZone(project: Project, kind: ZoneType, name: string, shape: ZoneShape): Project {
  if (name.trim().length === 0) throw new EditError("The zone name cannot be empty.");
  const id = newId(project, name);
  const zone: ZoneDefinition = {
    id,
    name,
    type: kind,
    shape: copyShape(shape),
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
    ...(kind === "grid" ? { grid: { rows: 3, columns: 3 } } : {}),
  };
  return {
    ...project,
    zoneDefinitions: [...project.zoneDefinitions, zone],
    layouts: project.layouts.map((layout) => ({
      ...layout,
      zones: [...layout.zones, layoutZone(zone)],
    })),
  };
}

/** Update a zone without changing its ID or its layout memberships. */
export function updateZone(
  project: Project,
  zoneId: EntityId,
  patch: Partial<ZoneDefinition>,
): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  if (patch.id !== undefined && patch.id !== zoneId) {
    throw new EditError("A zone cannot change its internal identity.");
  }
  if (patch.name !== undefined && patch.name.trim().length === 0) {
    throw new EditError("The zone name cannot be empty.");
  }
  const updated: ZoneDefinition = { ...current, ...patch, id: current.id };
  if (updated.shape !== current.shape) updated.shape = copyShape(updated.shape);
  else validateShape(updated.shape);
  return {
    ...project,
    zoneDefinitions: replaceById(project.zoneDefinitions, zoneId, updated),
  };
}

export function setZoneGrid(
  project: Project,
  zoneId: EntityId,
  grid: { rows: number; columns: number } | null,
): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  if (grid !== null) {
    wholeNumber(grid.rows, "The grid row count must be a positive whole number.", 1);
    wholeNumber(grid.columns, "The grid column count must be a positive whole number.", 1);
  }
  if (grid === null) {
    const updated = { ...current };
    delete updated.grid;
    return {
      ...project,
      zoneDefinitions: replaceById(project.zoneDefinitions, zoneId, updated),
    };
  }
  return updateZone(project, zoneId, {
    ...current,
    grid: { rows: grid.rows, columns: grid.columns },
  });
}

export function setZoneShape(project: Project, zoneId: EntityId, shape: ZoneShape): Project {
  return updateZone(project, zoneId, { shape: copyShape(shape) });
}

/** Duplicate a zone as an empty zone in every layout. */
export function duplicateZone(project: Project, zoneId: EntityId): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const id = newId(project, `${current.name} copy`);
  const duplicate: ZoneDefinition = {
    ...structuredClone(current),
    id,
    name: `${current.name} copy`,
    adjacency: current.adjacency.map((adjacency) => ({
      ...adjacency,
      zoneId: id,
      targetZoneId: adjacency.targetZoneId === zoneId ? id : adjacency.targetZoneId,
    })),
  };
  return {
    ...project,
    zoneDefinitions: [...project.zoneDefinitions, duplicate],
    layouts: project.layouts.map((layout) => ({
      ...layout,
      zones: [
        ...layout.zones,
        {
          id,
          definitionId: id,
          seatId: null,
          componentIds: [],
        },
      ],
    })),
  };
}

/** Delete a zone and remove its starting pieces from every layout. */
export function deleteZone(project: Project, zoneId: EntityId): Project {
  requireOne(project.zoneDefinitions, zoneId, "zone");
  const removedZoneIds = new Set<string>([zoneId]);
  for (const layout of project.layouts) {
    for (const zone of layout.zones) {
      if (zone.definitionId === zoneId || zone.id === zoneId) removedZoneIds.add(zone.id);
    }
  }
  const layouts = project.layouts.map((layout) => {
    const removedComponentIds = new Set<string>();
    for (const component of layout.components) {
      if (removedZoneIds.has(component.zoneId)) removedComponentIds.add(component.id);
    }
    for (const zone of layout.zones) {
      if (!removedZoneIds.has(zone.id)) continue;
      for (const id of zone.componentIds) removedComponentIds.add(id);
    }
    return {
      ...layout,
      zones: layout.zones
        .filter((zone) => !removedZoneIds.has(zone.id))
        .map((zone) => ({
          ...zone,
          componentIds: zone.componentIds.filter((id) => !removedComponentIds.has(id)),
        })),
      components: layout.components
        .filter((component) => !removedComponentIds.has(component.id))
        .map((component) => ({
          ...component,
          childZoneIds: component.childZoneIds.filter((id) => !removedZoneIds.has(id)),
        })),
    };
  });
  return {
    ...project,
    zoneDefinitions: project.zoneDefinitions
      .filter((zone) => zone.id !== zoneId)
      .map((zone) => ({
        ...zone,
        adjacency: zone.adjacency.filter(
          (adjacency) =>
            !removedZoneIds.has(adjacency.zoneId) && !removedZoneIds.has(adjacency.targetZoneId),
        ),
      })),
    layouts,
  };
}

function canonicalZoneId(project: Project, id: EntityId): EntityId {
  if (project.zoneDefinitions.some((zone) => zone.id === id)) return id;
  for (const layout of project.layouts) {
    const zone = layout.zones.find((candidate) => candidate.id === id);
    if (zone !== undefined) return zone.definitionId;
  }
  return id;
}

function nextBorderId(used: Set<string>): string {
  let suffix = 1;
  while (used.has(`border-${suffix}`)) suffix += 1;
  const id = `border-${suffix}`;
  used.add(id);
  return id;
}

function border(id: string, zoneId: EntityId, targetZoneId: EntityId): ZoneAdjacency {
  return { id, zoneId, targetZoneId, kind: "zone", derivedValueId: null };
}

/** Replace borders in both directions, retaining unrelated and derived links. */
export function setBorders(
  project: Project,
  zoneId: EntityId,
  targetZoneIds: readonly EntityId[],
): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const sourceId = canonicalZoneId(project, zoneId);
  const layoutZoneIds = new Set(
    project.layouts.flatMap((layout) => layout.zones.map((zone) => zone.id)),
  );
  const definitionIds = new Set(project.zoneDefinitions.map((zone) => zone.id));
  for (const target of targetZoneIds) {
    if (!definitionIds.has(target) && !layoutZoneIds.has(target)) {
      throw new EditError("Choose a zone that exists in this project.");
    }
  }
  const oldTargets = new Set(
    current.adjacency
      .filter((adjacency) => adjacency.kind === "zone")
      .map((adjacency) => canonicalZoneId(project, adjacency.targetZoneId)),
  );
  const newTargets = new Set(targetZoneIds.map((target) => canonicalZoneId(project, target)));
  const affected = new Set([...oldTargets, ...newTargets]);
  for (const zone of project.zoneDefinitions) {
    for (const link of zone.adjacency) {
      if (link.kind !== "zone") continue;
      const from = canonicalZoneId(project, link.zoneId);
      const to = canonicalZoneId(project, link.targetZoneId);
      if (from === sourceId) affected.add(to);
      if (to === sourceId) affected.add(from);
    }
  }
  const definitions = new Map<string, ZoneDefinition>();
  for (const zone of project.zoneDefinitions) {
    const adjacency = zone.adjacency.filter((link) => {
      if (link.kind !== "zone") return true;
      const from = canonicalZoneId(project, link.zoneId);
      const to = canonicalZoneId(project, link.targetZoneId);
      return !((from === sourceId && affected.has(to)) || (to === sourceId && affected.has(from)));
    });
    definitions.set(
      zone.id,
      adjacency.length === zone.adjacency.length ? zone : { ...zone, adjacency },
    );
  }
  const source = definitions.get(sourceId) ?? current;
  const usedSource = new Set(source.adjacency.map((link) => link.id));
  const outgoing = targetZoneIds.map((target) =>
    border(nextBorderId(usedSource), sourceId, target),
  );
  definitions.set(sourceId, {
    ...source,
    adjacency: [...source.adjacency.filter((link) => link.kind === "derived"), ...outgoing],
  });
  for (const targetId of newTargets) {
    if (targetId === sourceId) continue;
    const target = definitions.get(targetId);
    if (target === undefined) continue;
    const used = new Set(target.adjacency.map((link) => link.id));
    const exists = target.adjacency.some(
      (link) => link.kind === "zone" && link.zoneId === targetId && link.targetZoneId === sourceId,
    );
    if (!exists) {
      definitions.set(targetId, {
        ...target,
        adjacency: [...target.adjacency, border(nextBorderId(used), targetId, sourceId)],
      });
    }
  }
  return {
    ...project,
    zoneDefinitions: project.zoneDefinitions.map((zone) => definitions.get(zone.id) ?? zone),
  };
}
