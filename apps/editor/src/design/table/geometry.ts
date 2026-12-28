import type { Point, Size, ZoneShape } from "@web-bg/engine";

import { bounds } from "../../table/geometry.js";
import type { Box } from "../../table/geometry.js";

export const MIN_SHAPE_SIZE = 5;
export const ALIGNMENT_DISTANCE_PX = 6;

export type ResizeHandle =
  "top-left" | "top" | "top-right" | "right" | "bottom-right" | "bottom" | "bottom-left" | "left";

export interface SnapGuides {
  vertical: number[];
  horizontal: number[];
}

export interface SnapResult {
  shape: ZoneShape;
  guides: SnapGuides;
}

export type SnapTarget = ZoneShape | Box;
export interface SnapTable {
  x?: number;
  y?: number;
  width: number;
  height: number;
}

export function movePoint(point: Point, delta: Point): Point {
  return { x: point.x + delta.x, y: point.y + delta.y };
}

export function moveShape(shape: ZoneShape, delta: Point): ZoneShape {
  if (shape.kind === "rectangle") {
    return { ...shape, x: shape.x + delta.x, y: shape.y + delta.y };
  }
  return {
    kind: "polygon",
    points: shape.points.map((point) => movePoint(point, delta)),
  };
}

function resizedBox(box: Box, handle: ResizeHandle, delta: Point): Box {
  const west = handle === "left" || handle === "top-left" || handle === "bottom-left";
  const east = handle === "right" || handle === "top-right" || handle === "bottom-right";
  const north = handle === "top" || handle === "top-left" || handle === "top-right";
  const south = handle === "bottom" || handle === "bottom-left" || handle === "bottom-right";
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  let x = box.x;
  let y = box.y;
  let width = box.width;
  let height = box.height;
  if (west) {
    x += delta.x;
    width -= delta.x;
  } else if (east) width += delta.x;
  if (north) {
    y += delta.y;
    height -= delta.y;
  } else if (south) height += delta.y;
  if (width < MIN_SHAPE_SIZE) {
    if (west) x = right - MIN_SHAPE_SIZE;
    width = MIN_SHAPE_SIZE;
  }
  if (height < MIN_SHAPE_SIZE) {
    if (north) y = bottom - MIN_SHAPE_SIZE;
    height = MIN_SHAPE_SIZE;
  }
  return { x, y, width, height };
}

export function resizeShape(shape: ZoneShape, handle: ResizeHandle, delta: Point): ZoneShape {
  const old = bounds(shape);
  const next = resizedBox(old, handle, delta);
  if (shape.kind === "rectangle") return { kind: "rectangle", ...next };
  if (old.width <= 0 || old.height <= 0) {
    throw new RangeError("A free shape needs a non-empty bounds.");
  }
  const scaleX = next.width / old.width;
  const scaleY = next.height / old.height;
  return {
    kind: "polygon",
    points: shape.points.map((point) => ({
      x: next.x + (point.x - old.x) * scaleX,
      y: next.y + (point.y - old.y) * scaleY,
    })),
  };
}

/** Insert a point at an edge index, or append it when no index is given. */
export function addPoint(points: readonly Point[], point: Point, index = points.length): Point[] {
  if (!Number.isInteger(index) || index < 0 || index > points.length) {
    throw new RangeError("The point index is outside the free shape.");
  }
  return [...points.slice(0, index), point, ...points.slice(index)];
}

export function removePoint(points: readonly Point[], index: number): Point[] {
  if (points.length <= 3) throw new RangeError("A free shape needs at least three points.");
  if (!Number.isInteger(index) || index < 0 || index >= points.length) {
    throw new RangeError("The point index is outside the free shape.");
  }
  return points.filter((_, candidate) => candidate !== index);
}

function targetBox(target: SnapTarget): Box {
  return "kind" in target ? bounds(target) : target;
}

function tableBox(table: SnapTable): Box {
  return { x: table.x ?? 0, y: table.y ?? 0, width: table.width, height: table.height };
}

function targetLines(boxes: readonly Box[]): { x: number[]; y: number[] } {
  return {
    x: boxes.flatMap((box) => [box.x, box.x + box.width / 2, box.x + box.width]),
    y: boxes.flatMap((box) => [box.y, box.y + box.height / 2, box.y + box.height]),
  };
}

interface AxisSnap {
  delta: number;
  at: number;
}

function bestAxisSnap(
  values: readonly number[],
  targets: readonly number[],
  tolerance: number,
): AxisSnap | null {
  let best: AxisSnap | null = null;
  for (const value of values) {
    for (const target of targets) {
      const delta = target - value;
      if (Math.abs(delta) > tolerance) continue;
      if (best === null || Math.abs(delta) < Math.abs(best.delta)) {
        best = { delta, at: target };
      }
    }
  }
  return best;
}

function gridDelta(value: number, step: number): number {
  return step > 0 ? Math.round(value / step) * step - value : 0;
}

/**
 * Snap a draft by translation. Alignment is measured in screen pixels; guides
 * and all returned geometry remain in millimetres.
 */
export function snap(
  shape: ZoneShape,
  others: readonly SnapTarget[],
  table: SnapTable,
  step: number | Size,
  scale: number,
): SnapResult {
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new RangeError("The table scale must be positive.");
  }
  const box = bounds(shape);
  const lines = targetLines([...others.map(targetBox), tableBox(table)]);
  const tolerance = ALIGNMENT_DISTANCE_PX / scale;
  const stepX = typeof step === "number" ? step : step.width;
  const stepY = typeof step === "number" ? step : step.height;
  const vertical = bestAxisSnap(
    [box.x, box.x + box.width / 2, box.x + box.width],
    lines.x,
    tolerance,
  );
  const horizontal = bestAxisSnap(
    [box.y, box.y + box.height / 2, box.y + box.height],
    lines.y,
    tolerance,
  );
  const dx = vertical?.delta ?? gridDelta(box.x, stepX);
  const dy = horizontal?.delta ?? gridDelta(box.y, stepY);
  return {
    shape: moveShape(shape, { x: dx, y: dy }),
    guides: {
      vertical: vertical === null ? [] : [vertical.at],
      horizontal: horizontal === null ? [] : [horizontal.at],
    },
  };
}
