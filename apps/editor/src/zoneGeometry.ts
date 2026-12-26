import type { EntityId, GameState, Point, SeatId, ZoneShape } from "@web-bg/engine";
import { zoneFrame } from "./tableGeometry.js";
import type { Frame, Viewport } from "./tableGeometry.js";

export interface SnapSize { width: number; height: number }

function finite(value: number): boolean { return Number.isFinite(value); }
function requirePoint(point: Point, label: string): void {
  if (!finite(point.x) || !finite(point.y)) throw new RangeError(`${label} must have finite coordinates.`);
}
function requireSnap(snap: SnapSize): void {
  if (!finite(snap.width) || !finite(snap.height) || snap.width <= 0 || snap.height <= 0)
    throw new RangeError("Snap dimensions must be positive finite numbers.");
}
function requireFiniteShape(shape: ZoneShape): void {
  if (shape.kind === "rectangle") {
    if (![shape.x, shape.y, shape.width, shape.height].every(finite))
      throw new RangeError("Rectangle shape values must be finite numbers.");
    return;
  }
  if (!Array.isArray(shape.points) || shape.points.length === 0)
    throw new RangeError("Polygon shape must contain points.");
  for (const point of shape.points) requirePoint(point, "Polygon point");
}
function one<T extends { id: EntityId }>(items: readonly T[], id: EntityId, label: string): T {
  const matches = items.filter((item) => item.id === id);
  if (matches.length !== 1) throw new Error(`${label} "${id}" must match exactly one record.`);
  return matches[0]!;
}
function requireFootprint(size: { width: number; height: number }): void {
  if (!finite(size.width) || !finite(size.height) || size.width <= 0 || size.height <= 0)
    throw new RangeError("Component footprints must be positive finite numbers.");
}

export function snapValue(value: number, gridSize: number): number {
  if (!finite(value) || !finite(gridSize) || gridSize <= 0)
    throw new RangeError("Snap value and grid size must be finite, with a positive grid size.");
  const result = Math.round(value / gridSize) * gridSize;
  if (!finite(result)) throw new RangeError("Snapped value must be finite.");
  return result;
}

export function snapSizeForZone(state: GameState, zoneId: EntityId): SnapSize {
  const zone = one(state.zones, zoneId, "Zone");
  const grid = state.project.table.snapGrid;
  if (grid !== null) {
    requireFootprint(grid);
    return { width: grid.width, height: grid.height };
  }
  const components = zone.componentIds.map((id) => one(state.components, id, "Component"));
  const definitions = components.length === 0
    ? state.project.componentDefinitions
    : components.map((component) => one(state.project.componentDefinitions, component.definitionId, "Component definition"));
  if (definitions.length === 0) return { width: 1, height: 1 };
  for (const definition of definitions) requireFootprint(definition.size);
  return {
    width: Math.max(1, ...definitions.map((definition) => definition.size.width)),
    height: Math.max(1, ...definitions.map((definition) => definition.size.height)),
  };
}

export function snapPoint(point: Point, snap: SnapSize): Point {
  requirePoint(point, "Point");
  requireSnap(snap);
  return { x: snapValue(point.x, snap.width), y: snapValue(point.y, snap.height) };
}

function translated(point: Point, dx: number, dy: number): Point {
  const result = { x: point.x + dx, y: point.y + dy };
  requirePoint(result, "Translated point");
  return result;
}

export function moveZoneShape(shape: ZoneShape, delta: Point, snap: SnapSize): ZoneShape {
  requirePoint(delta, "Delta");
  requireSnap(snap);
  requireFiniteShape(shape);
  const dx = snapValue(delta.x, snap.width), dy = snapValue(delta.y, snap.height);
  if (shape.kind === "rectangle") {
    const origin = translated(shape, dx, dy);
    return { kind: "rectangle", x: origin.x, y: origin.y, width: shape.width, height: shape.height };
  }
  return { kind: "polygon", points: shape.points.map((point) => translated(point, dx, dy)) };
}

export function resizeZoneShape(shape: ZoneShape, handlePoint: Point, snap: SnapSize): ZoneShape {
  requirePoint(handlePoint, "Resize handle point");
  requireSnap(snap);
  requireFiniteShape(shape);
  if (shape.kind === "rectangle") {
    if (!finite(shape.x) || !finite(shape.y)) throw new RangeError("Rectangle origin must be finite.");
    const width = snapValue(handlePoint.x - shape.x, snap.width);
    const height = snapValue(handlePoint.y - shape.y, snap.height);
    if (width <= 0 || height <= 0) throw new RangeError("Resized rectangle dimensions must be positive.");
    return { kind: "rectangle", x: shape.x, y: shape.y, width, height };
  }
  if (shape.points.length < 3) throw new RangeError("Polygon shape must contain at least three points.");
  const xs = shape.points.map((point) => point.x), ys = shape.points.map((point) => point.y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const maxX = Math.max(...xs), maxY = Math.max(...ys);
  const width = maxX - minX, height = maxY - minY;
  if (!finite(width) || !finite(height) || width <= 0 || height <= 0)
    throw new RangeError("Polygon bounds must be positive finite numbers.");
  const nextMaxX = snapValue(handlePoint.x, snap.width);
  const nextMaxY = snapValue(handlePoint.y, snap.height);
  if (nextMaxX <= minX || nextMaxY <= minY) throw new RangeError("Resized polygon bounds must be positive.");
  const scaleX = (nextMaxX - minX) / width, scaleY = (nextMaxY - minY) / height;
  if (!finite(scaleX) || !finite(scaleY) || scaleX <= 0 || scaleY <= 0)
    throw new RangeError("Polygon resize scale must be positive and finite.");
  const points = shape.points.map((point) => snapPoint({
    x: minX + (point.x - minX) * scaleX,
    y: minY + (point.y - minY) * scaleY,
  }, snap));
  if (points.length < 3) throw new RangeError("Resized polygon must contain at least three points.");
  const resizedXs = points.map((point) => point.x), resizedYs = points.map((point) => point.y);
  const resizedWidth = Math.max(...resizedXs) - Math.min(...resizedXs);
  const resizedHeight = Math.max(...resizedYs) - Math.min(...resizedYs);
  if (!finite(resizedWidth) || !finite(resizedHeight) || resizedWidth <= 0 || resizedHeight <= 0)
    throw new RangeError("Resized polygon bounds must be positive finite numbers.");
  return { kind: "polygon", points };
}

export function zoneResizeHandle(state: GameState, zoneId: EntityId, viewport: Viewport, player?: SeatId): Frame {
  const frame = zoneFrame(state, zoneId, viewport, player);
  return { x: frame.x + frame.width - 8, y: frame.y + frame.height - 8, width: 8, height: 8 };
}

export function isResizeHandle(
  state: GameState,
  zoneId: EntityId,
  viewport: Viewport,
  point: Point,
  player?: SeatId,
): boolean {
  requirePoint(point, "Hit-test point");
  const handle = zoneResizeHandle(state, zoneId, viewport, player);
  return point.x >= handle.x && point.x <= handle.x + handle.width &&
    point.y >= handle.y && point.y <= handle.y + handle.height;
}
