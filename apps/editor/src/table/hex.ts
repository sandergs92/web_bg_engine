import { gridCells } from "@web-bg/engine";
import type { CellAddress, GridSide, Point, ZoneDefinition } from "@web-bg/engine";
import { centroid } from "./geometry.js";
import type { Box, CellGeometry, CellSideBand } from "./geometry.js";

const SQRT3 = Math.sqrt(3);
const EDGE_INDICES: Record<GridSide, readonly (readonly [number, number])[]> = {
  top: [
    [5, 0],
    [0, 1],
  ],
  bottom: [
    [2, 3],
    [3, 4],
  ],
  left: [[5, 4]],
  right: [[1, 2]],
};

function pointsAt(points: readonly Point[], indices: readonly number[]): Point[] {
  return indices.map((index) => points[index]!);
}

function polygonBox(points: readonly Point[]): Box {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
  };
}

/** Vertices run clockwise from the top corner of a pointy-topped hexagon. */
export function hexVertices(centre: Point, radius: number): Point[] {
  return [
    { x: centre.x, y: centre.y - radius },
    { x: centre.x + (SQRT3 * radius) / 2, y: centre.y - radius / 2 },
    { x: centre.x + (SQRT3 * radius) / 2, y: centre.y + radius / 2 },
    { x: centre.x, y: centre.y + radius },
    { x: centre.x - (SQRT3 * radius) / 2, y: centre.y + radius / 2 },
    { x: centre.x - (SQRT3 * radius) / 2, y: centre.y - radius / 2 },
  ];
}

function unitCell(cell: CellAddress): { centre: Point; polygon: Point[] } {
  const centre = {
    x: cell.column * SQRT3 - (cell.row * SQRT3) / 2,
    y: cell.row * 1.5,
  };
  return { centre, polygon: hexVertices(centre, 1) };
}

function inwardNormal(polygon: readonly Point[], a: Point, b: Point): Point {
  const centre = centroid(polygon);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { x: 0, y: 0 };
  let x = -dy / length;
  let y = dx / length;
  if ((centre.x - a.x) * x + (centre.y - a.y) * y < 0) {
    x = -x;
    y = -y;
  }
  return { x, y };
}

function clipLine(
  polygon: readonly Point[],
  a: Point,
  normal: Point,
  limit: number,
  below: boolean,
): Point[] {
  if (polygon.length === 0) return [];
  const distance = (point: Point): number =>
    (point.x - a.x) * normal.x + (point.y - a.y) * normal.y;
  const inside = (point: Point): boolean =>
    below ? distance(point) <= limit + 1e-9 : distance(point) >= -1e-9;
  const result: Point[] = [];
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index]!;
    const next = polygon[(index + 1) % polygon.length]!;
    const currentInside = inside(current);
    const nextInside = inside(next);
    if (currentInside) result.push(current);
    if (currentInside === nextInside) continue;
    const denominator = distance(next) - distance(current);
    if (Math.abs(denominator) < 1e-12) continue;
    const amount = (limit - distance(current)) / denominator;
    result.push({
      x: current.x + (next.x - current.x) * amount,
      y: current.y + (next.y - current.y) * amount,
    });
  }
  return result;
}

function strip(polygon: readonly Point[], a: Point, b: Point, width: number): Point[] {
  const normal = inwardNormal(polygon, a, b);
  return clipLine(polygon, a, normal, width, true);
}

export function clipToConvex(subject: readonly Point[], clip: readonly Point[]): Point[] {
  let result = [...subject];
  for (let index = 0; index < clip.length; index += 1) {
    const a = clip[index]!;
    const b = clip[(index + 1) % clip.length]!;
    const normal = inwardNormal(clip, a, b);
    result = clipLine(result, a, normal, 0, false);
    if (result.length === 0) break;
  }
  return result;
}

function edgeStrips(
  polygon: readonly Point[],
  side: GridSide,
  width: number,
  clip?: readonly Point[],
): Point[][] {
  return EDGE_INDICES[side]
    .map(([from, to]) => strip(polygon, polygon[from]!, polygon[to]!, width))
    .map((part) => (clip === undefined ? part : clipToConvex(part, clip)))
    .filter((part) => part.length >= 3);
}

