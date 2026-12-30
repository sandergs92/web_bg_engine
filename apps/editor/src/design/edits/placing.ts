import type {
  CellAddress,
  ComponentInstance,
  EntityId,
  LayoutDefinition,
  SeatId,
} from "@web-bg/engine";

import { EditError } from "../edit.js";
import { requireOne } from "./common.js";

function nextInstanceId(layout: LayoutDefinition, pieceId: EntityId): string {
  const used = new Set(layout.components.map((component) => component.id));
  if (!used.has(pieceId)) return pieceId;
  const base = `${pieceId}-copy`;
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

function firstEmptyCell(layout: LayoutDefinition, zoneId: EntityId): CellAddress | null {
  const members = layout.components.filter(
    (component) => component.zoneId === zoneId && component.cell !== null,
  );
  if (members.length === 0) return null;
  const width = members.reduce(
    (result, component) => Math.max(result, component.cell!.column + 1),
    1,
  );
  const occupied = new Set(
    members.map((component) => `${component.cell!.row},${component.cell!.column}`),
  );
  for (let index = 0; ; index += 1) {
    const cell = { row: Math.floor(index / width), column: index % width };
    if (!occupied.has(`${cell.row},${cell.column}`)) return cell;
  }
}

function addInstance(layout: LayoutDefinition, instance: ComponentInstance): LayoutDefinition {
  requireOne(layout.zones, instance.zoneId, "zone");
  if (layout.components.some((component) => component.id === instance.id)) {
    throw new EditError("That placed piece already exists.");
  }
  const zone = requireOne(layout.zones, instance.zoneId, "zone");
  if (zone.componentIds.includes(instance.id)) {
    throw new EditError("That placed piece is already in this zone.");
  }
  return {
    ...layout,
    components: [...layout.components, instance],
    zones: layout.zones.map((candidate) =>
      candidate.id === zone.id
        ? { ...candidate, componentIds: [...candidate.componentIds, instance.id] }
        : candidate,
    ),
  };
}

function removeInstance(layout: LayoutDefinition, placedId: EntityId): LayoutDefinition {
  requireOne(layout.components, placedId, "placed piece");
  return {
    ...layout,
    components: layout.components.filter((component) => component.id !== placedId),
    zones: layout.zones.map((zone) => ({
      ...zone,
      componentIds: zone.componentIds.filter((id) => id !== placedId),
    })),
  };
}

function moveInstance(
  layout: LayoutDefinition,
  placedId: EntityId,
  zoneId: EntityId,
  cell: CellAddress | null,
  owner: SeatId | null | undefined,
): LayoutDefinition {
  const current = requireOne(layout.components, placedId, "placed piece");
  requireOne(layout.zones, zoneId, "zone");
  const next = removeInstance(layout, placedId);
  const zone = requireOne(next.zones, zoneId, "zone");
  const updated: ComponentInstance = {
    ...current,
    zoneId,
    cell: cell === null ? null : { ...cell },
    owner: owner === undefined ? current.owner : owner,
    position: zone.componentIds.length,
  };
  return addInstance(next, updated);
}

/** Place a new starting copy of a piece definition in a layout zone. */
export function placePiece(
  layout: LayoutDefinition,
  piece: EntityId,
  zone: EntityId,
  cell: CellAddress | null = null,
  player: SeatId | null = null,
): LayoutDefinition {
  requireOne(layout.zones, zone, "zone");
  const automaticCell = cell === null ? firstEmptyCell(layout, zone) : cell;
  const instance: ComponentInstance = {
    id: nextInstanceId(layout, piece),
    definitionId: piece,
    zoneId: zone,
    position: requireOne(layout.zones, zone, "zone").componentIds.length,
    cell: automaticCell === null ? null : { ...automaticCell },
    state: null,
    owner: player,
    attributes: [],
    childZoneIds: [],
  };
  return addInstance(layout, instance);
}

/** Move one placed copy and update both sides of its zone membership. */
export function movePlaced(
  layout: LayoutDefinition,
  placed: EntityId,
  zone: EntityId,
  cell: CellAddress | null = null,
  player?: SeatId | null,
): LayoutDefinition {
  return moveInstance(layout, placed, zone, cell, player);
}

export function removePlaced(layout: LayoutDefinition, placed: EntityId): LayoutDefinition {
  return removeInstance(layout, placed);
}
