import type { Point } from "@web-bg/engine";
import { boxInsidePolygon, centroid, inside } from "./geometry.js";
import type { Box } from "./geometry.js";

export interface RegionSize {
  readonly width: number;
  readonly height: number;
}

export interface RegionPile extends RegionSize {
  readonly single: boolean;
}

export interface RegionLimits {
  readonly largest: number;
  readonly smallestHeight: number;
}

export interface RegionPlacement {
  readonly name: Readonly<Box> | null;
  readonly boxes: readonly Readonly<Box>[];
}

interface MutableRegionPlacement {
  name: Box | null;
  boxes: Box[];
}

interface RelativeBox extends Box {
  index: number;
}

interface Chord {
  left: number;
  right: number;
}

const GRID_POINTS = 24;
const BORDER_CLEARANCE = 4;
const EPSILON = 0.000001;
const REGION_CACHE_LIMIT = 32;
const regionCache = new Map<string, RegionPlacement>();

function finiteBox(box: Box): boolean {
  return (
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width >= 0 &&
    box.height >= 0
  );
}

function positive(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function finitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function shapeBounds(polygon: readonly Point[]): Box {
  if (polygon.length === 0) return { x: 0, y: 0, width: 1, height: 1 };
  const xs = polygon.map((point) => point.x);
  const ys = polygon.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x,
    y,
    width: Math.max(0.001, Math.max(...xs) - x),
    height: Math.max(0.001, Math.max(...ys) - y),
  };
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= EPSILON) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function distanceToBox(point: Point, box: Box): number {
  const dx = Math.max(box.x - point.x, 0, point.x - box.x - box.width);
  const dy = Math.max(box.y - point.y, 0, point.y - box.y - box.height);
  return Math.hypot(dx, dy);
}

function corners(box: Box): Point[] {
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];
}

/** The distance from a complete box to the polygon border, or -1 when it is outside. */
function borderDistance(box: Box, polygon: readonly Point[]): number {
  if (!boxInsidePolygon(box, polygon)) return -1;
  const boxCorners = corners(box);
  let minimum = Number.POSITIVE_INFINITY;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index]!;
    const b = polygon[(index + 1) % polygon.length]!;
    minimum = Math.min(minimum, distanceToBox(a, box), distanceToBox(b, box));
    for (const corner of boxCorners) minimum = Math.min(minimum, distanceToSegment(corner, a, b));
  }
  return Number.isFinite(minimum) ? minimum : -1;
}

function horizontalChords(polygon: readonly Point[], y: number): Chord[] {
  const intersections: number[] = [];
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index]!;
    const b = polygon[(index + 1) % polygon.length]!;
    if (a.y === b.y) continue;
    if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
      const t = (y - a.y) / (b.y - a.y);
      intersections.push(a.x + t * (b.x - a.x));
    }
  }
  intersections.sort((a, b) => a - b);
  const result: Chord[] = [];
  for (let index = 0; index + 1 < intersections.length; index += 2) {
    const left = intersections[index]!;
    const right = intersections[index + 1]!;
    if (right - left > EPSILON) result.push({ left, right });
  }
  return result;
}

/** Put the name on the longest usable horizontal chord in the upper third. */
function placeName(
  polygon: readonly Point[],
  bounds: Box,
  size: RegionSize,
  avoid: readonly Box[],
): Box | null {
  const width = positive(size.width, 1);
  const height = positive(size.height, 1);
  const upper = bounds.y + bounds.height / 3;
  const low = bounds.y + BORDER_CLEARANCE + height / 2;
  const high = upper - height / 2;
  if (high < low) return null;
  let best: { box: Box; chord: number } | null = null;
  for (let step = 0; step <= 48; step += 1) {
    const y = low + ((high - low) * step) / 48;
    for (const chord of horizontalChords(polygon, y)) {
      const chordWidth = chord.right - chord.left;
      const boxWidth = Math.min(width, chordWidth - BORDER_CLEARANCE * 2);
      if (boxWidth <= 0) continue;
      const box = {
        x: (chord.left + chord.right) / 2 - boxWidth / 2,
        y: y - height / 2,
        width: boxWidth,
        height,
      };
      if (borderDistance(box, polygon) < BORDER_CLEARANCE - EPSILON) continue;
      if (avoid.some((obstacle) => overlaps(box, obstacle))) continue;
      if (
        best === null ||
        chordWidth > best.chord + EPSILON ||
        (Math.abs(chordWidth - best.chord) <= EPSILON &&
          box.width * box.height > best.box.width * best.box.height)
      ) {
        best = { box, chord: chordWidth };
      }
    }
  }
  return best?.box ?? null;
}

