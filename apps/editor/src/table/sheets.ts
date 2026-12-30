import type { GameState, JsonValue, PlayerView, SeatId, Size } from "@web-bg/engine";
import { formatValue } from "../eventSentences.js";
import { seatAvatar } from "../play/seatStyle.js";
import { toScreen } from "./camera.js";
import type { Camera } from "./camera.js";
import type { Box, SheetLayout } from "./layout.js";
import type { SceneItem, SceneSheetCellItem, SceneSheetItem, SceneSheetTextItem } from "./types.js";

export function sheetCellId(sheetId: string, rowId: string, seatId: string): string {
  return `sheetCell:${sheetId}:${rowId}:${seatId}`;
}

/** A sheet action is available only while its whole cell can be seen and clicked. */
export function sheetCellVisible(box: Box, size: Size): boolean {
  return (
    box.height >= 16 &&
    box.x >= 0 &&
    box.y >= 0 &&
    box.x + box.width <= size.width &&
    box.y + box.height <= size.height
  );
}

function ellipsize(
  text: string,
  width: number,
  size: number,
  bold: boolean,
  measure: (text: string, size: number, bold: boolean) => number,
): string {
  if (measure(text, size, bold) <= width) return text;
  const characters = Array.from(text);
  for (let length = characters.length; length > 0; length -= 1) {
    const candidate = `${characters.slice(0, length).join("")}…`;
    if (measure(candidate, size, bold) <= width) return candidate;
  }
  return measure("…", size, bold) <= width ? "…" : "";
}

function textItem(
  id: string,
  sheetId: string,
  full: string,
  box: Box,
  role: SceneSheetTextItem["role"],
  size: number,
  bold: boolean,
  measure: (text: string, size: number, bold: boolean) => number,
  colour?: number,
): SceneSheetTextItem {
  return {
    kind: "sheetText",
    id,
    sheetId,
    text: ellipsize(full, Math.max(0, box.width), size, bold, measure),
    full,
    box,
    role,
    size,
    bold,
    ...(colour === undefined ? {} : { colour }),
  };
}

export interface CellValue {
  value: JsonValue | null;
  text: string;
  preview: boolean;
}

export function sheetCellValue(
  state: GameState,
  view: PlayerView | null,
  values: Record<string, JsonValue>,
  row: SheetLayout["rows"][number],
  seat: PlayerView["seats"][number],
): CellValue {
  if (row.kind === "heading") return { value: null, text: "", preview: false };
  let value: JsonValue | null = null;
  let present = false;
  if (row.valueId !== undefined) {
    const key = `${row.valueId}::${seat.id}`;
    if (Object.hasOwn(values, key)) {
      value = values[key] ?? null;
      present = value !== null;
    }
  } else if (row.attributeId !== undefined) {
    const attribute = seat.attributes.find(
      (candidate) => candidate.definitionId === row.attributeId || candidate.id === row.attributeId,
    );
    if (attribute !== undefined) {
      value = attribute.value;
      present = value !== null;
    }
  }
  let preview = false;
  if (!present && row.previewId !== undefined) {
    const key = `${row.previewId}::${seat.id}`;
    if (Object.hasOwn(values, key)) {
      const previewValue = values[key] ?? null;
      if (previewValue !== null) {
        value = previewValue;
        present = true;
        preview = true;
      }
    }
  }
  if (!present) return { value: null, text: "", preview: false };
  return {
    value,
    text: formatValue(state, value, view === null ? {} : { visible: view }),
    preview,
  };
}

