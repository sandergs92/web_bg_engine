import type { EntityId, OtherPlace, Project } from "@web-bg/engine";

import { bounds } from "../../table/geometry.js";
import { EditError } from "../edit.js";
import { replaceById, requireOne } from "./common.js";
import { updateZone } from "./zones.js";

function withoutOtherPlaces(project: Project, zoneId: EntityId): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const next = { ...current };
  delete next.otherPlaces;
  return {
    ...project,
    zoneDefinitions: replaceById(project.zoneDefinitions, zoneId, next),
  };
}

function validateRectangle(project: Project, rectangle: OtherPlace): void {
  if (
    ![rectangle.x, rectangle.y, rectangle.width, rectangle.height].every(Number.isFinite) ||
    rectangle.width <= 0 ||
    rectangle.height <= 0
  ) {
    throw new EditError("That place is too small or has an invalid number.");
  }
  if (
    rectangle.x < 0 ||
    rectangle.y < 0 ||
    rectangle.x + rectangle.width > project.table.width ||
    rectangle.y + rectangle.height > project.table.height
  ) {
    throw new EditError("That place is outside the table.");
  }
}

/** Enable ghosts above a zone, or remove them when they are not wanted. */
export function setOtherPlacesEnabled(
  project: Project,
  zoneId: EntityId,
  enabled: boolean,
  playerCount: number,
): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const count = enabled ? Math.max(0, playerCount - 1) : 0;
  if (count === 0) return withoutOtherPlaces(project, zoneId);
  const box = bounds(current.shape);
  const width = box.width / 2;
  const height = box.height / 2;
  const places = Array.from({ length: count }, (_, index) => ({
    x: box.x + index * (width + 4),
    y: box.y - height - 4,
    width,
    height,
  }));
  for (const place of places) validateRectangle(project, place);
  return updateZone(project, zoneId, { otherPlaces: places });
}

/** Add missing places when the maximum player count grows; never delete stored places. */
export function reconcileOtherPlaces(project: Project, playerCount: number): Project {
  const required = Math.max(0, playerCount - 1);
  let next = project;
  for (const zone of project.zoneDefinitions) {
    const current = zone.otherPlaces;
    if (current === undefined || current.length >= required) continue;
    const box = bounds(zone.shape);
    const width = box.width / 2;
    const height = box.height / 2;
    const missing = Array.from({ length: required - current.length }, (_, offset) => {
      const index = current.length + offset;
      return {
        x: box.x + index * (width + 4),
        y: box.y - height - 4,
        width,
        height,
      };
    });
    for (const place of missing) validateRectangle(project, place);
    next = updateZone(next, zone.id, { otherPlaces: [...current, ...missing] });
  }
  return next;
}

/** Edit one ghost rectangle while retaining the others. */
export function updateOtherPlace(
  project: Project,
  zoneId: EntityId,
  index: number,
  patch: Partial<OtherPlace>,
): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const place = current.otherPlaces?.[index];
  if (place === undefined) throw new EditError("Choose another player's copy.");
  const rectangle = { ...place, ...patch };
  validateRectangle(project, rectangle);
  const places = [...(current.otherPlaces ?? [])];
  places[index] = rectangle;
  return updateZone(project, zoneId, { otherPlaces: places });
}
