import type { TablePalette } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";
import type { SceneSheetCellItem, SceneSheetItem, SceneSheetTextItem } from "../types.js";
import { roundedRect, setFont } from "./primitives.js";

export function drawSheet(
  context: CanvasRenderingContext2D,
  item: SceneSheetItem,
  palette: TablePalette,
  hoveredRowId?: string,
): void {
  context.save();
  context.fillStyle = palette.surface;
  roundedRect(context, item.box, 6);
  context.fill();
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  roundedRect(context, item.box, 6);
  context.stroke();
  const hoveredRow = item.rows.find(({ row }) => row.id === hoveredRowId);
  if (hoveredRow !== undefined) {
    context.globalAlpha = 0.65;
    context.fillStyle = palette.surface2;
    context.fillRect(
      hoveredRow.box.x,
      hoveredRow.box.y,
      hoveredRow.box.width,
      hoveredRow.box.height,
    );
    context.globalAlpha = 1;
  }
  const actor = item.columns.find((column) => column.seatId === item.actorSeatId);
  if (actor !== undefined) {
    context.globalAlpha = 0.07;
    context.fillStyle = palette.accent;
    context.fillRect(actor.box.x, actor.box.y, actor.box.width, actor.box.height);
    context.globalAlpha = 1;
  }
  const firstRow = item.rows[0];
  if (firstRow !== undefined) {
    context.strokeStyle = palette.border;
    context.beginPath();
    context.moveTo(item.box.x, firstRow.box.y);
    context.lineTo(item.box.x + item.box.width, firstRow.box.y);
    context.stroke();
  }
  for (const { row, box } of item.rows) {
    context.strokeStyle = palette.border;
    context.globalAlpha = row.kind === "total" ? 0.9 : 0.45;
    context.lineWidth = row.kind === "total" ? 2 : 1;
    context.beginPath();
    context.moveTo(item.box.x, box.y);
    context.lineTo(item.box.x + item.box.width, box.y);
    context.stroke();
  }
  context.restore();
}

export function drawSheetText(
  context: CanvasRenderingContext2D,
  item: SceneSheetTextItem,
  palette: TablePalette,
): void {
  context.save();
  if (item.role === "player" && item.badge === true) {
    const seat = palette.seats[(item.colour ?? 0) % palette.seats.length]!;
    const radius = Math.max(
      2,
      Math.min(Number.parseFloat(tokens.play.seatAvatarSize) / 2, item.box.height / 2 - 2),
    );
    const x = item.box.x + radius;
    const y = item.box.y + item.box.height / 2;
    context.fillStyle = seat.fill;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = seat.text;
    setFont(context, item.size, "semibold");
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(item.text, x, y);
    context.restore();
    return;
  }
  if (item.role === "player" && item.colour !== undefined) {
    const seat = palette.seats[item.colour % palette.seats.length];
    if (seat !== undefined) {
      context.fillStyle = seat.fill;
      context.fillRect(item.box.x - 10, item.box.y + 5, 4, Math.max(0, item.box.height - 10));
    }
  }
  context.fillStyle = item.role === "row" ? palette.text2 : palette.text;
  setFont(context, item.size, item.semibold === true ? "semibold" : item.bold ? "bold" : "regular");
  context.textAlign = "left";
  context.textBaseline = "middle";
  const offset = item.role === "player" ? 0 : 2;
  context.fillText(item.text, item.box.x + offset, item.box.y + item.box.height / 2);
  context.restore();
}

export function drawSheetCell(
  context: CanvasRenderingContext2D,
  item: SceneSheetCellItem,
  palette: TablePalette,
  states: {
    hovered: boolean;
    focused: boolean;
    actionable: boolean;
    changed: boolean;
    changedAlpha?: number;
  },
): void {
  context.save();
  if (states.actionable) {
    context.globalAlpha = tokens.play.sheetLegalAlpha;
    context.fillStyle = palette.legal;
    context.fillRect(item.box.x + 1, item.box.y + 1, item.box.width - 2, item.box.height - 2);
  }
  const changedAlpha = states.changedAlpha ?? (states.changed ? 1 : 0);
  if (changedAlpha > 0) {
    context.globalAlpha = changedAlpha * tokens.play.sheetChangeAlpha;
    context.fillStyle = palette.accent;
    context.fillRect(item.box.x + 1, item.box.y + 1, item.box.width - 2, item.box.height - 2);
  }
  context.globalAlpha = 1;
  if (states.actionable && (states.hovered || states.focused)) {
    context.strokeStyle = palette.accent;
    context.lineWidth = 2;
    roundedRect(
      context,
      {
        x: item.box.x + 1,
        y: item.box.y + 1,
        width: item.box.width - 2,
        height: item.box.height - 2,
      },
      3,
    );
    context.stroke();
  }
  context.globalAlpha = item.preview ? tokens.play.sheetPreviewAlpha : 1;
  context.fillStyle = palette.text;
  setFont(context, item.size, item.bold ? "bold" : "regular");
  context.textAlign = "right";
  context.textBaseline = "middle";
  context.fillText(
    item.text,
    item.box.x + item.box.width - item.padding,
    item.box.y + item.box.height / 2,
  );
  context.restore();
  if (states.focused) {
    context.save();
    context.strokeStyle = palette.accent;
    context.lineWidth = 2;
    roundedRect(
      context,
      {
        x: item.box.x - 2,
        y: item.box.y - 2,
        width: item.box.width + 4,
        height: item.box.height + 4,
      },
      5,
    );
    context.stroke();
    context.restore();
  }
}
