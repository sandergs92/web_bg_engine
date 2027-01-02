import type { TablePalette } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";
import type { SceneCountItem, SceneLabelItem, ScenePinItem } from "../types.js";
import { roundedRect, setFont } from "./primitives.js";
import { drawSymbol, isSymbol } from "./symbols.js";

export type DrawLabelItem = SceneLabelItem | SceneCountItem | ScenePinItem;

export interface DrawLabelInput {
  item: DrawLabelItem;
  palette: TablePalette;
}

function ellipsize(context: CanvasRenderingContext2D, text: string, width: number): string {
  if (width <= 0) return "";
  if (context.measureText(text).width <= width) return text;
  const characters = Array.from(text);
  let low = 0;
  let high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const candidate = `${characters.slice(0, middle).join("")}…`;
    if (context.measureText(candidate).width <= width) low = middle;
    else high = middle - 1;
  }
  return low === 0 ? "" : `${characters.slice(0, low).join("")}…`;
}

function pill(
  context: CanvasRenderingContext2D,
  box: DrawLabelItem["box"],
  palette: TablePalette,
): void {
  context.fillStyle = palette.surface;
  roundedRect(context, box, box.height / 2);
  context.fill();
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  roundedRect(context, box, box.height / 2);
  context.stroke();
}

function drawName(
  context: CanvasRenderingContext2D,
  item: SceneLabelItem,
  palette: TablePalette,
): void {
  if (item.cellName === true) {
    setFont(context, Number.parseFloat(tokens.type.caption.size), "medium");
    context.fillStyle = palette.text2;
    context.textAlign = item.align ?? "left";
    context.textBaseline = "middle";
    const x = item.align === "center" ? item.box.x + item.box.width / 2 : item.box.x;
    context.fillText(item.text, x, item.box.y + item.box.height / 2);
    return;
  }
  const player = item.player;
  const badgeWidth = player === undefined ? 0 : 20;
  if (player !== undefined) {
    const seat = palette.seats[player.seatIndex % palette.seats.length] ?? {
      fill: palette.accent,
      text: palette.onAccent,
    };
    context.save();
    context.fillStyle = seat.fill;
    roundedRect(context, { x: item.box.x, y: item.box.y + 1, width: 16, height: 16 }, 8);
    context.fill();
    setFont(context, Number.parseFloat(tokens.type.caption.size), "bold");
    context.fillStyle = seat.text;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(player.badge, item.box.x + 8, item.box.y + 9);
    context.restore();
  }
  setFont(context, player === undefined ? 13 : 12, item.mapLabel === true ? "semibold" : "medium");
  context.fillStyle = palette.text2;
  context.textAlign = "left";
  context.textBaseline = "middle";
  const text = ellipsize(context, item.text, Math.max(0, item.box.width - badgeWidth));
  if (text.length > 0) {
    const x = item.box.x + badgeWidth;
    const y = item.box.y + item.box.height / 2;
    if (item.halo === true) {
      context.save();
      context.strokeStyle = palette.zone;
      context.lineWidth = 2;
      context.strokeText(text, x, y);
      context.restore();
    }
    context.fillText(text, x, y);
  }
}

function drawCount(
  context: CanvasRenderingContext2D,
  item: SceneCountItem,
  palette: TablePalette,
): void {
  pill(context, item.box, palette);
  setFont(context, 13, "regular");
  context.fillStyle = palette.text;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const text = ellipsize(context, item.text, item.box.width - (item.cell === undefined ? 12 : 8));
  if (text.length > 0) {
    context.fillText(text, item.box.x + item.box.width / 2, item.box.y + item.box.height / 2);
  }
}

function drawPart(
  context: CanvasRenderingContext2D,
  item: ScenePinItem,
  palette: TablePalette,
): void {
  if (item.part === null) return;
  const x = item.box.x + 8;
  const width = Math.max(0, item.box.width - 16);
  const y = item.box.y + item.box.height - 6;
  context.fillStyle = palette.border;
  roundedRect(context, { x, y, width, height: 4 }, 2);
  context.fill();
  context.fillStyle = palette.accent;
  roundedRect(context, { x, y, width: width * item.part, height: 4 }, 2);
  context.fill();
}

function drawPin(
  context: CanvasRenderingContext2D,
  item: ScenePinItem,
  palette: TablePalette,
): void {
  pill(context, item.box, palette);
  const icon = item.icon !== null && isSymbol(item.icon) ? item.icon : null;
  const picture = item.icon?.startsWith("asset:") === true ? item.icon : null;
  const hasIcon = item.icon !== null;
  const iconWidth = hasIcon ? 18 : 0;
  const gap = hasIcon ? 4 : 0;
  const startX = item.box.x + 8 + iconWidth + gap;
  const available = Math.max(0, item.box.x + item.box.width - 8 - startX);
  setFont(context, 13, "regular");
  const labelWidth = context.measureText(item.label).width;
  setFont(context, 13, "bold");
  const valueWidth = context.measureText(item.text).width;
  const separator = item.label.length > 0 ? 6 : 0;
  let label = item.label;
  let value = item.text;
  if (labelWidth + separator + valueWidth > available + 1) {
    const labelRoom = Math.max(0, available - valueWidth - separator);
    setFont(context, 13, "regular");
    label = ellipsize(context, label, labelRoom);
    const actualLabel = context.measureText(label).width;
    setFont(context, 13, "bold");
    value = ellipsize(context, value, Math.max(0, available - actualLabel - separator));
  }
  const centerY = item.part === null ? item.box.y + item.box.height / 2 : item.box.y + 9;
  if (icon !== null || picture !== null) {
    const size = 14;
    drawSymbol(
      context,
      picture ?? icon!,
      {
        x: item.box.x + 8,
        y: centerY - size / 2,
        width: size,
        height: size,
      },
      palette.text2,
    );
  }
  if (icon === null && picture === null && item.icon !== null) {
    setFont(context, 13, "regular");
    context.fillStyle = palette.text2;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(ellipsize(context, item.icon, 18), item.box.x + 15, centerY);
  }
  let x = startX;
  if (label.length > 0) {
    setFont(context, 13, "regular");
    context.fillStyle = palette.text2;
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillText(label, x, centerY);
    x += context.measureText(label).width + separator;
  }
  if (value.length > 0) {
    setFont(context, 13, "bold");
    context.fillStyle = palette.text;
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillText(value, x, centerY);
  }
  drawPart(context, item, palette);
}

/** Draw zone names, counts and derived-value pins at screen-size typography. */
export function drawLabel(context: CanvasRenderingContext2D, input: DrawLabelInput): void {
  const { item, palette } = input;
  if (item.kind === "label") {
    drawName(context, item, palette);
    return;
  }
  if (item.kind === "count") {
    drawCount(context, item, palette);
    return;
  }
  drawPin(context, item, palette);
}