/** Build the paper, its labels and its values in screen coordinates. */
export function makeSheetItems(input: {
  state: GameState;
  layout: SheetLayout[];
  view: PlayerView | null;
  viewer: SeatId | null;
  actor?: SeatId | null;
  values: Record<string, JsonValue>;
  sheetView?: PlayerView | null;
  sheetValues?: Record<string, JsonValue>;
  camera: Camera;
  measure: (text: string, size: number, bold: boolean) => number;
}): SceneItem[] {
  const view = input.sheetView === undefined ? input.view : input.sheetView;
  const values = input.sheetValues ?? input.values;
  const seats = view?.seats ?? input.state.seats;
  const actor = input.actor === undefined ? input.viewer : input.actor;
  const result: SceneItem[] = [];
  for (const sheet of input.layout) {
    const box = toScreen(input.camera, sheet.box);
    const titleHeight = Math.min(box.height * 0.14, 36);
    const headerHeight = Math.min(box.height * 0.16, 30);
    const rowHeight =
      sheet.rows.length === 0 ? 0 : (box.height - titleHeight - headerHeight) / sheet.rows.length;
    const padding = Math.max(2, Math.min(10, box.width * 0.018));
    const rowSize = Math.max(12, Math.min(18, rowHeight * 0.58));
    const longestLabel = sheet.rows.reduce(
      (longest, row) => Math.max(longest, input.measure(row.label, rowSize, row.kind !== "line")),
      0,
    );
    const labelWidth =
      seats.length === 0 ? box.width : Math.min(box.width * 0.45, longestLabel + padding * 2);
    const columnWidth = seats.length === 0 ? 0 : (box.width - labelWidth) / seats.length;
    const columns = seats.map((seat, index) => ({
      seatId: seat.id,
      colour: index,
      box: {
        x: box.x + labelWidth + index * columnWidth,
        y: box.y + titleHeight,
        width: columnWidth,
        height: box.height - titleHeight,
      },
    }));
    const rows = sheet.rows.map((row, index) => ({
      row,
      box: {
        x: box.x,
        y: box.y + titleHeight + headerHeight + index * rowHeight,
        width: box.width,
        height: rowHeight,
      },
    }));
    const sheetItem: SceneSheetItem = {
      kind: "sheet",
      id: `sheet:${sheet.id}`,
      sheetId: sheet.id,
      box,
      rows,
      columns,
      actorSeatId: actor,
    };
    result.push(sheetItem);
    const titleSize = Math.max(12, Math.min(20, titleHeight * 0.55));
    result.push(
      textItem(
        `sheetText:${sheet.id}:title`,
        sheet.id,
        sheet.name,
        {
          x: box.x + padding,
          y: box.y,
          width: Math.max(0, box.width - padding * 2),
          height: titleHeight,
        },
        "title",
        titleSize,
        true,
        input.measure,
      ),
    );
    const headerMetrics = columns.map((column) => {
      const seat = seats.find((candidate) => candidate.id === column.seatId);
      const headerSize = Math.max(12, Math.min(18, column.box.width * 0.2, headerHeight * 0.52));
      const headerPadding = Math.max(2, Math.min(12, column.box.width * 0.04));
      const fits =
        seat === undefined ||
        input.measure(seat.displayName, headerSize, true) <= column.box.width - headerPadding * 2;
      return { column, seat, headerSize, headerPadding, fits };
    });
    const useBadges = headerMetrics.some((metric) => !metric.fits);
    for (const { column, seat, headerSize, headerPadding } of headerMetrics) {
      if (seat === undefined) continue;
      const playerItem = textItem(
        `sheetText:${sheet.id}:player:${seat.id}`,
        sheet.id,
        seat.displayName,
        {
          x: column.box.x + headerPadding,
          y: box.y + titleHeight,
          width: Math.max(0, column.box.width - headerPadding * 2),
          height: headerHeight,
        },
        "player",
        headerSize,
        false,
        input.measure,
        column.colour,
      );
      playerItem.semibold = true;
      if (useBadges) {
        const index = input.state.seats.findIndex((candidate) => candidate.id === seat.id);
        playerItem.text = seatAvatar(input.state, Math.max(0, index));
        playerItem.badge = true;
      }
      result.push(playerItem);
    }
    for (const { row, box: rowBox } of rows) {
      const headingGap = row.kind === "heading" ? Math.min(6, rowBox.height * 0.15) : 0;
      const labelBox = {
        x: rowBox.x + padding,
        y: rowBox.y + headingGap,
        width: Math.max(0, labelWidth - padding * 2),
        height: Math.max(0, rowBox.height - headingGap),
      };
      const labelItem = textItem(
        `sheetText:${sheet.id}:row:${row.id}`,
        sheet.id,
        row.label,
        labelBox,
        "row",
        rowSize,
        row.kind === "total",
        input.measure,
      );
      labelItem.rowId = row.id;
      labelItem.semibold = row.kind === "heading";
      result.push(labelItem);
      if (row.kind === "heading") continue;
      for (const column of columns) {
        const seat = seats.find((candidate) => candidate.id === column.seatId);
        if (seat === undefined) continue;
        const cell = sheetCellValue(input.state, view, values, row, seat);
        const cellBox = {
          x: column.box.x,
          y: rowBox.y,
          width: column.box.width,
          height: rowBox.height,
        };
        const cellSize = rowSize;
        const cellPadding = Math.max(4, Math.min(12, cellBox.width * 0.2));
        const cellText = ellipsize(
          cell.text,
          Math.max(0, cellBox.width - cellPadding * 2),
          cellSize,
          row.kind === "total",
          input.measure,
        );
        const item: SceneSheetCellItem = {
          kind: "sheetCell",
          id: sheetCellId(sheet.id, row.id, seat.id),
          sheetId: sheet.id,
          rowId: row.id,
          seatId: seat.id,
          rowLabel: row.label,
          text: cellText,
          full: cell.text.length === 0 ? row.label : `${row.label}: ${cell.text}`,
          box: cellBox,
          preview: cell.preview,
          value: cell.value,
          size: cellSize,
          bold: row.kind === "total",
          padding: cellPadding,
        };
        result.push(item);
      }
    }
  }
  return result;
}
