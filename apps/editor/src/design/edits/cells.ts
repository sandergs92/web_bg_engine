import type {
  CellAddress,
  CellNames,
  EntityId,
  GridDefinition,
  GridSide,
  Project,
  ZoneDefinition,
} from "@web-bg/engine";

import { EditError } from "../edit.js";
import { replaceById, requireOne } from "./common.js";
import {
  assertGridPieces,
  gridForOutline,
  omitEmptyMissing,
  outlineDetails,
} from "./gridRules.js";
import type { OutlineDetails } from "./gridRules.js";
import { updateZone } from "./zones.js";

function replaceZone(project: Project, zone: ZoneDefinition): Project {
  return {
    ...project,
    zoneDefinitions: replaceById(project.zoneDefinitions, zone.id, zone),
  };
}

function gridOf(zone: ZoneDefinition): GridDefinition {
  if (zone.type !== "grid") throw new EditError("Choose a grid zone to edit.");
  return zone.grid ?? { rows: 1, columns: 1 };
}

function replaceGrid(
  project: Project,
  zoneId: EntityId,
  grid: GridDefinition,
  openLayoutId?: EntityId,
): Project {
  const stored = omitEmptyMissing(grid);
  assertGridPieces(project, zoneId, stored, openLayoutId);
  return updateZone(project, zoneId, { grid: stored });
}

/** Change square or six-sided cells without moving any starting piece. */
export function setGridCellKind(
  project: Project,
  zoneId: EntityId,
  kind: "square" | "hex",
  openLayoutId?: EntityId,
): Project {
  const zone = requireOne(project.zoneDefinitions, zoneId, "zone");
  const current = gridOf(zone);
  const next: GridDefinition = { ...current, cells: kind };
  if (kind === "square" && current.cells === "hex") {
    const outline = outlineDetails(current);
    if (outline.kind !== "own") delete next.missing;
  }
  return replaceGrid(project, zoneId, next, openLayoutId);
}

/** Replace the left-out cells with one of the four named outlines. */
export function setGridOutline(
  project: Project,
  zoneId: EntityId,
  details: Exclude<OutlineDetails, { kind: "own" }>,
  openLayoutId?: EntityId,
): Project {
  const zone = requireOne(project.zoneDefinitions, zoneId, "zone");
  if (gridOf(zone).cells !== "hex") {
    throw new EditError("Choose six-sided cells before choosing an outline.");
  }
  return replaceGrid(project, zoneId, gridForOutline(details), openLayoutId);
}

function compareCells(left: CellAddress, right: CellAddress): number {
  return left.row - right.row || left.column - right.column;
}

/** Take one cell away, or bring it back, while leaving every piece in place. */
export function toggleGridCell(
  project: Project,
  zoneId: EntityId,
  address: CellAddress,
  openLayoutId?: EntityId,
): Project {
  const zone = requireOne(project.zoneDefinitions, zoneId, "zone");
  const grid = gridOf(zone);
  if (
    !Number.isSafeInteger(address.row) ||
    !Number.isSafeInteger(address.column) ||
    address.row < 0 ||
    address.column < 0 ||
    address.row >= grid.rows ||
    address.column >= grid.columns
  ) {
    throw new EditError("Choose a cell inside the grid.");
  }
  const missing = grid.missing ?? [];
  const present = missing.some(
    (candidate) => candidate.row === address.row && candidate.column === address.column,
  );
  const nextMissing = present
    ? missing.filter(
        (candidate) => candidate.row !== address.row || candidate.column !== address.column,
      )
    : [...missing, { row: address.row, column: address.column }];
  nextMissing.sort(compareCells);
  return replaceGrid(project, zoneId, { ...grid, missing: nextMissing }, openLayoutId);
}

/** Set one side colour; an empty colour leaves that side out. */
export function setGridSide(
  project: Project,
  zoneId: EntityId,
  side: GridSide,
  colour: string,
): Project {
  const zone = requireOne(project.zoneDefinitions, zoneId, "zone");
  const sides = { ...(zone.sides ?? {}) };
  const value = colour.trim();
  if (value === "") delete sides[side];
  else sides[side] = value;
  const updated: ZoneDefinition = { ...zone, sides };
  if (Object.keys(sides).length === 0) delete updated.sides;
  return replaceZone(project, updated);
}

/** Set or clear the row and column names used for cells. */
export function setCellNames(project: Project, zoneId: EntityId, names: CellNames | null): Project {
  if (names !== null && names.rows === names.columns) {
    throw new EditError("Row and column labels must use different kinds.");
  }
  const zone = requireOne(project.zoneDefinitions, zoneId, "zone");
  const updated: ZoneDefinition = { ...zone };
  if (names === null) delete updated.cellNames;
  else updated.cellNames = names;
  return replaceZone(project, updated);
}
