import type { AttributeType, ComponentType, EntityId, Project, Seat } from "@web-bg/engine";

import { EditError, plainError } from "../edit.js";
import type { Edit } from "../edit.js";
import { addAttribute, addPiece } from "../edits/pieces.js";
import { setCopiesOnTable } from "../edits/table.js";
import { defaultPieceName, pieceDisplayName } from "../tree/actions.js";
import { sheetColumns } from "./columns.js";
import type { SheetColumn } from "./columns.js";
import { parseBooleanText, parseNumberText } from "./values.js";

export interface PastePosition {
  row: number;
  column: number;
}

export interface PasteProblem {
  row: number;
  column: number;
  text: string;
  reason: string;
  sheetRow?: number;
  sheetColumn?: number;
  pieceName?: string;
  columnName?: string;
}

export interface PastePlan {
  edit: Edit;
  created: number;
  newColumns: string[];
  problems: PasteProblem[];
}

export interface PasteOptions {
  allowHeader?: boolean;
}

interface Target {
  index: number;
  existingId?: EntityId;
  newName?: string;
  type: AttributeType;
}

interface BuildResult {
  project: Project;
  created: number;
  newColumns: string[];
  problems: PasteProblem[];
}

function normalizedHeader(text: string): string {
  return text.trim().toLocaleLowerCase().replace(/\s+/gu, "");
}

function findColumn(columns: readonly SheetColumn[], text: string): SheetColumn | undefined {
  const wanted = normalizedHeader(text);
  if (wanted === "cardface") return columns.find((column) => column.kind === "face");
  return columns.find((column) => normalizedHeader(column.name) === wanted);
}

function inferType(values: readonly string[]): AttributeType {
  const present = values.filter((value) => value.trim() !== "");
  if (present.length > 0 && present.every((value) => parseNumberText(value) !== null)) {
    return "number";
  }
  if (present.length > 0 && present.every((value) => parseBooleanText(value) !== null)) {
    return "boolean";
  }
  return "string";
}

