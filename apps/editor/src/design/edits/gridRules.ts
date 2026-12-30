import { cellExists } from "@web-bg/engine";
import type {
  CellAddress,
  ComponentInstance,
  EntityId,
  GridDefinition,
  LayoutDefinition,
  Project,
  ZoneDefinition,
} from "@web-bg/engine";

import { cellName } from "../../cellNames.js";
import { EditError } from "../edit.js";

export type OutlineKind = "slanted" | "triangle" | "hexagon" | "rectangle";

export type OutlineDetails =
  | { kind: "slanted"; rows: number; columns: number }
  | { kind: "triangle"; rows: number }
  | { kind: "hexagon"; side: number }
  | { kind: "rectangle"; rows: number; cellsPerRow: number }
  | { kind: "own"; rows: number; columns: number };

/** Empty missing lists are omitted from project JSON. */
export function omitEmptyMissing(grid: GridDefinition): GridDefinition {
  if (grid.missing?.length !== 0) return grid;
  const next = { ...grid };
  delete next.missing;
  return next;
}

function key(cell: CellAddress): string {
  return `${cell.row},${cell.column}`;
}

function cell(row: number, column: number): CellAddress {
  return { row, column };
}

function positive(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new EditError(`${label} must be a positive whole number.`);
  }
  return value;
}

function missingKeys(grid: GridDefinition): Set<string> {
  return new Set((grid.missing ?? []).map(key));
}

function matches(grid: GridDefinition, present: (row: number, column: number) => boolean): boolean {
  const missing = missingKeys(grid);
  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      const exists = !missing.has(key(cell(row, column)));
      if (exists !== present(row, column)) return false;
    }
  }
  return true;
}

/** Identify the outline from the cells themselves, in the interface's priority order. */
export function outlineDetails(grid: GridDefinition | undefined): OutlineDetails {
  if (grid === undefined || grid.cells !== "hex") {
    return { kind: "own", rows: grid?.rows ?? 1, columns: grid?.columns ?? 1 };
  }
  const { rows, columns } = grid;
  if (matches(grid, () => true)) return { kind: "slanted", rows, columns };
  if (rows === columns && matches(grid, (row, column) => column <= row)) {
    return { kind: "triangle", rows };
  }
  if (rows === columns && rows % 2 === 1 && rows >= 3) {
    const side = (rows + 1) / 2;
    if (matches(grid, (row, column) => Math.abs(row - column) <= side - 1)) {
      return { kind: "hexagon", side };
    }
  }
  const cellsPerRow = columns - Math.floor(rows / 2);
  if (cellsPerRow >= 1) {
    const rectangle = matches(grid, (row, column) => {
      const first = Math.ceil(row / 2);
      return column >= first && column < first + cellsPerRow;
    });
    if (rectangle) return { kind: "rectangle", rows, cellsPerRow };
  }
  return { kind: "own", rows, columns };
}

/** Choose the outline's own dimensions from the dimensions currently on screen. */
export function defaultOutline(
  kind: OutlineKind,
  grid: GridDefinition,
): Exclude<OutlineDetails, { kind: "own" }> {
  const rows = positive(grid.rows, "Rows");
  const columns = positive(grid.columns, "Columns");
  if (kind === "slanted") return { kind, rows, columns };
  if (kind === "triangle") return { kind, rows: Math.max(rows, columns) };
  if (kind === "hexagon") {
    return { kind, side: Math.max(2, Math.ceil((Math.max(rows, columns) + 1) / 2)) };
  }
  const current = outlineDetails(grid);
  const cellsPerRow = current.kind === "rectangle" ? current.cellsPerRow : columns;
  return { kind, rows, cellsPerRow };
}

function outlineMissing(
  rows: number,
  columns: number,
  present: (row: number, column: number) => boolean,
): CellAddress[] {
  const missing: CellAddress[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (!present(row, column)) missing.push(cell(row, column));
    }
  }
  return missing;
}

