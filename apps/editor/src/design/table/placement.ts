import type { CellAddress, ComponentDefinition, EntityId, GameState, Point, Project, ZoneShape } from "@web-bg/engine";

import { bounds, inside } from "../../table/geometry.js";
import type { Box, TableLayout } from "../../table/layout.js";
import type { Scene, SceneCellItem, ScenePieceItem, SceneZoneItem } from "../../table/types.js";
import type { Place } from "../edits/table.js";
import { MIN_SHAPE_SIZE } from "./geometry.js";
import { wholeMillimetres } from "./tools.js";

export interface PlacementTarget {
  zoneId: EntityId;
  cell: CellAddress | null;
  item: SceneZoneItem | SceneCellItem;
}

function contains(box: Box, point: Point): boolean {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

/** Pick the topmost cell, then the innermost zone, ignoring pieces under the pointer. */
export function targetAtPoint(scene: Scene, point: Point): PlacementTarget | null {
  const cells = scene.items.filter((item): item is SceneCellItem => item.kind === "cell").reverse();
  for (const item of cells) {
    if (contains(item.box, point)) return { zoneId: item.zoneId, cell: item.cell, item };
  }
  const zones = scene.items.filter((item): item is SceneZoneItem => item.kind === "zone").reverse();
  for (const item of zones) {
    if (inside(point, item.polygon)) return { zoneId: item.zoneId, cell: null, item };
  }
  return null;
}

export function pieceForDrag(
  scene: Scene,
  layout: TableLayout,
  item: ScenePieceItem,
): ScenePieceItem | null {
  const zone = layout.zones.find((candidate) => candidate.zoneId === item.piece.zoneId);
  if (zone?.definition.type !== "stack") return item;
  return (
    scene.items.find(
      (candidate): candidate is ScenePieceItem =>
        candidate.kind === "piece" &&
        candidate.piece.zoneId === item.piece.zoneId &&
        candidate.piece.top === true,
    ) ?? item
  );
}

export function pieceCoversZone(
  state: GameState,
  layout: TableLayout,
  item: ScenePieceItem,
): boolean {
  const zone = layout.zones.find((candidate) => candidate.zoneId === item.piece.zoneId);
  if (zone === undefined) return false;
  if (zone.definition.type === "stack") return zone.pieces.length > 0;
  const component = state.components.find((candidate) => candidate.id === item.piece.componentId);
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component?.definitionId,
  );
  if (definition === undefined) return false;
  const shape = bounds(zone.definition.shape);
  return definition.size.width >= shape.width && definition.size.height >= shape.height;
}

export function allPlacementTargets(
  layout: TableLayout,
): { zoneId: EntityId; cell: CellAddress | null }[] {
  return layout.zones.flatMap((zone) => [
    { zoneId: zone.zoneId, cell: null },
    ...zone.cells.map((cell) => ({ zoneId: zone.zoneId, cell: cell.cell })),
  ]);
}

export function placeForZone(
  layout: TableLayout,
  target: PlacementTarget,
  tableSeat: string,
  project: Project,
  layoutId: string,
): Place {
  const zone = layout.zones.find((candidate) => candidate.zoneId === target.zoneId);
  if (zone === undefined) throw new Error(`Missing zone "${target.zoneId}".`);
  const template = project.layouts
    .find((candidate) => candidate.id === layoutId)
    ?.zones.find(
      (candidate) => candidate.definitionId === zone.definition.id && candidate.seatId === null,
    );
  return {
    zoneId: template?.id ?? zone.zoneId,
    cell: target.cell,
    ...(zone.definition.perSeat ? { player: tableSeat } : {}),
  };
}

export function emptyZoneShape(definition: ComponentDefinition, point: Point): ZoneShape {
  const width = Math.max(MIN_SHAPE_SIZE, definition.size.width);
  const height = Math.max(MIN_SHAPE_SIZE, definition.size.height);
  return wholeMillimetres({
    kind: "rectangle",
    x: point.x - width / 2,
    y: point.y - height / 2,
    width,
    height,
  });
}

export function nextZone(layout: TableLayout, zoneId: EntityId) {
  const index = layout.zones.findIndex((zone) => zone.zoneId === zoneId);
  return index < 0 ? null : (layout.zones[index + 1] ?? null);
}