function cornerHalves(
  polygon: readonly Point[],
  cell: CellAddress,
  grid: ZoneDefinition["grid"],
  sides: NonNullable<ZoneDefinition["sides"]>,
): { first: Point[]; second: Point[]; firstSide: GridSide } | null {
  if (grid === undefined) return null;
  const top = cell.row === 0 && sides.top !== undefined;
  const bottom = cell.row === grid.rows - 1 && sides.bottom !== undefined;
  const left = cell.column === 0 && sides.left !== undefined;
  const right = cell.column === grid.columns - 1 && sides.right !== undefined;
  const count = Number(top) + Number(bottom) + Number(left) + Number(right);
  if (count !== 2) return null;
  if (top && left) {
    return {
      first: pointsAt(polygon, [5, 0, 1, 2]),
      second: pointsAt(polygon, [5, 2, 3, 4]),
      firstSide: "top",
    };
  }
  if (top && right) {
    return {
      first: pointsAt(polygon, [1, 4, 5, 0]),
      second: pointsAt(polygon, [1, 2, 3, 4]),
      firstSide: "top",
    };
  }
  if (bottom && left) {
    return {
      first: pointsAt(polygon, [4, 1, 2, 3]),
      second: pointsAt(polygon, [4, 5, 0, 1]),
      firstSide: "bottom",
    };
  }
  if (bottom && right) {
    return {
      first: pointsAt(polygon, [2, 3, 4, 5]),
      second: pointsAt(polygon, [2, 5, 0, 1]),
      firstSide: "bottom",
    };
  }
  return null;
}

function bandsForCell(
  definition: ZoneDefinition,
  cell: CellAddress,
  polygon: readonly Point[],
  box: Box,
): CellSideBand[] | undefined {
  const sides = definition.sides;
  const grid = definition.grid;
  if (sides === undefined || grid === undefined) return undefined;
  const present: GridSide[] = [];
  if (cell.row === 0 && sides.top !== undefined) present.push("top");
  if (cell.row === grid.rows - 1 && sides.bottom !== undefined) present.push("bottom");
  if (cell.column === 0 && sides.left !== undefined) present.push("left");
  if (cell.column === grid.columns - 1 && sides.right !== undefined) present.push("right");
  if (present.length === 0) return undefined;
  const width = box.width * 0.08;
  const halves = cornerHalves(polygon, cell, grid, sides);
  const result: CellSideBand[] = [];
  for (const side of present) {
    const first = halves !== null && halves.firstSide === side;
    const second = halves !== null && halves.firstSide !== side;
    const clip = first ? halves!.first : second ? halves!.second : undefined;
    for (const polygonPart of edgeStrips(polygon, side, width, clip)) {
      result.push({ side, colour: sides[side]!, polygon: polygonPart });
    }
  }
  return result.length === 0 ? undefined : result;
}

/** Lay out regular hexagons, reserving room for names outside the left and bottom edges. */
export function hexGridCells(
  definition: ZoneDefinition,
  box: Box,
  includeMissing = false,
): CellGeometry[] {
  const grid = definition.grid;
  if (grid === undefined) return [];
  const addresses = includeMissing
    ? gridCells({ ...definition, grid: { ...grid, missing: [] } })
    : gridCells(definition);
  if (addresses.length === 0 || box.width <= 0 || box.height <= 0) return [];
  const units = addresses.map((cell) => ({ cell, ...unitCell(cell) }));
  const allPoints = units.flatMap((unit) => unit.polygon);
  const bounds = polygonBox(allPoints);
  const leftGutter = definition.cellNames === undefined ? 0 : SQRT3 * 0.7;
  const bottomGutter = definition.cellNames === undefined ? 0 : 2 * 0.45;
  const totalWidth = bounds.width + leftGutter;
  const totalHeight = bounds.height + bottomGutter;
  const scale = Math.min(box.width / totalWidth, box.height / totalHeight);
  if (!Number.isFinite(scale) || scale <= 0) return [];
  const areaX = box.x + leftGutter * scale;
  const areaY = box.y;
  const areaWidth = box.width - leftGutter * scale;
  const areaHeight = box.height - bottomGutter * scale;
  const originX = areaX + (areaWidth - bounds.width * scale) / 2 - bounds.x * scale;
  const originY = areaY + (areaHeight - bounds.height * scale) / 2 - bounds.y * scale;
  return units.map((unit) => {
    const centre = {
      x: originX + unit.centre.x * scale,
      y: originY + unit.centre.y * scale,
    };
    const polygon = hexVertices(centre, scale);
    const cellBox = polygonBox(polygon);
    const bands = bandsForCell(definition, unit.cell, polygon, cellBox);
    return {
      cell: unit.cell,
      box: cellBox,
      polygon,
      ...(bands === undefined ? {} : { bands }),
    };
  });
}
