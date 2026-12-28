import { describe, expect, it } from "vitest";

import {
  cardAt,
  cardAtCenter,
  isClickRectangle,
  polygonFromPoints,
  polygonToRectangle,
  rectangleBetween,
  rectangleToPolygon,
  wholeMillimetres,
} from "../src/design/table/tools.js";
import { drawingPreview } from "../src/design/table/useDrawingTools.js";
import type { DrawingDraft } from "../src/design/table/useDrawingTools.js";

describe("Design drawing tools", () => {
  it("normalizes rectangles in either drag direction", () => {
    expect(rectangleBetween({ x: 20, y: 30 }, { x: 5, y: 10 })).toEqual({
      kind: "rectangle",
      x: 5,
      y: 10,
      width: 15,
      height: 20,
    });
  });

  it("uses card size at a click and centres a keyboard-created card", () => {
    expect(cardAt({ x: 12, y: 18 })).toEqual({
      kind: "rectangle",
      x: 12,
      y: 18,
      width: 63.5,
      height: 88,
    });
    expect(cardAtCenter({ x: 100, y: 200 })).toEqual({
      kind: "rectangle",
      x: 68.25,
      y: 156,
      width: 63.5,
      height: 88,
    });
  });

  it("puts drawn zones on whole millimetres and keeps a card's size", () => {
    expect(wholeMillimetres(cardAt({ x: 12.4, y: 17.6 }))).toEqual(cardAt({ x: 12, y: 18 }));
    expect(
      wholeMillimetres({ kind: "rectangle", x: 1.2, y: 2.7, width: 30.4, height: 5.2 }),
    ).toEqual({ kind: "rectangle", x: 1, y: 3, width: 30, height: 5 });
  });

  it("treats rectangles below five millimetres as clicks", () => {
    expect(isClickRectangle({ kind: "rectangle", x: 0, y: 0, width: 4.9, height: 20 })).toBe(true);
    expect(isClickRectangle({ kind: "rectangle", x: 0, y: 0, width: 20, height: 4 })).toBe(true);
    expect(isClickRectangle({ kind: "rectangle", x: 0, y: 0, width: 5, height: 5 })).toBe(false);
  });

  it("converts rectangles to four-corner free shapes and back", () => {
    const rectangle = { kind: "rectangle" as const, x: 10, y: 20, width: 30, height: 40 };
    const polygon = rectangleToPolygon(rectangle);
    expect(polygon).toEqual({
      kind: "polygon",
      points: [
        { x: 10, y: 20 },
        { x: 40, y: 20 },
        { x: 40, y: 60 },
        { x: 10, y: 60 },
      ],
    });
    expect(polygonToRectangle(polygon)).toEqual(rectangle);
    expect(rectangleToPolygon(polygon)).toBe(polygon);
    expect(polygonToRectangle(rectangle)).toBe(rectangle);
  });

  it("clones free-shape points and builds open preview geometry", () => {
    const points = [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      { x: 5, y: 6 },
    ];
    const polygon = polygonFromPoints(points);
    expect(polygon).toEqual({ kind: "polygon", points });
    expect(polygon).not.toBe(points);
    const camera = { scale: 2, x: 5, y: 7 };
    const rectangle: DrawingDraft = {
      kind: "rectangle",
      start: { x: 1, y: 2 },
      raw: { kind: "rectangle", x: 1, y: 2, width: 3, height: 4 },
      shape: { kind: "rectangle", x: 1, y: 2, width: 3, height: 4 },
      guides: { vertical: [10], horizontal: [] },
    };
    expect(drawingPreview(rectangle, camera)).toEqual({
      box: { x: 7, y: 11, width: 6, height: 8 },
      guides: { vertical: [10], horizontal: [] },
      open: false,
    });
    const free: DrawingDraft = {
      kind: "free",
      points: [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ],
      pointer: { x: 5, y: 6 },
      guides: { vertical: [], horizontal: [10] },
    };
    expect(drawingPreview(free, camera)).toEqual({
      points: [
        { x: 7, y: 11 },
        { x: 11, y: 15 },
        { x: 15, y: 19 },
      ],
      guides: { vertical: [], horizontal: [10] },
      open: true,
    });
  });
});
