import type { Point, ZoneShape } from "@web-bg/engine";

import { bounds } from "../../table/geometry.js";
import { MIN_SHAPE_SIZE } from "./geometry.js";

export type TableTool = "select" | "zone" | "free";

export const CARD_SIZE = { width: 63.5, height: 88 } as const;

export function rectangleBetween(start: Point, end: Point): ZoneShape {
  return {
    kind: "rectangle",
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

export function cardAt(point: Point): ZoneShape {
  return { kind: "rectangle", x: point.x, y: point.y, ...CARD_SIZE };
}

export function cardAtCenter(center: Point): ZoneShape {
  return {
    kind: "rectangle",
    x: center.x - CARD_SIZE.width / 2,
    y: center.y - CARD_SIZE.height / 2,
    ...CARD_SIZE,
  };
}

/** Put a rectangle on whole millimetres, without changing a size that is meant, such as a card's. */
export function wholeMillimetres(shape: ZoneShape): ZoneShape {
  if (shape.kind !== "rectangle") return shape;
  const card = shape.width === CARD_SIZE.width && shape.height === CARD_SIZE.height;
  return {
    kind: "rectangle",
    x: Math.round(shape.x),
    y: Math.round(shape.y),
    width: card ? shape.width : Math.max(MIN_SHAPE_SIZE, Math.round(shape.width)),
    height: card ? shape.height : Math.max(MIN_SHAPE_SIZE, Math.round(shape.height)),
  };
}

export function rectangleToPolygon(shape: ZoneShape): ZoneShape {
  if (shape.kind === "polygon") return shape;
  return {
    kind: "polygon",
    points: [
      { x: shape.x, y: shape.y },
      { x: shape.x + shape.width, y: shape.y },
      { x: shape.x + shape.width, y: shape.y + shape.height },
      { x: shape.x, y: shape.y + shape.height },
    ],
  };
}

export function polygonToRectangle(shape: ZoneShape): ZoneShape {
  if (shape.kind === "rectangle") return shape;
  return { kind: "rectangle", ...bounds(shape) };
}

export function isClickRectangle(shape: ZoneShape): boolean {
  if (shape.kind !== "rectangle") return false;
  return shape.width < MIN_SHAPE_SIZE || shape.height < MIN_SHAPE_SIZE;
}

export function polygonFromPoints(points: readonly Point[]): ZoneShape {
  return { kind: "polygon", points: points.map((point) => ({ ...point })) };
}
