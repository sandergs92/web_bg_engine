import { adjacentGridCells } from "@web-bg/engine";
import type { CellAddress, GameState, ZoneDefinition } from "@web-bg/engine";

function letters(index: number): string {
  let value = Math.max(0, Math.trunc(index)) + 1;
  let result = "";
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
}

/** The readable name of one axis, using the same alphabet for every grid. */
export function axisCellName(kind: "numbers" | "letters", index: number): string {
  return kind === "letters" ? letters(index) : String(Math.max(0, Math.trunc(index)) + 1);
}

/** A cell is named column first when the project supplies axis names. */
export function cellName(definition: ZoneDefinition, cell: CellAddress): string {
  const names = definition.cellNames;
  if (names === undefined) {
    return `row ${cell.row + 1}, column ${cell.column + 1}`;
  }
  const column = axisCellName(names.columns, cell.column);
  const rowIndex =
    names.fromBottom === true && definition.grid !== undefined
      ? definition.grid.rows - 1 - cell.row
      : cell.row;
  const row = axisCellName(names.rows, rowIndex);
  return `${column}${row}`;
}

/** Resolve either a concrete zone ID or a zone definition ID without exposing IDs. */
export function cellNameForState(state: GameState, zoneId: string, cell: CellAddress): string {
  const instance = state.zones.find(
    (candidate) => candidate.id === zoneId || candidate.definitionId === zoneId,
  );
  const definition = state.project.zoneDefinitions.find(
    (candidate) => candidate.id === (instance?.definitionId ?? zoneId),
  );
  return definition === undefined
    ? `row ${cell.row + 1}, column ${cell.column + 1}`
    : cellName(definition, cell);
}

/**
 * Follow the engine's neighbour geometry. On a hex grid the vertical keys
 * choose the right cell above and the left cell below, and Shift the other
 * one; on a square grid Shift changes nothing.
 */
export function directionalCell(
  definition: ZoneDefinition,
  cell: CellAddress,
  key: string,
  shift: boolean,
): CellAddress | null {
  if (definition.grid === undefined) return null;
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const vertical = key === "ArrowUp" || key === "ArrowDown";
  if (!horizontal && !vertical) return null;
  const other = shift && definition.grid.cells === "hex";
  const axis = horizontal ? 0 : other ? 1 : 2;
  const rowDelta = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
  const columnDelta = horizontal ? (key === "ArrowLeft" ? -1 : 1) : other ? rowDelta : 0;
  return (
    adjacentGridCells(definition, cell, axis).find(
      (candidate) =>
        candidate.row === cell.row + rowDelta && candidate.column === cell.column + columnDelta,
    ) ?? null
  );
}
