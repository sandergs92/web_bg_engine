import type { EntityId, Project, SheetDefinition, SheetRow } from "@web-bg/engine";

import { EditError } from "../edit.js";
import { newId, replaceById, requireOne } from "./common.js";

function finite(value: number): boolean {
  return Number.isFinite(value);
}

function validateShape(shape: SheetDefinition["shape"]): void {
  if (shape.kind !== "rectangle") throw new EditError("A score sheet must be rectangular.");
  if (![shape.x, shape.y, shape.width, shape.height].every(finite)) {
    throw new EditError("That number is outside the allowed range.");
  }
  if (shape.width <= 0 || shape.height <= 0) {
    throw new EditError("That score sheet is too small.");
  }
}

export type SheetRowPatch = {
  [K in keyof SheetRow]?: SheetRow[K] | undefined;
};

function normalizeRow(row: SheetRow): SheetRow {
  const next = { ...row };
  for (const key of ["valueId", "attributeId", "previewId", "actionId"] as const) {
    if (next[key] === undefined) delete next[key];
  }
  if (row.kind === "heading") return { id: row.id, kind: row.kind, label: row.label };
  return next;
}

function validateSheet(project: Project, sheet: SheetDefinition): void {
  if (sheet.name.trim().length === 0) throw new EditError("The score sheet name cannot be empty.");
  validateShape(sheet.shape);
  if (sheet.shownInPlay !== undefined && typeof sheet.shownInPlay !== "boolean") {
    throw new EditError("Choose whether the score sheet is in play.");
  }
  const rowIds = new Set<string>();
  for (const row of sheet.rows) {
    if (rowIds.has(row.id)) throw new EditError(`The row “${row.label}” has a duplicate ID.`);
    rowIds.add(row.id);
    if (row.label.trim().length === 0) throw new EditError("A row label cannot be empty.");
    if (!["heading", "line", "total"].includes(row.kind)) {
      throw new EditError("Choose heading, line, or total for the row.");
    }
    if (row.kind === "heading" && Object.keys(row).some((key) => key.endsWith("Id"))) {
      throw new EditError("A heading row shows only its label.");
    }
    if (row.valueId !== undefined && row.attributeId !== undefined) {
      throw new EditError("A row cannot show both a value and a player attribute.");
    }
    if (row.valueId !== undefined) {
      const value = project.derivedValues.find((candidate) => candidate.id === row.valueId);
      if (value?.perSeat !== true) {
        throw new EditError(`Choose a per-player value for “${row.label}”.`);
      }
    }
    if (row.previewId !== undefined) {
      const value = project.derivedValues.find((candidate) => candidate.id === row.previewId);
      if (value?.perSeat !== true) {
        throw new EditError(`Choose a per-player preview for “${row.label}”.`);
      }
    }
    if (row.attributeId !== undefined) {
      const attribute = (project.seatAttributes ?? []).find(
        (candidate) => candidate.id === row.attributeId,
      );
      if (attribute === undefined) {
        throw new EditError(`Choose a player attribute for “${row.label}”.`);
      }
    }
    if (row.actionId !== undefined) {
      const action = project.coreActions.find((candidate) => candidate.id === row.actionId);
      if (action === undefined) throw new EditError(`Choose an action for “${row.label}”.`);
    }
  }
}

function withSheet(
  project: Project,
  sheetId: EntityId,
  update: (current: SheetDefinition) => SheetDefinition,
): Project {
  const current = requireOne(project.sheets ?? [], sheetId, "score sheet");
  const updated = update(current);
  updated.id = current.id;
  updated.rows = updated.rows.map(normalizeRow);
  validateSheet(project, updated);
  return {
    ...project,
    sheets: replaceById(project.sheets ?? [], sheetId, updated),
  };
}

/** A new sheet has one heading and three empty lines. */
export function addSheet(project: Project, name: string): Project {
  if (name.trim().length === 0) throw new EditError("The score sheet name cannot be empty.");
  const id = newId(project, name);
  const width = Math.max(40, Math.min(360, project.table.width - 40));
  const height = Math.max(40, Math.min(220, project.table.height - 40));
  const sheet: SheetDefinition = {
    id,
    name,
    shape: { kind: "rectangle", x: 20, y: 20, width, height },
    rows: [
      { id: newId(project, "score-heading"), kind: "heading", label: "Heading" },
      { id: newId(project, "score-line"), kind: "line", label: "Line 1" },
      { id: newId(project, "score-line-2"), kind: "line", label: "Line 2" },
      { id: newId(project, "score-line-3"), kind: "line", label: "Line 3" },
    ],
  };
  validateSheet(project, sheet);
  return { ...project, sheets: [...(project.sheets ?? []), sheet] };
}