function splitLines(indices: readonly number[], piles: readonly RegionPile[]): number[][] {
  if (indices.length < 2) return [[...indices]];
  let best: { top: number[]; bottom: number[]; difference: number } | null = null;
  for (let split = 1; split < indices.length; split += 1) {
    const top = indices.slice(0, split);
    const bottom = indices.slice(split);
    const width = (line: readonly number[]): number =>
      line.reduce((sum, index) => sum + positive(piles[index]!.width, 1), 0);
    const topWidth = width(top);
    const bottomWidth = width(bottom);
    const difference = Math.abs(topWidth - bottomWidth);
    if (best === null || difference < best.difference - EPSILON) {
      best = { top, bottom, difference };
    }
  }
  if (best === null) return [[...indices]];
  const topWidth = best.top.reduce((sum, index) => sum + positive(piles[index]!.width, 1), 0);
  const bottomWidth = best.bottom.reduce((sum, index) => sum + positive(piles[index]!.width, 1), 0);
  return topWidth >= bottomWidth ? [best.top, best.bottom] : [best.bottom, best.top];
}

/** One line, then two pile lines; other single figures always form a line below. */
function blocksFor(piles: readonly RegionPile[]): number[][][] {
  const pilesIndices = piles.map((_, index) => index);
  const regular = pilesIndices.filter((index) => !piles[index]!.single);
  const singles = pilesIndices.filter((index) => piles[index]!.single);
  if (regular.length === 0) {
    if (singles.length < 2) return [[singles]];
    return [[singles], splitLines(singles, piles)];
  }
  const first: number[][] = [regular];
  if (singles.length > 0) first.push(singles);
  const blocks: number[][][] = [first];
  if (regular.length > 1) {
    const second = [...splitLines(regular, piles)];
    if (singles.length > 0) second.push(singles);
    blocks.push(second);
  }
  return blocks;
}

function scaledDimension(value: number, factor: number): number {
  const scaled = positive(value, 1) * factor;
  return Number.isFinite(scaled) ? Math.max(4, scaled) : 4;
}

function scaledPiles(piles: readonly RegionPile[], factor: number): RegionPile[] {
  return piles.map((pile) => ({
    width: scaledDimension(pile.width, factor),
    height: scaledDimension(pile.height, factor),
    single: pile.single,
  }));
}

function horizontalGap(first: RegionPile, second: RegionPile, overlap: boolean): number {
  const width = Math.min(first.width, second.width);
  return overlap ? -width / 3 : width * 0.25;
}

function lineWidth(
  line: readonly number[],
  piles: readonly RegionPile[],
  overlap: boolean,
): number {
  let width = 0;
  for (const [position, index] of line.entries()) {
    width += piles[index]!.width;
    if (position > 0) width += horizontalGap(piles[line[position - 1]!]!, piles[index]!, overlap);
  }
  return width;
}

function verticalGap(
  first: readonly number[],
  second: readonly number[],
  piles: readonly RegionPile[],
  overlap: boolean,
): number {
  const widths = [...first, ...second].map((index) => piles[index]!.width);
  const width = Math.min(...widths);
  return overlap ? -width / 3 : width * 0.25;
}

