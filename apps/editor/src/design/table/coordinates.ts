import type { Point, ZoneShape } from "@web-bg/engine";

import { bounds } from "../../table/geometry.js";
import type { ZoneLayout } from "../../table/layout.js";

/** Maps a zone's authored shape space to table millimetres. */
export interface ShapeSpace {
  origin: Point;
  scale: Point;
}

export function zoneShapeSpace(zone: ZoneLayout): ShapeSpace | null {
  if (zone.definition.host.kind === "table") {
    return { origin: { x: 0, y: 0 }, scale: { x: 1, y: 1 } };
  }
  const local = bounds(zone.definition.shape);
  if (local.width <= 0 || local.height <= 0) {
    throw new RangeError("A hosted zone needs a non-empty shape.");
  }
  const scale = { x: zone.box.width / local.width, y: zone.box.height / local.height };
  const origin = {
    x: zone.box.x - local.x * scale.x,
    y: zone.box.y - local.y * scale.y,
  };
  if (
    !Number.isFinite(scale.x) ||
    !Number.isFinite(scale.y) ||
    !Number.isFinite(origin.x) ||
    !Number.isFinite(origin.y) ||
    scale.x <= 0 ||
    scale.y <= 0
  ) {
    return null;
  }
  return { origin, scale };
}

export function shapePointToTable(point: Point, space: ShapeSpace): Point {
  return {
    x: space.origin.x + point.x * space.scale.x,
    y: space.origin.y + point.y * space.scale.y,
  };
}

export function tablePointToShape(point: Point, space: ShapeSpace): Point {
  return {
    x: (point.x - space.origin.x) / space.scale.x,
    y: (point.y - space.origin.y) / space.scale.y,
  };
}

export function shapeToTable(shape: ZoneShape, space: ShapeSpace): ZoneShape {
  if (shape.kind === "rectangle") {
    const origin = shapePointToTable({ x: shape.x, y: shape.y }, space);
    return {
      kind: "rectangle",
      x: origin.x,
      y: origin.y,
      width: shape.width * space.scale.x,
      height: shape.height * space.scale.y,
    };
  }
  return {
    kind: "polygon",
    points: shape.points.map((point) => shapePointToTable(point, space)),
  };
}

export function tableToShape(shape: ZoneShape, space: ShapeSpace): ZoneShape {
  if (shape.kind === "rectangle") {
    const origin = tablePointToShape({ x: shape.x, y: shape.y }, space);
    return {
      kind: "rectangle",
      x: origin.x,
      y: origin.y,
      width: shape.width / space.scale.x,
      height: shape.height / space.scale.y,
    };
  }
  return {
    kind: "polygon",
    points: shape.points.map((point) => tablePointToShape(point, space)),
  };
}
