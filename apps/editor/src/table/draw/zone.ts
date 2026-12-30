import type { Point } from "@web-bg/engine";
import type { TablePalette } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";
import type { Box } from "../layout.js";
import { roundedPolygon, roundedRect, setFont } from "./primitives.js";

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
  polygon?: readonly Point[];
  bands?: readonly { colour: string; polygon: readonly Point[] }[];
  count?: number;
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

export function polygonPath(context: CanvasRenderingContext2D, points: readonly Point[]): void {
  const first = points[0];
  if (first === undefined) return;
  context.beginPath();
  context.moveTo(first.x, first.y);
  for (const point of points.slice(1)) context.lineTo(point.x, point.y);
  context.closePath();
}

function drawCellCount(
  context: CanvasRenderingContext2D,
  box: Box,
  count: number,
  palette: TablePalette,
): void {
  const width = Math.min(tokens.tableStage.cellCountWidth, box.width * 0.35);
  const height = Math.min(tokens.tableStage.cellCountHeight, box.height * 0.25);
  const badge = {
    x: box.x + box.width * 0.65 - width / 2,
    y: box.y + box.height / 2 - height / 2,
    width,
    height,
  };
  context.save();
  context.fillStyle = palette.surface;
  roundedRect(context, badge, height / 2);
  context.fill();
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  roundedRect(context, badge, height / 2);
  context.stroke();
  setFont(context, Number.parseFloat(tokens.type.caption.size), "bold");
  context.fillStyle = palette.text;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(count), badge.x + width / 2, badge.y + height / 2);
  context.restore();
}

/** Inset square cells by one pixel; hex cells share their exact polygon edges. */
export function drawCell(context: CanvasRenderingContext2D, input: DrawCellInput): void {
  const { box, palette } = input;
  if (box.width <= 2 || box.height <= 2) return;
  if (input.polygon !== undefined) {
    context.save();
    context.fillStyle = palette.zone;
    polygonPath(context, input.polygon);
    context.fill();
    for (const band of input.bands ?? []) {
      context.fillStyle = band.colour;
      polygonPath(context, band.polygon);
      context.fill();
    }
    context.strokeStyle = palette.zoneLine;
    context.lineWidth = 1;
    polygonPath(context, input.polygon);
    context.stroke();
    context.restore();
    if (input.count !== undefined && input.count > 1) {
      drawCellCount(context, box, input.count, palette);
    }
    return;
  }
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
  for (const band of input.bands ?? []) {
    context.fillStyle = band.colour;
    polygonPath(context, band.polygon);
    context.fill();
  }
  context.strokeStyle = palette.zoneLine;
  context.lineWidth = 1;
  roundedRect(context, inset, radius);
  context.stroke();
}