/** Compile an outline to the contract's rows, columns and missing cells. */
function compileOutline(details: Exclude<OutlineDetails, { kind: "own" }>): GridDefinition {
  if (details.kind === "slanted") {
    const rows = positive(details.rows, "Rows");
    const columns = positive(details.columns, "Columns");
    return { rows, columns, cells: "hex", missing: [] };
  }
  if (details.kind === "triangle") {
    const rows = positive(details.rows, "Rows");
    return {
      rows,
      columns: rows,
      cells: "hex",
      missing: outlineMissing(rows, rows, (row, column) => column <= row),
    };
  }
  if (details.kind === "hexagon") {
    if (!Number.isSafeInteger(details.side) || details.side < 2) {
      throw new EditError("Cells per side must be a whole number of 2 or more.");
    }
    const rows = details.side * 2 - 1;
    return {
      rows,
      columns: rows,
      cells: "hex",
      missing: outlineMissing(
        rows,
        rows,
        (row, column) => Math.abs(row - column) <= details.side - 1,
      ),
    };
  }
  const rows = positive(details.rows, "Rows");
  const cellsPerRow = positive(details.cellsPerRow, "Cells per row");
  const columns = cellsPerRow + Math.floor(rows / 2);
  return {
    rows,
    columns,
    cells: "hex",
    missing: outlineMissing(rows, columns, (row, column) => {
      const first = Math.ceil(row / 2);
      return column >= first && column < first + cellsPerRow;
    }),
  };
}

/** Compile an outline, omitting an empty missing list from the stored grid. */
export function gridForOutline(
  details: Exclude<OutlineDetails, { kind: "own" }>,
): GridDefinition {
  return omitEmptyMissing(compileOutline(details));
}

interface Violation {
  layout: LayoutDefinition;
  component: ComponentInstance;
  cell: CellAddress;
}

function pieceLabel(
  project: Project,
  layout: LayoutDefinition,
  component: ComponentInstance,
): string {
  const definition = project.componentDefinitions.find(
    (candidate) => candidate.id === component.definitionId,
  );
  const base = definition?.name?.trim() || definition?.type || "Piece";
  const copies = layout.components.filter(
    (candidate) => candidate.definitionId === component.definitionId,
  );
  if (copies.length < 2) return base;
  const index = copies.findIndex((candidate) => candidate.id === component.id);
  return `${base} ${index + 1}`;
}

function orderedLayouts(project: Project, openLayoutId: EntityId | undefined): LayoutDefinition[] {
  if (openLayoutId === undefined) return [...project.layouts];
  return [...project.layouts].sort(
    (left, right) => Number(right.id === openLayoutId) - Number(left.id === openLayoutId),
  );
}

/** Refuse a grid change that would strand a starting piece in a cell. */
export function assertGridPieces(
  project: Project,
  zoneId: EntityId,
  grid: GridDefinition,
  openLayoutId?: EntityId,
): void {
  positive(grid.rows, "Rows");
  positive(grid.columns, "Columns");
  const zone = project.zoneDefinitions.find((candidate) => candidate.id === zoneId);
  if (zone === undefined) throw new EditError("Choose a zone to edit.");
  const nextZone: ZoneDefinition = { ...zone, grid };
  const violations: Violation[] = [];
  for (const layout of orderedLayouts(project, openLayoutId)) {
    const zoneIds = new Set(
      layout.zones
        .filter((candidate) => candidate.definitionId === zoneId)
        .map((candidate) => candidate.id),
    );
    for (const component of layout.components) {
      if (component.cell === null || !zoneIds.has(component.zoneId)) continue;
      if (!cellExists(nextZone, component.cell)) {
        violations.push({ layout, component, cell: component.cell });
      }
    }
  }
  const first = violations[0];
  if (first === undefined) return;
  const prefix =
    openLayoutId !== undefined && first.layout.id !== openLayoutId ? `${first.layout.name}: ` : "";
  const label = pieceLabel(project, first.layout, first.component);
  const name = cellName(zone, first.cell);
  const extra = violations.length - 1;
  const more = extra === 0 ? "" : ` and ${extra} more`;
  const pronoun = extra === 0 ? "it" : "them";
  throw new EditError(`${prefix}${label} stands in ${name}${more}. Move ${pronoun} first.`);
}
