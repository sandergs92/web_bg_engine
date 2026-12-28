import type {
  CellAddress,
  EntityId,
  LayoutDefinition,
  Project,
  SeatId,
  ZoneDefinition,
} from "@web-bg/engine";

import { EditError } from "../edit.js";
import { requireOne, wholeNumber } from "./common.js";
import { movePlaced, placePiece, removePlaced } from "./placing.js";

/** Where a piece goes. Without a cell a grid gives the first free one. */
export interface Place {
  zoneId: EntityId;
  cell?: CellAddress | null;
  /** Whose copy of a per-player zone. Null clears a shared owner; omission preserves it. */
  player?: SeatId | null;
}

const FIRST_PLAYER = "s1";

function layoutOf(project: Project, layoutId: EntityId): LayoutDefinition {
  return requireOne(project.layouts, layoutId, "table layout");
}

function withLayout(project: Project, layout: LayoutDefinition): Project {
  return {
    ...project,
    layouts: project.layouts.map((candidate) => (candidate.id === layout.id ? layout : candidate)),
  };
}

function definitionOf(
  project: Project,
  layout: LayoutDefinition,
  zoneId: EntityId,
): ZoneDefinition {
  const zone = requireOne(layout.zones, zoneId, "zone");
  return requireOne(project.zoneDefinitions, zone.definitionId, "zone");
}

/** The first free cell row by row, or null when the zone has no cells. */
export function freeCell(
  project: Project,
  layout: LayoutDefinition,
  zoneId: EntityId,
  player: SeatId | null,
  movingId?: EntityId,
): CellAddress | null {
  const definition = definitionOf(project, layout, zoneId);
  if (definition.type !== "grid") return null;
  const members = layout.components.filter(
    (component) =>
      component.zoneId === zoneId &&
      component.id !== movingId &&
      component.cell !== null &&
      (!definition.perSeat || component.owner === player),
  );
  const taken = new Set(members.map(({ cell }) => `${cell!.row},${cell!.column}`));
  const width = Math.max(1, ...members.map(({ cell }) => cell!.column + 1));
  // A grid without a set size grows downwards, so it always has room.
  const columns = definition.grid?.columns ?? width;
  const rows = definition.grid?.rows ?? members.length + 1;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (!taken.has(`${row},${column}`)) return { row, column };
    }
  }
  throw new EditError(`“${definition.name}” has no free cell left.`);
}

function ownerIn(definition: ZoneDefinition, place: Place, current: SeatId | null): SeatId | null {
  if (!definition.perSeat) return place.player === undefined ? current : place.player;
  return place.player ?? current ?? FIRST_PLAYER;
}

export function placeOnTable(
  project: Project,
  layoutId: EntityId,
  pieceId: EntityId,
  place: Place,
): Project {
  requireOne(project.componentDefinitions, pieceId, "piece");
  const layout = layoutOf(project, layoutId);
  const definition = definitionOf(project, layout, place.zoneId);
  const owner = ownerIn(definition, place, null);
  const cell =
    definition.type === "grid"
      ? (place.cell ?? freeCell(project, layout, place.zoneId, owner))
      : null;
  return withLayout(project, placePiece(layout, pieceId, place.zoneId, cell, owner));
}

export function moveOnTable(
  project: Project,
  layoutId: EntityId,
  placedId: EntityId,
  place: Place,
): Project {
  const layout = layoutOf(project, layoutId);
  const current = requireOne(layout.components, placedId, "placed piece");
  const definition = definitionOf(project, layout, place.zoneId);
  const owner = ownerIn(definition, place, current.owner);
  const cell =
    definition.type === "grid"
      ? (place.cell ?? freeCell(project, layout, place.zoneId, owner, placedId))
      : null;
  return withLayout(project, movePlaced(layout, placedId, place.zoneId, cell, owner));
}

export function removeFromTable(project: Project, layoutId: EntityId, placedId: EntityId): Project {
  return withLayout(project, removePlaced(layoutOf(project, layoutId), placedId));
}

/**
 * Set how many copies start on the table. New ones join the others; the first
 * ones go to `place`, or to the first zone of the layout.
 */
export function setCopiesOnTable(
  project: Project,
  layoutId: EntityId,
  pieceId: EntityId,
  count: number,
  place?: Place,
): Project {
  wholeNumber(count, "The number of copies must be a whole number.");
  let next = project;
  const copies = () =>
    layoutOf(next, layoutId).components.filter((component) => component.definitionId === pieceId);
  while (copies().length > count) next = removeFromTable(next, layoutId, copies().at(-1)!.id);
  while (copies().length < count) {
    const last = copies().at(-1);
    const firstZone = layoutOf(next, layoutId).zones[0];
    const target: Place | undefined =
      place ??
      (last !== undefined
        ? { zoneId: last.zoneId, player: last.owner }
        : firstZone === undefined
          ? undefined
          : { zoneId: firstZone.id });
    if (target === undefined)
      throw new EditError("Add a zone first, so that the piece can start in it.");
    next = placeOnTable(next, layoutId, pieceId, target);
  }
  return next;
}

/** Let all copies start in a zone. A piece without copies gets its first one. */
export function setStartZone(
  project: Project,
  layoutId: EntityId,
  pieceId: EntityId,
  place: Place,
): Project {
  const copies = layoutOf(project, layoutId).components.filter(
    (component) => component.definitionId === pieceId,
  );
  if (copies.length === 0) return placeOnTable(project, layoutId, pieceId, place);
  return copies
    .filter((copy) => {
      const owner = place.player === undefined ? copy.owner : place.player;
      return copy.zoneId !== place.zoneId || owner !== copy.owner;
    })
    .reduce((next, copy) => moveOnTable(next, layoutId, copy.id, place), project);
}
