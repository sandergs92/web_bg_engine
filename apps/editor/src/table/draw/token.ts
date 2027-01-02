import type { ComponentAppearance, Point } from "@web-bg/engine";
import type { TablePalette } from "../../theme/palette.js";
import type { Box } from "../layout.js";
import { contextShade, roundedRect } from "./primitives.js";
import { drawSymbol } from "./symbols.js";

export { shade } from "./primitives.js";

export interface DrawTokenInput {
  appearance: Extract<ComponentAppearance, { kind: "token" }>;
  box: Box;
  palette: TablePalette;
}

function polygon(context: CanvasRenderingContext2D, points: readonly Point[]): void {
  const first = points[0];
  if (first === undefined) return;
  context.beginPath();
  context.moveTo(first.x, first.y);
  for (const point of points.slice(1)) context.lineTo(point.x, point.y);
  context.closePath();
}

function fillEdge(context: CanvasRenderingContext2D, color: string, edge: string): void {
  context.fillStyle = color;
  context.fill();
  context.strokeStyle = edge;
  context.lineWidth = 1.5;
  context.stroke();
}

function circlePath(context: CanvasRenderingContext2D, box: Box, inset: number): void {
  const radius = Math.max(0, Math.min(box.width, box.height) / 2 - inset);
  context.beginPath();
  context.arc(box.x + box.width / 2, box.y + box.height / 2, radius, 0, Math.PI * 2);
}

function crossPath(
  context: CanvasRenderingContext2D,
  box: Box,
  margin: number,
  stroke: number,
): void {
  const size = Math.min(box.width, box.height);
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const reach = Math.max(0, size / 2 - margin - stroke / 2);
  context.beginPath();
  context.moveTo(centerX - reach, centerY - reach);
  context.lineTo(centerX + reach, centerY + reach);
  context.moveTo(centerX + reach, centerY - reach);
  context.lineTo(centerX - reach, centerY + reach);
}

function ringPath(
  context: CanvasRenderingContext2D,
  box: Box,
  margin: number,
  stroke: number,
): void {
  const size = Math.min(box.width, box.height);
  const radius = Math.max(0, size / 2 - margin - stroke / 2);
  context.beginPath();
  context.arc(box.x + box.width / 2, box.y + box.height / 2, radius, 0, Math.PI * 2);
}

function strokeShape(
  context: CanvasRenderingContext2D,
  color: string,
  edge: string,
  width: number,
  path: () => void,
): void {
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = edge;
  context.lineWidth = width + 1.5;
  path();
  context.stroke();
  context.strokeStyle = color;
  context.lineWidth = width;
  path();
  context.stroke();
  context.restore();
}

function pawn(context: CanvasRenderingContext2D, box: Box): void {
  const x = box.x + box.width / 2;
  const top = box.y + box.height * 0.08;
  const bottom = box.y + box.height * 0.92;
  const radius = Math.min(box.width, box.height) * 0.19;
  context.beginPath();
  context.arc(x, top + radius, radius, 0, Math.PI * 2);
  context.moveTo(x - radius * 0.65, top + radius * 1.65);
  context.bezierCurveTo(
    x - radius * 0.55,
    top + radius * 2.5,
    x - box.width * 0.22,
    bottom - box.height * 0.18,
    x - box.width * 0.28,
    bottom - box.height * 0.08,
  );
  context.lineTo(x + box.width * 0.28, bottom - box.height * 0.08);
  context.bezierCurveTo(
    x + box.width * 0.22,
    bottom - box.height * 0.18,
    x + radius * 0.55,
    top + radius * 2.5,
    x + radius * 0.65,
    top + radius * 1.65,
  );
  context.closePath();
}

function meeple(context: CanvasRenderingContext2D, box: Box): void {
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const unit = Math.min(box.width, box.height);
  context.beginPath();
  context.arc(x, box.y + unit * 0.2, unit * 0.14, 0, Math.PI * 2);
  context.moveTo(x - unit * 0.12, box.y + unit * 0.34);
  context.lineTo(x - unit * 0.42, box.y + unit * 0.48);
  context.lineTo(x - unit * 0.25, box.y + unit * 0.62);
  context.lineTo(x - unit * 0.34, box.y + unit * 0.9);
  context.lineTo(x + unit * 0.34, box.y + unit * 0.9);
  context.lineTo(x + unit * 0.25, box.y + unit * 0.62);
  context.lineTo(x + unit * 0.42, box.y + unit * 0.48);
  context.lineTo(x + unit * 0.12, box.y + unit * 0.34);
  context.closePath();
  context.moveTo(x - unit * 0.18, y + unit * 0.18);
  context.lineTo(x + unit * 0.18, y + unit * 0.18);
}

export function customPoints(appearance: DrawTokenInput["appearance"], box: Box): Point[] {
  const points = appearance.customShape ?? [];
  if (points.length < 3) {
    return [
      { x: box.x + 2, y: box.y + 2 },
      { x: box.x + box.width - 2, y: box.y + 2 },
      { x: box.x + box.width / 2, y: box.y + box.height - 2 },
    ];
  }
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const width = right - left || 1;
  const height = bottom - top || 1;
  const inset = Math.min(2, box.width / 4, box.height / 4);
  return points.map((point) => ({
    x: box.x + inset + ((point.x - left) / width) * (box.width - inset * 2),
    y: box.y + inset + ((point.y - top) / height) * (box.height - inset * 2),
  }));
}

