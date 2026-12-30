import { isMissingCell } from "@web-bg/engine";
import type { CellAddress, Point, ZoneDefinition } from "@web-bg/engine";

import { directionalCell } from "../../cellNames.js";
import type { Camera } from "../../table/camera.js";
import { toScreen } from "../../table/camera.js";
import { inside } from "../../table/geometry.js";
import type { Box, CellGeometry } from "../../table/geometry.js";
import { hexGridCells } from "../../table/hex.js";
import type { ZoneLayout } from "../../table/layout.js";
import { squareGridCells } from "../../table/square.js";

export interface EditableCell extends CellGeometry {
  missing: boolean;
  screenBox: Box;
  screenPolygon?: Point[];
}

function fullDefinition(definition: ZoneDefinition): ZoneDefinition {
  if (definition.grid === undefined) return definition;
  return {
    ...definition,
    grid: { ...definition.grid, missing: [] },
  };
}

function screenPoint(point: Point, camera: Camera): Point {
  return {
    x: point.x * camera.scale + camera.x,
    y: point.y * camera.scale + camera.y,
  };
}

/** Use the table's own cell geometry, including cells currently left out. */
export function editableCells(zone: ZoneLayout, camera: Camera): EditableCell[] {
  const definition = fullDefinition(zone.definition);
  const cells =
    definition.grid?.cells === "hex"
      ? hexGridCells(definition, zone.box, true)
      : squareGridCells(definition, zone.box);
  return cells.map((cell) => ({
    ...cell,
    missing: isMissingCell(zone.definition, cell.cell),
    screenBox: toScreen(camera, cell.box),
    ...(cell.polygon === undefined
      ? {}
      : { screenPolygon: cell.polygon.map((point) => screenPoint(point, camera)) }),
  }));
}

function contains(box: Box, point: Point): boolean {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

/** Hit the exact cell shape, including a dotted cell that is not in the scene. */
export function editableCellAt(cells: readonly EditableCell[], point: Point): EditableCell | null {
  for (let index = cells.length - 1; index >= 0; index -= 1) {
    const cell = cells[index]!;
    const hit =
      cell.screenPolygon === undefined
        ? contains(cell.screenBox, point)
        : inside(point, cell.screenPolygon);
    if (hit) return cell;
  }
  return null;
}

export function editableCellKey(cell: CellAddress): string {
  return `${cell.row},${cell.column}`;
}

/** Direction keys use the same neighbour rules as Play, but cross dotted cells. */
export function directionalEditableCell(
  definition: ZoneDefinition,
  cell: CellAddress,
  key: string,
  shift: boolean,
): CellAddress | null {
  return directionalCell(fullDefinition(definition), cell, key, shift);
}
