import type { Point } from "@web-bg/engine";
import type { TablePalette } from "../../theme/palette.js";
import type { Box } from "../layout.js";
import { roundedPolygon, roundedRect } from "./primitives.js";

export interface DrawZoneInput {
  polygon: readonly Point[];
  box: Box;
  tray: boolean;
  palette: TablePalette;
  helper?: boolean;
}

export interface DrawCellInput {
  box: Box;
  palette: TablePalette;
}

/** Draw a zone surface, including the raised hand tray and its upward shadow. */
export function drawZone(context: CanvasRenderingContext2D, input: DrawZoneInput): void {
  const { polygon, box, tray, palette } = input;
  const radius = Math.min(10, box.width / 4, box.height / 4);
  context.save();
  if (tray) {
    context.shadowColor = palette.border;
    context.shadowBlur = 8;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = -4;
  }
  context.fillStyle = tray ? palette.surface : palette.zone;
  if (tray) roundedRect(context, box, radius);
  else roundedPolygon(context, polygon, radius);
  context.fill();
  context.restore();
  context.save();
  context.strokeStyle = tray ? palette.border : palette.zoneLine;
  context.lineWidth = 1;
  if (input.helper === true) context.setLineDash([6, 4]);
  if (tray) roundedRect(context, box, radius);
  else roundedPolygon(context, polygon, radius);
  context.stroke();
  context.restore();
}

/** Inset cells by one pixel on each side, leaving a two-pixel gap between tiles. */
export function drawCell(context: CanvasRenderingContext2D, input: DrawCellInput): void {
  const { box, palette } = input;
  if (box.width <= 2 || box.height <= 2) return;
  const inset = {
    x: box.x + 1,
    y: box.y + 1,
    width: box.width - 2,
    height: box.height - 2,
  };
  const radius = Math.min(4, inset.width / 4, inset.height / 4);
  context.fillStyle = palette.zone;
  roundedRect(context, inset, radius);
  context.fill();
  context.strokeStyle = palette.zoneLine;
  context.lineWidth = 1;
  roundedRect(context, inset, radius);
  context.stroke();
}