function cylinder(context: CanvasRenderingContext2D, box: Box, color: string, edge: string): void {
  const inset = Math.min(3, box.width / 4, box.height / 4);
  const left = box.x + inset;
  const right = box.x + box.width - inset;
  const top = box.y + inset + box.height * 0.08;
  const bottom = box.y + box.height - inset - box.height * 0.08;
  const radiusX = (right - left) / 2;
  const radiusY = Math.max(1, (bottom - top) * 0.12);
  const centerX = (left + right) / 2;
  context.beginPath();
  context.moveTo(left, top);
  context.lineTo(left, bottom);
  context.ellipse(centerX, bottom, radiusX, radiusY, 0, Math.PI, 0, true);
  context.lineTo(right, top);
  context.ellipse(centerX, top, radiusX, radiusY, 0, 0, Math.PI, true);
  context.closePath();
  fillEdge(context, color, edge);
  context.beginPath();
  context.ellipse(centerX, top, radiusX, radiusY, 0, 0, Math.PI * 2);
  context.fillStyle = contextShade(context, color, 0.22);
  context.fill();
  context.strokeStyle = edge;
  context.lineWidth = 1.5;
  context.stroke();
}

function cube(context: CanvasRenderingContext2D, box: Box, color: string, edge: string): void {
  const size = Math.min(box.width, box.height);
  const front = size * 0.62;
  const depth = size * 0.18;
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const left = centerX - (front + depth) / 2;
  const top = centerY - (front + depth) / 2;
  const frontBox = {
    x: left + depth,
    y: top + depth,
    width: front,
    height: front,
  };
  polygon(context, [
    { x: frontBox.x, y: frontBox.y },
    { x: frontBox.x + depth, y: frontBox.y - depth },
    { x: frontBox.x + front + depth, y: frontBox.y - depth },
    { x: frontBox.x + front, y: frontBox.y },
  ]);
  fillEdge(context, contextShade(context, color, 0.28), edge);
  polygon(context, [
    { x: frontBox.x + front, y: frontBox.y },
    { x: frontBox.x + front + depth, y: frontBox.y - depth },
    { x: frontBox.x + front + depth, y: frontBox.y + front - depth },
    { x: frontBox.x + front, y: frontBox.y + front },
  ]);
  fillEdge(context, contextShade(context, color, -0.25), edge);
  roundedRect(context, frontBox, Math.max(1, size * 0.06));
  fillEdge(context, color, edge);
}

/** Draw one of the authored token shapes without reading component state. */
export function drawToken(context: CanvasRenderingContext2D, input: DrawTokenInput): void {
  const { appearance, box, palette } = input;
  if (box.width <= 0 || box.height <= 0) return;
  const token = appearance;
  const color = token.color;
  const edge =
    input.palette.dark === true ? input.palette.text2 : contextShade(context, color, -0.28);
  const size = Math.min(box.width, box.height);
  context.save();
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.clip();
  if (token.shape !== "cross" && token.shape !== "ring") {
    context.shadowColor = edge;
    context.shadowBlur = 3;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = 1;
  }
  if (token.shape === "cross" || token.shape === "ring") {
    const margin = size * 0.12;
    const width = size * 0.18;
    const path = () => {
      if (token.shape === "cross") crossPath(context, box, margin, width);
      else ringPath(context, box, margin, width);
    };
    strokeShape(context, color, edge, width, path);
  } else if (token.shape === "disc" || token.shape === "crown") {
    circlePath(context, box, 2);
    fillEdge(context, color, edge);
    context.shadowColor = palette.surface;
    context.shadowBlur = 0;
    context.beginPath();
    context.arc(
      box.x + box.width / 2,
      box.y + box.height / 2,
      Math.max(0, size * 0.32),
      Math.PI * 1.1,
      Math.PI * 1.9,
    );
    context.strokeStyle = contextShade(context, color, 0.35);
    context.lineWidth = 1.5;
    context.stroke();
    if (token.shape === "crown") {
      const symbolSize = size * 0.52;
      drawSymbol(
        context,
        "crown",
        {
          x: box.x + (box.width - symbolSize) / 2,
          y: box.y + (box.height - symbolSize) / 2,
          width: symbolSize,
          height: symbolSize,
        },
        contextShade(context, color, 0.45),
      );
    }
  } else if (token.shape === "square") {
    const inset = Math.min(2, box.width / 4, box.height / 4);
    roundedRect(
      context,
      {
        x: box.x + inset,
        y: box.y + inset,
        width: box.width - inset * 2,
        height: box.height - inset * 2,
      },
      size * 0.16,
    );
    fillEdge(context, color, edge);
  } else if (token.shape === "cube") {
    cube(context, box, color, edge);
  } else if (token.shape === "cylinder") {
    cylinder(context, box, color, edge);
  } else if (token.shape === "pawn") {
    pawn(context, box);
    fillEdge(context, color, edge);
  } else if (token.shape === "meeple") {
    meeple(context, box);
    fillEdge(context, color, edge);
  } else {
    polygon(context, customPoints(token, box));
    fillEdge(context, color, edge);
  }
  context.restore();
}