/** Lay out one block around (0, 0), retaining each pile's input index. */
function layoutBlock(
  lines: readonly (readonly number[])[],
  piles: readonly RegionPile[],
  overlap: boolean,
): RelativeBox[] {
  const widths = lines.map((line) => lineWidth(line, piles, overlap));
  const heights = lines.map((line) => Math.max(...line.map((index) => piles[index]!.height)));
  let totalHeight = heights.reduce((sum, height) => sum + height, 0);
  for (let index = 1; index < lines.length; index += 1) {
    totalHeight += verticalGap(lines[index - 1]!, lines[index]!, piles, overlap);
  }
  let y = -totalHeight / 2;
  const result: RelativeBox[] = [];
  for (const [lineIndex, line] of lines.entries()) {
    let x = -widths[lineIndex]! / 2;
    for (const [position, index] of line.entries()) {
      const pile = piles[index]!;
      result.push({
        index,
        x,
        y,
        width: pile.width,
        height: pile.height,
      });
      if (position + 1 < line.length) {
        x += pile.width + horizontalGap(pile, piles[line[position + 1]!]!, overlap);
      }
    }
    if (lineIndex + 1 < lines.length) {
      y += heights[lineIndex]! + verticalGap(line, lines[lineIndex + 1]!, piles, overlap);
    }
  }
  return result;
}

function overlaps(first: Box, second: Box): boolean {
  return (
    first.x < second.x + second.width - EPSILON &&
    second.x < first.x + first.width - EPSILON &&
    first.y < second.y + second.height - EPSILON &&
    second.y < first.y + first.height - EPSILON
  );
}

function boxesFit(
  boxes: readonly Box[],
  polygon: readonly Point[],
  name: Box | null,
  allowOverlap: boolean,
  avoid: readonly Box[],
): boolean {
  const nameBottom = name === null ? Number.NEGATIVE_INFINITY : name.y + name.height;
  for (const box of boxes) {
    if (box.y < nameBottom + BORDER_CLEARANCE - EPSILON) return false;
    if (!boxInsidePolygon(box, polygon)) return false;
    if (avoid.some((obstacle) => overlaps(box, obstacle))) return false;
  }
  if (!allowOverlap) {
    for (let first = 0; first < boxes.length; first += 1) {
      for (let second = first + 1; second < boxes.length; second += 1) {
        if (overlaps(boxes[first]!, boxes[second]!)) return false;
      }
    }
  }
  return true;
}

function placementGrid(polygon: readonly Point[], bounds: Box, name: Box | null): Point[] {
  const points: Point[] = [];
  const freePoints: Point[] = [];
  const nameBottom = name === null ? Number.NEGATIVE_INFINITY : name.y + name.height;
  for (let row = 0; row < GRID_POINTS; row += 1) {
    for (let column = 0; column < GRID_POINTS; column += 1) {
      const point = {
        x: bounds.x + (bounds.width * column) / (GRID_POINTS - 1),
        y: bounds.y + (bounds.height * row) / (GRID_POINTS - 1),
      };
      if (!inside(point, polygon)) continue;
      points.push(point);
      if (point.y >= nameBottom + BORDER_CLEARANCE) freePoints.push(point);
    }
  }
  const centre = centroid(polygon);
  const target =
    freePoints.length === 0
      ? {
          x: bounds.x + bounds.width / 2,
          y: name === null ? centre.y : (name.y + name.height + bounds.y + bounds.height) / 2,
        }
      : {
          x: freePoints.reduce((sum, point) => sum + point.x, 0) / freePoints.length,
          y: freePoints.reduce((sum, point) => sum + point.y, 0) / freePoints.length,
        };
  return points.sort(
    (a, b) =>
      (a.x - target.x) ** 2 +
        (a.y - target.y) ** 2 -
        ((b.x - target.x) ** 2 + (b.y - target.y) ** 2) ||
      a.y - b.y ||
      a.x - b.x,
  );
}

