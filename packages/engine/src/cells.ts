import type { CellAddress, GridDefinition, ZoneDefinition } from "./types.js";

type Offset = { row: number; column: number };

const SQUARE_NEIGHBOURS: readonly Offset[] = [
  { row: 0, column: -1 },
  { row: 0, column: 1 },
  { row: -1, column: 0 },
  { row: 1, column: 0 },
];

// Each row is half a cell left of the row above it. Thus the row above has
// the same and previous columns, and the row below has the same and next.
const HEX_NEIGHBOURS: readonly Offset[] = [
  { row: 0, column: -1 },
  { row: 0, column: 1 },
  { row: -1, column: 0 },
  { row: -1, column: -1 },
  { row: 1, column: 0 },
  { row: 1, column: 1 },
];

// Axes turn clockwise from the row. Square diagonals are line queries, not
// edge neighbours unless the axis is explicitly requested.
const SQUARE_AXES: readonly (readonly Offset[])[] = [
  [{ row: 0, column: -1 }, { row: 0, column: 1 }],
  [{ row: -1, column: -1 }, { row: 1, column: 1 }],
  [{ row: -1, column: 0 }, { row: 1, column: 0 }],
  [{ row: -1, column: 1 }, { row: 1, column: -1 }],
];

const HEX_AXES: readonly (readonly Offset[])[] = [
  [{ row: 0, column: -1 }, { row: 0, column: 1 }],
  [{ row: -1, column: -1 }, { row: 1, column: 1 }],
  [{ row: -1, column: 0 }, { row: 1, column: 0 }],
];

function cellKey(cell: CellAddress): string {
  return `${cell.row},${cell.column}`;
}

export function sameCell(first: CellAddress, second: CellAddress): boolean {
  return first.row === second.row && first.column === second.column;
}

export function isMissingCell(
  definition: ZoneDefinition,
  cell: CellAddress,
): boolean {
  return definition.grid?.missing?.some((candidate) => sameCell(candidate, cell)) ??
    false;
}

export function cellExists(
  definition: ZoneDefinition,
  cell: CellAddress,
): boolean {
  const grid = definition.grid;
  if (grid === undefined) return true;
  if (cell.row < 0 || cell.column < 0) return false;
  if (cell.row >= grid.rows || cell.column >= grid.columns) return false;
  return !isMissingCell(definition, cell);
}

function requireGrid(definition: ZoneDefinition): GridDefinition {
  if (definition.type !== "grid") {
    throw new Error(`Zone "${definition.id}" is not a grid zone.`);
  }
  if (definition.grid === undefined) {
    throw new Error(`Zone "${definition.id}" has no fixed grid size.`);
  }
  return definition.grid;
}

export function gridCells(definition: ZoneDefinition): CellAddress[] {
  const grid = requireGrid(definition);
  const missing = new Set((grid.missing ?? []).map(cellKey));
  const result: CellAddress[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      const cell = { row, column };
      if (!missing.has(cellKey(cell))) result.push(cell);
    }
  }
  return result;
}

export function adjacentGridCells(
  definition: ZoneDefinition,
  cell: CellAddress,
  axis?: number,
): CellAddress[] {
  const grid = requireGrid(definition);
  const hex = (grid.cells ?? "square") === "hex";
  const axes = hex ? HEX_AXES : SQUARE_AXES;
  if (
    axis !== undefined &&
    (!Number.isSafeInteger(axis) || axis < 0 || axis >= axes.length)
  ) {
    throw new RangeError(`Cell axis must be between 0 and ${axes.length - 1}.`);
  }
  // A cell that does not exist is nobody's neighbour, in either direction.
  if (!cellExists(definition, cell)) return [];
  const offsets = axis === undefined
    ? (hex ? HEX_NEIGHBOURS : SQUARE_NEIGHBOURS)
    : axes[axis]!;
  const result: CellAddress[] = [];
  for (const offset of offsets) {
    const candidate = {
      row: cell.row + offset.row,
      column: cell.column + offset.column,
    };
    if (cellExists(definition, candidate)) result.push(candidate);
  }
  return result;
}
