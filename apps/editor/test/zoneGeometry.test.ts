import { initializeGame } from "@web-bg/engine";
import type { GameState, Project, ZoneShape } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import {
  isResizeHandle,
  moveZoneShape,
  resizeZoneShape,
  snapPoint,
  snapSizeForZone,
  snapValue,
  zoneResizeHandle,
} from "../src/zoneGeometry.js";

const viewport = { width: 600, height: 400 };
function game(change?: (project: Project) => void): GameState {
  const project = createDefaultProject();
  change?.(project);
  return structuredClone(initializeGame(project, project.layouts[0]!.id, createDefaultSeats(), 42).state);
}

describe("zone snapping geometry", () => {
  it("snaps positive, negative, and fractional values and rejects invalid inputs", () => {
    expect(snapValue(12, 10)).toBe(10);
    expect(snapValue(16, 10)).toBe(20);
    expect(snapValue(-12, 10)).toBe(-10);
    expect(snapValue(-16, 10)).toBe(-20);
    expect(snapValue(1.25, 0.5)).toBe(1.5);
    expect(snapPoint({ x: 1.25, y: -1.25 }, { width: 0.5, height: 0.5 })).toEqual({ x: 1.5, y: -1 });
    for (const gridSize of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => snapValue(1, gridSize)).toThrow(RangeError);
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => snapValue(value, 1)).toThrow(RangeError);
    expect(() => snapValue(Number.MAX_VALUE, Number.MIN_VALUE)).toThrow(RangeError);
    expect(() => snapPoint({ x: Number.NaN, y: 0 }, { width: 1, height: 1 })).toThrow(RangeError);
    expect(() => snapPoint({ x: 0, y: 0 }, { width: 0, height: 1 })).toThrow(RangeError);
  });

  it("uses an explicit grid or the largest applicable component footprint", () => {
    const explicit = game();
    explicit.project.table.snapGrid = { width: 7.5, height: 2.5 };
    expect(snapSizeForZone(explicit, "pool")).toEqual({ width: 7.5, height: 2.5 });
    expect(snapSizeForZone(explicit, "pool")).not.toBe(explicit.project.table.snapGrid);
    const invalidGrid = game();
    invalidGrid.project.table.snapGrid = { width: 0, height: 1 };
    expect(() => snapSizeForZone(invalidGrid, "pool")).toThrow(RangeError);

    const derived = game();
    expect(snapSizeForZone(derived, "pool")).toEqual({ width: 300, height: 200 });
    expect(snapSizeForZone(derived, "hand::s1")).toEqual({ width: 63.5, height: 88 });
    expect(snapSizeForZone(derived, "stack")).toEqual({ width: 300, height: 200 });
    const tiny = game((project) => {
      for (const definition of project.componentDefinitions) definition.size = { width: 0.5, height: 0.25 };
    });
    expect(snapSizeForZone(tiny, "pool")).toEqual({ width: 1, height: 1 });
    expect(snapSizeForZone(tiny, "stack")).toEqual({ width: 1, height: 1 });
    const empty = game();
    empty.project.componentDefinitions = [];
    expect(snapSizeForZone(empty, "stack")).toEqual({ width: 1, height: 1 });
  });

  it("validates zone identity and footprint values without mutating state", () => {
    const state = game();
    const before = structuredClone(state);
    expect(snapSizeForZone(state, "pool")).toEqual(snapSizeForZone(state, "pool"));
    expect(state).toEqual(before);
    expect(() => snapSizeForZone(state, "missing")).toThrow(/exactly one/);
    const duplicate = structuredClone(state);
    duplicate.zones.push(structuredClone(duplicate.zones[0]!));
    expect(() => snapSizeForZone(duplicate, duplicate.zones[0]!.id)).toThrow(/exactly one/);
    for (const size of [{ width: 0, height: 2 }, { width: 2, height: -1 }, { width: Number.NaN, height: 2 }]) {
      const invalid = game();
      invalid.project.componentDefinitions.find((definition) => definition.id === "board")!.size = size;
      expect(() => snapSizeForZone(invalid, "pool")).toThrow(RangeError);
    }
  });

  it("moves rectangles by one snapped delta and resizes from the bottom-right", () => {
    const rectangle: ZoneShape = { kind: "rectangle", x: 3, y: 7, width: 20, height: 30 };
    const before = structuredClone(rectangle);
    const snap = { width: 10, height: 5 };
    const moved = moveZoneShape(rectangle, { x: 12, y: -7 }, snap);
    expect(moved).toEqual({ kind: "rectangle", x: 13, y: 2, width: 20, height: 30 });
    expect(moveZoneShape(rectangle, { x: 12, y: -7 }, snap)).toEqual(moved);
    expect(moved).not.toBe(rectangle);
    expect(rectangle).toEqual(before);
    expect(resizeZoneShape(rectangle, { x: 33, y: 22 }, snap)).toEqual({
      kind: "rectangle", x: 3, y: 7, width: 30, height: 15,
    });
    expect(rectangle).toEqual(before);
    expect(() => resizeZoneShape(rectangle, { x: 3, y: 22 }, snap)).toThrow(RangeError);
    expect(() => resizeZoneShape(rectangle, { x: 33, y: 7 }, snap)).toThrow(RangeError);
    expect(() => moveZoneShape(rectangle, { x: Number.NaN, y: 0 }, snap)).toThrow(RangeError);
  });

  it("preserves polygon deltas and scales and snaps polygon resize bounds", () => {
    const polygon: ZoneShape = { kind: "polygon", points: [{ x: 2, y: 3 }, { x: 12, y: 3 }, { x: 2, y: 13 }] };
    const before = structuredClone(polygon);
    const snap = { width: 10, height: 5 };
    const moved = moveZoneShape(polygon, { x: 12, y: -7 }, snap);
    expect(moved).toEqual({ kind: "polygon", points: [{ x: 12, y: -2 }, { x: 22, y: -2 }, { x: 12, y: 8 }] });
    expect(moved).not.toBe(polygon);
    expect(polygon).toEqual(before);

    const resizedPolygon: ZoneShape = { kind: "polygon", points: [{ x: 10, y: 20 }, { x: 30, y: 20 }, { x: 10, y: 50 }] };
    const resized = resizeZoneShape(resizedPolygon, { x: 54, y: 74 }, { width: 10, height: 10 });
    expect(resized).toEqual({ kind: "polygon", points: [{ x: 10, y: 20 }, { x: 50, y: 20 }, { x: 10, y: 70 }] });
    expect(resizeZoneShape(resizedPolygon, { x: 54, y: 74 }, { width: 10, height: 10 })).toEqual(resized);
    expect(resizedPolygon).toEqual({ kind: "polygon", points: [{ x: 10, y: 20 }, { x: 30, y: 20 }, { x: 10, y: 50 }] });
  });

  it("rejects invalid polygon point counts, bounds, and resize results", () => {
    const snap = { width: 10, height: 10 };
    const twoPoints: ZoneShape = { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] };
    const empty: ZoneShape = { kind: "polygon", points: [] };
    const flat: ZoneShape = { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }] };
    const triangle: ZoneShape = { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }] };
    expect(() => resizeZoneShape(twoPoints, { x: 20, y: 20 }, snap)).toThrow(RangeError);
    expect(() => resizeZoneShape(empty, { x: 20, y: 20 }, snap)).toThrow(RangeError);
    expect(() => resizeZoneShape(flat, { x: 20, y: 20 }, snap)).toThrow(RangeError);
    expect(() => resizeZoneShape(triangle, { x: 0, y: 20 }, snap)).toThrow(RangeError);
    expect(() => resizeZoneShape(triangle, { x: Number.NaN, y: 20 }, snap)).toThrow(RangeError);
  });

  it("places an inclusive 8-pixel bottom-right handle and rejects nonfinite hits", () => {
    const state = game();
    const before = structuredClone(state);
    const handle = zoneResizeHandle(state, "pool", viewport);
    expect(handle).toEqual({ x: 302, y: 202, width: 8, height: 8 });
    expect(zoneResizeHandle(state, "pool", viewport)).toEqual(handle);
    expect(isResizeHandle(state, "pool", viewport, { x: 302, y: 202 })).toBe(true);
    expect(isResizeHandle(state, "pool", viewport, { x: 310, y: 210 })).toBe(true);
    expect(isResizeHandle(state, "pool", viewport, { x: 301.9, y: 202 })).toBe(false);
    expect(isResizeHandle(state, "pool", viewport, { x: 310.1, y: 210 })).toBe(false);
    expect(() => isResizeHandle(state, "pool", viewport, { x: Number.NaN, y: 202 })).toThrow(RangeError);
    expect(state).toEqual(before);
  });
});