function descendingFactors(largest: number, target: number): number[] {
  const result: number[] = [];
  let factor = largest;
  for (let step = 0; step < 128 && factor > target + EPSILON; step += 1) {
    result.push(factor);
    factor *= 0.95;
  }
  if (result.length === 0 || result.at(-1)! > target + EPSILON) result.push(target);
  return result;
}

function search(
  polygon: readonly Point[],
  bounds: Box,
  blocks: readonly (readonly (readonly number[])[])[],
  piles: readonly RegionPile[],
  factors: readonly number[],
  name: Box | null,
  grid: readonly Point[],
  overlap: boolean,
  avoid: readonly Box[],
): Box[] | null {
  const orderedFactors = [...factors].sort((a, b) => b - a);
  for (const factor of orderedFactors) {
    const scaled = scaledPiles(piles, factor);
    const probe = scaled.reduce((smallest, pile) =>
      pile.width * pile.height < smallest.width * smallest.height ? pile : smallest,
    );
    const probeFits = grid.some((point) =>
      boxesFit(
        [
          {
            x: point.x - probe.width / 2,
            y: point.y - probe.height / 2,
            width: probe.width,
            height: probe.height,
          },
        ],
        polygon,
        name,
        false,
        avoid,
      ),
    );
    // A box that cannot fit even alone cannot make a multi-box block fit.
    if (!probeFits) continue;
    for (const block of blocks) {
      const relative = layoutBlock(block, scaled, overlap);
      if (relative.length === 0) return [];
      const width =
        Math.max(...relative.map((box) => box.x + box.width)) -
        Math.min(...relative.map((box) => box.x));
      const height =
        Math.max(...relative.map((box) => box.y + box.height)) -
        Math.min(...relative.map((box) => box.y));
      if (width > bounds.width + EPSILON || height > bounds.height + EPSILON) continue;
      for (const point of grid) {
        const boxes = relative.map((box) => ({
          index: box.index,
          box: {
            x: point.x + box.x,
            y: point.y + box.y,
            width: box.width,
            height: box.height,
          },
        }));
        if (
          !boxesFit(
            boxes.map((entry) => entry.box),
            polygon,
            name,
            overlap,
            avoid,
          )
        )
          continue;
        return boxes.sort((a, b) => a.index - b.index).map((entry) => entry.box);
      }
    }
  }
  return null;
}

function borderDistanceAt(point: Point, polygon: readonly Point[]): number {
  let minimum = Number.POSITIVE_INFINITY;
  for (let index = 0; index < polygon.length; index += 1) {
    minimum = Math.min(
      minimum,
      distanceToSegment(point, polygon[index]!, polygon[(index + 1) % polygon.length]!),
    );
  }
  return minimum;
}

function farthestPoint(polygon: readonly Point[], bounds: Box): Point {
  const centre = centroid(polygon);
  let best = centre;
  let bestDistance = inside(centre, polygon) ? borderDistanceAt(centre, polygon) : -1;
  for (let row = 0; row < GRID_POINTS; row += 1) {
    for (let column = 0; column < GRID_POINTS; column += 1) {
      const point = {
        x: bounds.x + (bounds.width * column) / (GRID_POINTS - 1),
        y: bounds.y + (bounds.height * row) / (GRID_POINTS - 1),
      };
      if (!inside(point, polygon)) continue;
      const distance = borderDistanceAt(point, polygon);
      if (
        distance > bestDistance + EPSILON ||
        (Math.abs(distance - bestDistance) <= EPSILON &&
          Math.hypot(point.x - centre.x, point.y - centre.y) <
            Math.hypot(best.x - centre.x, best.y - centre.y))
      ) {
        best = point;
        bestDistance = distance;
      }
    }
  }
  return best;
}

