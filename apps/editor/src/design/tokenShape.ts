import type { Point } from "@web-bg/engine";

import type { Box } from "../table/layout.js";

export const defaultCustomShape: Point[] = [
  { x: 0, y: 0 },
  { x: 20, y: 0 },
  { x: 10, y: 20 },
];

function insetFor(box: Box): number {
  return Math.min(2, box.width / 4, box.height / 4);
}

/** Convert a screen delta to the token's millimetre coordinates. */
export function customDelta(points: readonly Point[], box: Box, delta: Point): Point {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const width = Math.max(...xs) - Math.min(...xs) || 1;
  const height = Math.max(...ys) - Math.min(...ys) || 1;
  const inset = insetFor(box);
  return {
    x: (delta.x * width) / Math.max(0.001, box.width - inset * 2),
    y: (delta.y * height) / Math.max(0.001, box.height - inset * 2),
  };
}

/** Convert a screen point back to the token's millimetre coordinates. */
export function customPointFromScreen(point: Point, points: readonly Point[], box: Box): Point {
  const xs = points.map((candidate) => candidate.x);
  const ys = points.map((candidate) => candidate.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left || 1;
  const height = Math.max(...ys) - top || 1;
  const inset = insetFor(box);
  return {
    x: left + ((point.x - box.x - inset) / Math.max(0.001, box.width - inset * 2)) * width,
    y: top + ((point.y - box.y - inset) / Math.max(0.001, box.height - inset * 2)) * height,
  };
}

export function moveCustomPoints(points: readonly Point[], delta: Point): Point[] {
  return points.map((point) => ({ x: point.x + delta.x, y: point.y + delta.y }));
}
