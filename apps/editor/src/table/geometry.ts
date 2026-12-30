import type { CellAddress, GridSide, Point, Size, ZoneDefinition } from "@web-bg/engine";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CellSideBand {
  side: GridSide;
  colour: string;
  polygon: Point[];
}

export interface CellGeometry {
  cell: CellAddress;
  box: Box;
  polygon?: Point[];
  bands?: CellSideBand[];
  /** Number of pieces in a hex cell; the top piece is laid out separately. */
  count?: number;
}

export function required<T>(value: T | undefined, message: string): T {
  if (value === undefined) throw new Error(message);
  return value;
}

export function inset(box: Box, amount: number): Box {
  const x = Math.min(amount, box.width / 2),
    y = Math.min(amount, box.height / 2);
  return {
    x: box.x + x,
    y: box.y + y,
    width: Math.max(0, box.width - 2 * x),
    height: Math.max(0, box.height - 2 * y),
  };
}

export function bounds(shape: ZoneDefinition["shape"]): Box {
  if (shape.kind === "rectangle")
    return { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
  if (shape.points.length === 0) throw new Error("Polygon zone must contain at least one point.");
  const xs = shape.points.map((point) => point.x),
    ys = shape.points.map((point) => point.y),
    x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function polygonFor(shape: ZoneDefinition["shape"], box: Box, scale = 1): Point[] {
  if (shape.kind === "rectangle")
    return [
      { x: box.x, y: box.y },
      { x: box.x + box.width, y: box.y },
      { x: box.x + box.width, y: box.y + box.height },
      { x: box.x, y: box.y + box.height },
    ];
  const local = bounds(shape);
  return shape.points.map((point) => ({
    x: box.x + (point.x - local.x) * scale,
    y: box.y + (point.y - local.y) * scale,
  }));
}

export function fit(size: Size, width: number, height: number): { size: Size; scale: number } {
  if (size.width <= 0 || size.height <= 0) return { size: { width: 0, height: 0 }, scale: 0 };
  const scale = Math.min(1, Math.max(0, width) / size.width, Math.max(0, height) / size.height);
  return { size: { width: size.width * scale, height: size.height * scale }, scale };
}

export function sameRectangle(a: ZoneDefinition["shape"], b: ZoneDefinition["shape"]): boolean {
  const left = bounds(a),
    right = bounds(b);
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}

export function inside(point: Point, polygon: readonly Point[]): boolean {
  let result = false;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = required(polygon[index], "Missing polygon point"),
      b = required(polygon[(index + 1) % polygon.length], "Missing polygon point");
    const cross = (point.x - a.x) * (b.y - a.y) - (point.y - a.y) * (b.x - a.x);
    if (
      Math.abs(cross) <= 1e-9 &&
      point.x >= Math.min(a.x, b.x) &&
      point.x <= Math.max(a.x, b.x) &&
      point.y >= Math.min(a.y, b.y) &&
      point.y <= Math.max(a.y, b.y)
    )
      return true;
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      result = !result;
  }
  return result;
}

export function centroid(polygon: readonly Point[]): Point {
  if (polygon.length === 0) return { x: 0, y: 0 };
  let area = 0,
    x = 0,
    y = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = required(polygon[index], "Missing polygon point"),
      b = required(polygon[(index + 1) % polygon.length], "Missing polygon point"),
      cross = a.x * b.y - b.x * a.y;
    area += cross;
    x += (a.x + b.x) * cross;
    y += (a.y + b.y) * cross;
  }
  if (Math.abs(area) < 1e-9) {
    const sum = polygon.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), {
      x: 0,
      y: 0,
    });
    return { x: sum.x / polygon.length, y: sum.y / polygon.length };
  }
  return { x: x / (3 * area), y: y / (3 * area) };
}

export function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}