function fallbackBoxes(piles: readonly RegionPile[], point: Point, largest: number): Box[] {
  const factor = positive(largest, 1);
  return piles.map((pile) => {
    const width = scaledDimension(pile.width, factor);
    const height = scaledDimension(pile.height, factor);
    return { x: point.x - width / 2, y: point.y - height / 2, width, height };
  });
}

function freezePlacement(result: MutableRegionPlacement): RegionPlacement {
  return Object.freeze({
    name: result.name === null ? null : Object.freeze({ ...result.name }),
    boxes: Object.freeze(result.boxes.map((box) => Object.freeze({ ...box }))),
  });
}

/**
 * Place a region name and equal-piece piles using only pixel geometry.
 * The largest factor carries the camera scale, so thin regions still have a finite fallback.
 */
function computeRegion(
  inputPolygon: readonly Point[],
  nameSize: RegionSize,
  inputPiles: readonly RegionPile[],
  limits: RegionLimits,
  avoid: readonly Box[],
): MutableRegionPlacement {
  const polygon = inputPolygon.filter(finitePoint);
  const shape =
    polygon.length >= 3
      ? polygon
      : [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ];
  const bounds = shapeBounds(shape);
  const name = placeName(shape, bounds, nameSize, avoid);
  const piles = inputPiles.map((pile) => ({
    width: positive(pile.width, 1),
    height: positive(pile.height, 1),
    single: pile.single === true,
  }));
  if (piles.length === 0) return { name, boxes: [] };
  const largest = positive(limits.largest, 1);
  const smallestHeight = Math.max(4, positive(limits.smallestHeight, 4));
  const smallestBaseHeight = Math.min(...piles.map((pile) => pile.height));
  const smallestFactor = smallestHeight / smallestBaseHeight;
  const blocks = blocksFor(piles);
  const grid = placementGrid(shape, bounds, name);
  const normalFactors = descendingFactors(largest, Math.min(largest, smallestFactor));
  const normal = search(shape, bounds, blocks, piles, normalFactors, name, grid, false, avoid);
  if (normal !== null) return { name, boxes: normal };
  const overlapping = search(shape, bounds, blocks, piles, normalFactors, name, grid, true, avoid);
  if (overlapping !== null) return { name, boxes: overlapping };
  const belowFactors = descendingFactors(
    Math.min(largest, smallestFactor),
    Math.min(Math.min(largest, smallestFactor), 4 / smallestBaseHeight),
  );
  const below = search(shape, bounds, blocks, piles, belowFactors, name, grid, false, avoid);
  if (below !== null) return { name, boxes: below };
  const boxes = fallbackBoxes(
    piles,
    farthestPoint(shape, bounds),
    Math.min(largest, 4 / smallestBaseHeight),
  );
  if (name !== null && boxes.length > 0) {
    const shift = name.y + name.height + BORDER_CLEARANCE - Math.min(...boxes.map((box) => box.y));
    if (shift > 0) for (const box of boxes) box.y += shift;
  }
  return { name, boxes };
}

/** Place once per identical region input, with a small bounded LRU cache. */
export function placeRegion(
  inputPolygon: readonly Point[],
  nameSize: RegionSize,
  inputPiles: readonly RegionPile[],
  limits: RegionLimits,
  inputAvoid: readonly Box[] = [],
): RegionPlacement {
  const avoid = inputAvoid.filter(finiteBox);
  const key = JSON.stringify([inputPolygon, nameSize, inputPiles, limits, avoid]);
  const cached = regionCache.get(key);
  if (cached !== undefined) {
    regionCache.delete(key);
    regionCache.set(key, cached);
    return cached;
  }
  const result = freezePlacement(computeRegion(inputPolygon, nameSize, inputPiles, limits, avoid));
  regionCache.set(key, result);
  if (regionCache.size > REGION_CACHE_LIMIT) {
    const oldest = regionCache.keys().next().value;
    if (oldest !== undefined) regionCache.delete(oldest);
  }
  return result;
}