function uniqueName(name: string, used: ReadonlySet<string>): string {
  const base = name.trim() || "Column";
  let candidate = base;
  let suffix = 2;
  while (used.has(normalizedHeader(candidate))) {
    candidate = `${base} ${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function hasHeader(
  cells: readonly (readonly string[])[],
  columns: readonly SheetColumn[],
  pieceCount: number,
  at: PastePosition,
): boolean {
  if (pieceCount === 0 && at.row === 0 && at.column === 0 && columns[0]?.kind === "name") {
    return true;
  }
  const first = cells[0] ?? [];
  if (first.length === 0) return false;
  const matches = first.filter((cell) => findColumn(columns, cell) !== undefined).length;
  return matches >= 2 || matches === first.length;
}

function makeTargets(
  columns: readonly SheetColumn[],
  cells: readonly (readonly string[])[],
  data: readonly (readonly string[])[],
  at: PastePosition,
  header: boolean,
): { targets: Target[]; newColumns: string[] } {
  const width = Math.max(0, ...cells.map((row) => row.length));
  const used = new Set(columns.map((column) => normalizedHeader(column.name)));
  const newNames = new Map<string, string>();
  const newColumns: string[] = [];
  const targets: Target[] = [];
  for (let index = 0; index < width; index += 1) {
    const heading = header ? (cells[0]?.[index] ?? "") : "";
    if (header && heading.trim() === "") continue;
    const existing = header ? findColumn(columns, heading) : columns[at.column + index];
    if (existing !== undefined) {
      targets.push({ index, existingId: existing.id, type: "string" });
      continue;
    }
    const key = normalizedHeader(heading || `Column ${at.column + index + 1}`);
    const previous = newNames.get(key);
    if (previous !== undefined) {
      targets.push({
        index,
        newName: previous,
        type: inferType(data.map((row) => row[index] ?? "")),
      });
      continue;
    }
    const base = heading.trim() || `Column ${at.column + index + 1}`;
    const name = uniqueName(base, used);
    used.add(normalizedHeader(name));
    newNames.set(key, name);
    newColumns.push(name);
    targets.push({
      index,
      newName: name,
      type: inferType(data.map((row) => row[index] ?? "")),
    });
  }
  return { targets, newColumns };
}

function problemReason(
  cause: unknown,
  column: SheetColumn,
  text: string,
  project: Project,
): string {
  if (cause instanceof EditError) {
    if (column.kind === "face") return `Unknown card face “${text}”.`;
    if (column.kind === "starts" && /zone/i.test(cause.message)) {
      return `Unknown starting zone “${text}”.`;
    }
    return cause.message;
  }
  return plainError(cause, project);
}

function buildPaste(
  project: Project,
  layoutId: EntityId,
  kind: ComponentType,
  cells: readonly (readonly string[])[],
  at: PastePosition,
  seats: readonly Seat[],
  allowHeader: boolean,
): BuildResult {
  if (at.row < 0 || at.column < 0) throw new EditError("Choose a cell to paste into.");
  const columns = sheetColumns(project, kind, seats);
  const pieces = project.componentDefinitions.filter((piece) => piece.type === kind);
  if (cells.length === 0 || cells.every((row) => row.length === 0)) {
    return { project, created: 0, newColumns: [], problems: [] };
  }
  const header = allowHeader && hasHeader(cells, columns, pieces.length, at);
  const data = header ? cells.slice(1) : cells;
  const { targets, newColumns } = makeTargets(columns, cells, data, at, header);
  let next = project;
  let created = 0;
  const problems: PasteProblem[] = [];
  const hasCopies = targets.some((target) => target.existingId === "copies");
  const firstZone = next.layouts.find((layout) => layout.id === layoutId)?.zones[0];
  const lastRow = data.length === 0 ? -1 : at.row + data.length - 1;
  while (
    lastRow >= 0 &&
    next.componentDefinitions.filter((piece) => piece.type === kind).length <= lastRow
  ) {
    const row = next.componentDefinitions.filter((piece) => piece.type === kind).length;
    const nameTarget = targets.find((target) => target.existingId === "name");
    const suppliedName =
      nameTarget === undefined ? "" : (data[row - at.row]?.[nameTarget.index] ?? "");
    const name = suppliedName.trim() === "" ? defaultPieceName(next, kind) : suppliedName;
    next = addPiece(next, kind, name);
    const id = next.componentDefinitions.at(-1)!.id;
    created += 1;
    if (kind === "card" && !hasCopies && firstZone !== undefined) {
      next = setCopiesOnTable(next, layoutId, id, 1, { zoneId: firstZone.id });
    }
  }
  const ensured = new Set<string>();
  for (const target of targets) {
    if (target.newName === undefined || ensured.has(target.newName)) continue;
    if (!next.componentDefinitions.some((piece) => piece.type === kind)) continue;
    next = addAttribute(next, kind, target.newName, target.type);
    ensured.add(target.newName);
  }
  const currentPieces = next.componentDefinitions.filter((piece) => piece.type === kind);
  const currentColumns = sheetColumns(next, kind, seats);
  for (let rowIndex = 0; rowIndex < data.length; rowIndex += 1) {
    const piece = currentPieces[at.row + rowIndex];
    if (piece === undefined) continue;
    for (const target of targets) {
      const column =
        currentColumns.find((candidate) => candidate.id === target.existingId) ??
        currentColumns.find(
          (candidate) => candidate.kind === "attribute" && candidate.name === target.newName,
        );
      if (column === undefined) continue;
      const text = data[rowIndex]?.[target.index] ?? "";
      try {
        next = column.write(next, layoutId, piece.id, text);
      } catch (cause) {
        problems.push({
          row: header ? rowIndex + 1 : rowIndex,
          column: target.index,
          text,
          reason: problemReason(cause, column, text, next),
          sheetRow: at.row + rowIndex,
          sheetColumn: currentColumns.findIndex((candidate) => candidate.id === column.id),
          pieceName: pieceDisplayName(next, piece.id),
          columnName: column.name,
        });
      }
    }
  }
  return { project: next, created, newColumns, problems };
}

/** Parse spreadsheet TSV, including quoted tabs, line breaks, and doubled quotes. */
export function parseTable(text: string): string[][] {
  if (text === "") return [[""]];
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  let endedWithBreak = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]!;
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += character;
      }
      endedWithBreak = false;
      continue;
    }
    if (character === '"' && cell === "") {
      quoted = true;
      endedWithBreak = false;
    } else if (character === "\t") {
      rows.at(-1)!.push(cell);
      cell = "";
      endedWithBreak = false;
    } else if (character === "\r" || character === "\n") {
      rows.at(-1)!.push(cell);
      rows.push([]);
      cell = "";
      endedWithBreak = true;
      if (character === "\r" && text[index + 1] === "\n") index += 1;
    } else {
      cell += character;
      endedWithBreak = false;
    }
  }
  rows.at(-1)!.push(cell);
  const last = rows.at(-1);
  if (endedWithBreak && last?.length === 1 && last[0] === "") rows.pop();
  return rows;
}

/** Serialize cells so parseTable returns the same rectangle, including empty rows. */
export function formatTable(cells: readonly (readonly string[])[]): string {
  const quote = (cell: string): string =>
    /[\t"\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  return `${cells.map((row) => row.map(quote).join("\t")).join("\n")}\n`;
}

/** Plan one atomic paste. Expected cell errors are returned as problems. */
export function planPaste(
  project: Project,
  layoutId: EntityId,
  kind: ComponentType,
  cells: readonly (readonly string[])[],
  at: PastePosition,
  seats: readonly Seat[] = [],
  options: PasteOptions = {},
): PastePlan {
  const allowHeader = options.allowHeader !== false;
  const planned = buildPaste(project, layoutId, kind, cells, at, seats, allowHeader);
  return {
    edit: (current) =>
      current === project
        ? planned.project
        : buildPaste(current, layoutId, kind, cells, at, seats, allowHeader).project,
    created: planned.created,
    newColumns: planned.newColumns,
    problems: planned.problems,
  };
}
