import type { CellAddress, GameState, JsonValue, Point } from "@web-bg/engine";
import type { Box } from "./layout.js";
import { derivedEntries } from "./pins.js";
import type { DerivedEntry } from "./pins.js";
import type { SceneMarkItem, ScreenZone } from "./types.js";

function centre(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function lineFor(boxes: readonly Box[]): [Point, Point] | null {
  if (boxes.length < 3) return null;
  const firstBox = boxes[0];
  const lastBox = boxes[boxes.length - 1];
  if (firstBox === undefined || lastBox === undefined) return null;
  const first = centre(firstBox);
  const last = centre(lastBox);
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const length = Math.hypot(dx, dy);
  for (const box of boxes) {
    const point = centre(box);
    const distance =
      length === 0
        ? Math.hypot(point.x - first.x, point.y - first.y)
        : Math.abs(dy * (point.x - first.x) - dx * (point.y - first.y)) / length;
    if (distance > 4) return null;
  }
  return [first, last];
}

function lists(value: JsonValue): JsonValue[][] | null {
  if (!Array.isArray(value)) return null;
  const nested = value.some((item) => Array.isArray(item));
  if (nested && !value.every((item) => Array.isArray(item))) return null;
  if (nested) return value as JsonValue[][];
  return [value];
}

function cellOf(value: JsonValue): CellAddress | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, JsonValue>;
  if (typeof record.row !== "number" || typeof record.column !== "number") return null;
  return { row: record.row, column: record.column };
}

function cellBoxes(
  entry: DerivedEntry,
  zones: readonly ScreenZone[],
  zoneId: string,
  cell: CellAddress,
  state: GameState,
): Box[] {
  const result: Box[] = [];
  for (const zone of zones) {
    if (zone.layout.zoneId !== zoneId && zone.layout.definition.id !== zoneId) continue;
    if (entry.seatId !== null) {
      const instance = state.zones.find((candidate) => candidate.id === zone.layout.zoneId);
      if (instance?.seatId !== entry.seatId) continue;
    }
    for (const candidate of zone.cells) {
      if (candidate.cell.row === cell.row && candidate.cell.column === cell.column) {
        result.push(candidate.box);
      }
    }
  }
  return result;
}

function boxesForList(
  state: GameState,
  zones: readonly ScreenZone[],
  entry: DerivedEntry,
  list: readonly JsonValue[],
  defaultZoneId: string | null,
): Box[] {
  const result: Box[] = [];
  for (const reference of list) {
    if (typeof reference === "string") {
      for (const zone of zones) {
        for (const piece of zone.pieces) {
          if (piece.layout.componentId === reference) result.push(piece.box);
        }
      }
      continue;
    }
    if (typeof reference !== "object" || reference === null || Array.isArray(reference)) continue;
    const record = reference as Record<string, JsonValue>;
    if (typeof record.zoneId === "string" && record.cell !== undefined) {
      const cell = cellOf(record.cell);
      if (cell !== null) {
        result.push(...cellBoxes(entry, zones, record.zoneId, cell, state));
      }
      continue;
    }
    if (defaultZoneId !== null && record.zoneId === undefined && record.cell === undefined) {
      const cell = cellOf(record);
      if (cell !== null) {
        result.push(...cellBoxes(entry, zones, defaultZoneId, cell, state));
      }
    }
  }
  return result;
}

/** Turn visible component and cell references into highlight marks. */
export function makeMarks(
  state: GameState,
  zones: readonly ScreenZone[],
  values: Record<string, JsonValue>,
): SceneMarkItem[] {
  const result: SceneMarkItem[] = [];
  for (const entry of derivedEntries(state, values)) {
    const highlight = entry.definition.highlight;
    const defaultZoneId =
      typeof highlight === "object" && highlight !== null ? highlight.zoneId : null;
    if (highlight !== true && defaultZoneId === null) continue;
    const valueLists = lists(entry.value);
    if (valueLists === null) continue;
    for (const [listIndex, list] of valueLists.entries()) {
      const boxes = boxesForList(state, zones, entry, list, defaultZoneId);
      if (boxes.length === 0) continue;
      result.push({
        kind: "mark",
        id: `mark:${entry.definition.id}:${listIndex}`,
        boxes,
        line: lineFor(boxes),
      });
    }
  }
  return result;
}