export function updateSheet(
  project: Project,
  sheetId: EntityId,
  patch: Partial<SheetDefinition>,
): Project {
  return withSheet(project, sheetId, (current) => ({ ...current, ...patch }));
}

export function duplicateSheet(project: Project, sheetId: EntityId): Project {
  const current = requireOne(project.sheets ?? [], sheetId, "score sheet");
  const next: Project = {
    ...project,
    sheets: [
      ...(project.sheets ?? []),
      { ...structuredClone(current), id: newId(project, `${current.name} copy`) },
    ],
  };
  const duplicate = next.sheets!.at(-1)!;
  duplicate.name = `${current.name} copy`;
  duplicate.rows = duplicate.rows.map((row) => ({
    ...row,
    id: newId(next, `${row.id} copy`),
  }));
  validateSheet(next, duplicate);
  return next;
}

export function deleteSheet(project: Project, sheetId: EntityId): Project {
  requireOne(project.sheets ?? [], sheetId, "score sheet");
  return {
    ...project,
    sheets: (project.sheets ?? []).filter((sheet) => sheet.id !== sheetId),
  };
}

export function addSheetRow(
  project: Project,
  sheetId: EntityId,
  kind: SheetRow["kind"],
  afterRowId?: EntityId,
): Project {
  const sheet = requireOne(project.sheets ?? [], sheetId, "score sheet");
  const count = sheet.rows.filter((row) => row.kind === kind).length + 1;
  const label = kind === "heading" ? "Heading" : kind === "total" ? "Total" : `Line ${count}`;
  const row: SheetRow = { id: newId(project, `score-${kind}`), kind, label };
  const index = sheet.rows.findIndex((candidate) => candidate.id === afterRowId);
  const rows = [...sheet.rows];
  rows.splice(index < 0 ? rows.length : index + 1, 0, row);
  return updateSheet(project, sheetId, { rows });
}

/** Paste one spreadsheet label per line as new line rows below the open row. */
export function pasteSheetRows(
  project: Project,
  sheetId: EntityId,
  text: string,
  afterRowId?: EntityId,
): Project {
  const sheet = requireOne(project.sheets ?? [], sheetId, "score sheet");
  const labels = text
    .split(/\r?\n/)
    .map((label) => label.trim())
    .filter((label) => label.length > 0);
  if (labels.length === 0) throw new EditError("Paste at least one row label.");
  let next = project;
  const rows: SheetRow[] = [];
  for (const label of labels) {
    const row: SheetRow = { id: newId(next, label), kind: "line", label };
    rows.push(row);
    const current = requireOne(next.sheets ?? [], sheetId, "score sheet");
    next = updateSheet(next, sheetId, { rows: [...current.rows, row] });
  }
  const index = sheet.rows.findIndex((candidate) => candidate.id === afterRowId);
  if (index < 0) return next;
  const withRows = [...sheet.rows.slice(0, index + 1), ...rows, ...sheet.rows.slice(index + 1)];
  return updateSheet(next, sheetId, { rows: withRows });
}

export function updateSheetRow(
  project: Project,
  sheetId: EntityId,
  rowId: EntityId,
  patch: SheetRowPatch,
): Project {
  const sheet = requireOne(project.sheets ?? [], sheetId, "score sheet");
  requireOne(sheet.rows, rowId, "sheet row");
  return updateSheet(project, sheetId, {
    rows: sheet.rows.map((row) =>
      row.id === rowId
        ? normalizeRow({
            ...row,
            ...patch,
            id: row.id,
            kind: patch.kind ?? row.kind,
            label: patch.label ?? row.label,
          } as SheetRow)
        : row,
    ),
  });
}

export function deleteSheetRow(project: Project, sheetId: EntityId, rowId: EntityId): Project {
  const sheet = requireOne(project.sheets ?? [], sheetId, "score sheet");
  requireOne(sheet.rows, rowId, "sheet row");
  return updateSheet(project, sheetId, {
    rows: sheet.rows.filter((row) => row.id !== rowId),
  });
}

export function moveSheetRow(
  project: Project,
  sheetId: EntityId,
  rowId: EntityId,
  destination: number,
): Project {
  const sheet = requireOne(project.sheets ?? [], sheetId, "score sheet");
  const from = sheet.rows.findIndex((row) => row.id === rowId);
  if (from < 0 || destination < 0 || destination >= sheet.rows.length) {
    throw new EditError("Choose a row to move.");
  }
  const rows = [...sheet.rows];
  const [row] = rows.splice(from, 1);
  rows.splice(destination, 0, row!);
  return updateSheet(project, sheetId, { rows });
}
