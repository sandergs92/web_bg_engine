import { describe, expect, it } from "vitest";
import type { Point, ZoneShape } from "@web-bg/engine";

import {
  addPoint,
  moveShape,
  removePoint,
  resizeShape,
  snap,
} from "../src/design/table/geometry.js";
import { bounds } from "../src/table/geometry.js";

const rectangle = (x = 10, y = 20, width = 100, height = 50): ZoneShape => ({
  kind: "rectangle",
  x,
  y,
  width,
  height,
});

const triangle = (): ZoneShape => ({
  kind: "polygon",
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 50, y: 50 },
  ],
});

describe("Design table geometry", () => {
  it("moves rectangles and polygons without changing the input", () => {
    const original = rectangle();
    expect(moveShape(original, { x: 3, y: -2 })).toEqual(rectangle(13, 18));
    expect(original).toEqual(rectangle());
    expect(moveShape(triangle(), { x: 2, y: 4 })).toEqual({
      kind: "polygon",
      points: [
        { x: 2, y: 4 },
        { x: 102, y: 4 },
        { x: 52, y: 54 },
      ],
    });
  });

  it("resizes from every edge and keeps the five millimetre minimum", () => {
    expect(resizeShape(rectangle(), "left", { x: 20, y: 0 })).toEqual(rectangle(30, 20, 80, 50));
    expect(resizeShape(rectangle(), "top", { x: 0, y: 10 })).toEqual(rectangle(10, 30, 100, 40));
    expect(resizeShape(rectangle(), "right", { x: 200, y: 0 })).toEqual(rectangle(10, 20, 300, 50));
    expect(resizeShape(rectangle(), "left", { x: 200, y: 0 })).toEqual(rectangle(105, 20, 5, 50));
    expect(resizeShape(rectangle(), "top", { x: 0, y: 200 })).toEqual(rectangle(10, 65, 100, 5));
  });

  it("scales free-shape points with their bounds", () => {
    const resized = resizeShape(triangle(), "right", { x: 20, y: 0 });
    expect(resized.kind).toBe("polygon");
    if (resized.kind !== "polygon") return;
    expect(bounds(resized).width).toBe(120);
    expect(resized.points[2]).toEqual({ x: 60, y: 50 });
  });

  it("adds and removes points while retaining a closed shape", () => {
    const points: Point[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(addPoint(points, { x: 5, y: 0 }, 1)).toHaveLength(5);
    expect(removePoint(points, 1)).toHaveLength(3);
    expect(points).toHaveLength(4);
    expect(() => removePoint(points.slice(0, 3), 0)).toThrow(/at least three/);
  });

  it("snaps nearby edges to alignment guides and otherwise to the grid", () => {
    const aligned = snap(
      rectangle(12, 23, 20, 10),
      [rectangle(0, 0, 10, 10)],
      { width: 100, height: 100 },
      10,
      2,
    );
    expect(bounds(aligned.shape)).toMatchObject({ x: 10, y: 20 });
    expect(aligned.guides.vertical).toEqual([10]);
    expect(aligned.guides.horizontal).toEqual([]);

    const grid = snap(rectangle(13, 27, 20, 10), [], { width: 100, height: 100 }, 10, 2);
    expect(bounds(grid.shape)).toMatchObject({ x: 10, y: 30 });
    expect(grid.guides).toEqual({ vertical: [], horizontal: [] });

    const centre = snap(rectangle(43, 80, 20, 10), [], { width: 100, height: 100 }, 10, 2);
    expect(bounds(centre.shape).x).toBe(40);
    expect(centre.guides.vertical).toEqual([50]);
  });
});
