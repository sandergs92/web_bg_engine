import { initializeGame } from "@web-bg/engine";
import type { ComponentInstance, GameState, Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import {
  componentFrame,
  hitTest,
  pointInPolygon,
  tableScale,
  zoomViewport,
  zoneDepth,
  zoneFrame,
  zonePolygon,
} from "../src/tableGeometry.js";

const viewport = { width: 1200, height: 800 };

function game(change?: (project: Project) => void): GameState {
  const project = createDefaultProject();
  change?.(project);
  const layout = project.layouts[0]!;
  return initializeGame(project, layout.id, createDefaultSeats(), 42).state;
}

function add(
  state: GameState,
  id: string,
  zoneId: string,
  definitionId = "token",
  position = 0,
  cell: ComponentInstance["cell"] = null,
): void {
  state.components.push({ id, definitionId, zoneId, position, cell, state: null, owner: null, attributes: [], childZoneIds: [] });
  state.zones.find((zone) => zone.id === zoneId)!.componentIds.push(id);
}

describe("table geometry", () => {
  it("scales table frames, recursive hosts, depths, and per-seat copies", () => {
    const state = game();
    expect(tableScale(state, { width: 600, height: 200 })).toBe(0.5);
    const overflow = game();
    Object.assign(overflow.project.table, { width: Number.MIN_VALUE, height: Number.MIN_VALUE });
    expect(() => tableScale(overflow, { width: Number.MAX_VALUE, height: Number.MAX_VALUE })).toThrow(RangeError);
    const underflow = game();
    Object.assign(underflow.project.table, { width: Number.MAX_VALUE, height: Number.MAX_VALUE });
    expect(() => tableScale(underflow, { width: Number.MIN_VALUE, height: Number.MIN_VALUE })).toThrow(RangeError);
    expect(zoneFrame(state, "pool", viewport)).toEqual({ x: 20, y: 20, width: 200, height: 160 });
    expect(zoneFrame(state, "board-pool", viewport)).toEqual({ x: 20, y: 20, width: 200, height: 200 });
    expect(zoneDepth(state, "pool")).toBe(0);
    expect(zoneDepth(state, "board-pool")).toBe(1);
    const hand = { x: 20, y: 220, width: 360, height: 200 };
    expect(zoneFrame(state, "hand::s1", viewport)).toEqual(hand);
    expect(zoneFrame(state, "hand::s2", viewport)).toEqual(hand);
  });

  it("uses definition footprints, grid cells, and stack offsets", () => {
    const state = game((project) => {
      project.layouts[0]!.components.find((component) => component.id === "die")!.cell = { row: 1, column: 2 };
    });
    expect(componentFrame(state, "die", viewport)).toEqual({ x: 520, y: 260, width: 40, height: 40 });
    const stacked = game();
    add(stacked, "t1", "stack", "token", 2);
    expect(componentFrame(stacked, "t1", viewport)).toEqual({ x: 240, y: 20, width: 40, height: 40 });
    add(stacked, "t2", "stack", "token", 1);
    expect(componentFrame(stacked, "t2", viewport)).toEqual({ x: 244, y: 24, width: 40, height: 40 });
    const grid = game();
    add(grid, "g1", "grid", "token", 7, { row: 0, column: 0 });
    expect(componentFrame(grid, "g1", viewport)).toEqual({ x: 444, y: 224, width: 40, height: 40 });
  });

  it("flows rows horizontally and wraps pools at the frame width", () => {
    const row = game((project) => { project.zoneDefinitions.find((zone) => zone.id === "stack")!.type = "row"; });
    add(row, "r1", "stack");
    add(row, "r2", "stack", "token", 1);
    expect(componentFrame(row, "r2", viewport)).toEqual({ x: 284, y: 20, width: 40, height: 40 });

    const pool = game((project) => {
      const zone = project.zoneDefinitions.find((candidate) => candidate.id === "stack")!;
      zone.type = "pool";
      if (zone.shape.kind === "rectangle") zone.shape.width = 50;
    });
    add(pool, "p1", "stack");
    add(pool, "p2", "stack", "token", 1);
    add(pool, "p3", "stack", "token", 2);
    expect(componentFrame(pool, "p3", viewport)).toEqual({ x: 240, y: 64, width: 40, height: 40 });
  });

  it("returns rectangle corners and normalized polygon points with matching bounds", () => {
    const state = game((project) => {
      project.zoneDefinitions.find((zone) => zone.id === "pool")!.shape = {
        kind: "polygon",
        points: [{ x: 10, y: 20 }, { x: 30, y: 20 }, { x: 20, y: 50 }],
      };
    });
    expect(zoneFrame(state, "pool", viewport)).toEqual({ x: 20, y: 40, width: 40, height: 60 });
    expect(zonePolygon(state, "pool", viewport)).toEqual([
      { x: 20, y: 40 }, { x: 60, y: 40 }, { x: 40, y: 100 },
    ]);
    expect(zonePolygon(game(), "stack", viewport)).toEqual([
      { x: 240, y: 20 }, { x: 440, y: 20 }, { x: 440, y: 180 }, { x: 240, y: 180 },
    ]);
  });

  it("applies zoom and offsets exactly once at public geometry boundaries", () => {
    const state = game();
    const transformed = { ...viewport, zoom: 1.5, offsetX: 7, offsetY: -11 };
    expect(tableScale(state, transformed)).toBe(3);
    expect(zoneFrame(state, "pool", transformed)).toEqual({ x: 37, y: 19, width: 300, height: 240 });
    expect(zoneFrame(state, "board-pool", transformed)).toEqual({ x: 37, y: 19, width: 300, height: 300 });
    expect(componentFrame(state, "token", transformed)).toEqual({ x: 37, y: 19, width: 60, height: 60 });
    expect(zonePolygon(state, "pool", transformed)).toEqual([
      { x: 37, y: 19 }, { x: 337, y: 19 }, { x: 337, y: 259 }, { x: 37, y: 259 },
    ]);
    const polygon = game((project) => {
      project.zoneDefinitions.find((zone) => zone.id === "pool")!.shape = {
        kind: "polygon", points: [{ x: 10, y: 20 }, { x: 30, y: 20 }, { x: 20, y: 50 }],
      };
    });
    expect(zonePolygon(polygon, "pool", transformed)).toEqual([
      { x: 37, y: 49 }, { x: 97, y: 49 }, { x: 67, y: 139 },
    ]);
  });

  it("zooms around the cursor and clamps to the supported bounds", () => {
    const initial = { ...viewport, zoom: 2, offsetX: 30, offsetY: -20 };
    const cursor = { x: 400, y: 300 };
    const next = zoomViewport(initial, 3, cursor);
    expect(next).toMatchObject({ width: 1200, height: 800, zoom: 3 });
    const world = { x: (cursor.x - 30) / 2, y: (cursor.y + 20) / 2 };
    expect((cursor.x - next.offsetX!) / next.zoom!).toBeCloseTo(world.x);
    expect((cursor.y - next.offsetY!) / next.zoom!).toBeCloseTo(world.y);
    expect(zoomViewport(initial, 0, cursor).zoom).toBe(0.25);
    expect(zoomViewport(initial, 100, cursor).zoom).toBe(4);
  });

  it("includes rectangle and arbitrary polygon boundaries but not exteriors", () => {
    const rectangle = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    expect(pointInPolygon({ x: 5, y: 5 }, rectangle)).toBe(true);
    expect(pointInPolygon({ x: 10, y: 5 }, rectangle)).toBe(true);
    expect(pointInPolygon({ x: 0, y: 0 }, rectangle)).toBe(true);
    expect(pointInPolygon({ x: 11, y: 5 }, rectangle)).toBe(false);
    const triangle = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
    expect(pointInPolygon({ x: 2, y: 2 }, triangle)).toBe(true);
    expect(pointInPolygon({ x: 5, y: 5 }, triangle)).toBe(true);
    expect(pointInPolygon({ x: 6, y: 6 }, triangle)).toBe(false);
  });

  it("hits components before zones in reverse drawing order", () => {
    const state = game((project) => {
      project.componentDefinitions.find((component) => component.id === "board")!.size = { width: 20, height: 20 };
    });
    expect(hitTest(state, viewport, { x: 25, y: 25 })).toEqual({ componentId: "token", zoneId: "board-pool" });
    expect(hitTest(state, viewport, { x: 100, y: 100 })).toEqual({ componentId: null, zoneId: "board-pool" });
    expect(hitTest(state, viewport, { x: 300, y: 100 })).toEqual({ componentId: null, zoneId: "stack" });
    expect(hitTest(state, viewport, { x: 1000, y: 700 })).toEqual({ componentId: null, zoneId: null });
    const transformed = { ...viewport, zoom: 2, offsetX: 100, offsetY: 50 };
    expect(hitTest(state, transformed, { x: 145, y: 95 })).toEqual({ componentId: "token", zoneId: "board-pool" });
    const stacked = game();
    add(stacked, "t1", "stack");
    add(stacked, "t2", "stack");
    expect(hitTest(stacked, viewport, { x: 250, y: 30 })).toEqual({ componentId: "t2", zoneId: "stack" });
  });

  it("rejects invalid zoom, offsets, and hit-test points", () => {
    const state = game();
    for (const zoom of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => tableScale(state, { ...viewport, zoom })).toThrow(RangeError);
    expect(() => tableScale(state, { ...viewport, offsetX: Number.NaN })).toThrow(RangeError);
    expect(() => tableScale(state, { ...viewport, offsetY: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    expect(() => tableScale(state, { ...viewport, zoom: Number.MAX_VALUE })).toThrow(RangeError);
    expect(() => tableScale(state, { width: 600, height: 200, zoom: Number.MIN_VALUE })).toThrow(RangeError);
    expect(() => zoomViewport(viewport, Number.NaN, { x: 0, y: 0 })).toThrow(RangeError);
    expect(() => zoomViewport(viewport, 1, { x: Number.POSITIVE_INFINITY, y: 0 })).toThrow(RangeError);
    expect(() => hitTest(state, viewport, { x: 0, y: Number.NaN })).toThrow(RangeError);
  });

  it("rejects wrong-zone, duplicate, and omitted reverse memberships", () => {
    const wrong = game();
    wrong.components.find((component) => component.id === "board")!.zoneId = "stack";
    expect(() => componentFrame(wrong, "board", viewport)).toThrow(/membership/i);
    expect(() => zoneDepth(wrong, "board-pool")).toThrow(/membership/i);
    const duplicate = game();
    duplicate.zones.find((zone) => zone.id === "stack")!.componentIds.push("board");
    expect(() => zoneFrame(duplicate, "pool", viewport)).toThrow(/membership/i);
    const omitted = game();
    omitted.zones.find((zone) => zone.id === "pool")!.componentIds = [];
    expect(() => componentFrame(omitted, "board", viewport)).toThrow(/membership/i);
    expect(() => zoneDepth(omitted, "board-pool")).toThrow(/membership/i);
  });

  it("reports missing, ambiguous, and cyclic records and stays pure and deterministic", () => {
    const state = game();
    expect(() => zoneFrame(state, "missing", viewport)).toThrow(/Missing zone instance/);
    expect(() => componentFrame(state, "missing", viewport)).toThrow(/Missing component instance/);
    const ambiguous = structuredClone(state);
    ambiguous.components.push({ ...ambiguous.components[0]! });
    expect(() => componentFrame(ambiguous, "board", viewport)).toThrow(/Ambiguous component instance/);

    const cyclic = structuredClone(state);
    cyclic.project.zoneDefinitions.find((zone) => zone.id === "pool")!.host = { kind: "component", componentId: "board" };
    expect(() => zoneFrame(cyclic, "pool", viewport)).toThrow(/cycle.*pool/i);
    expect(() => zoneDepth(cyclic, "pool")).toThrow(/cycle.*pool/i);

    const before = structuredClone(state);
    const first = componentFrame(state, "token", viewport);
    expect(componentFrame(state, "token", viewport)).toEqual(first);
    expect(zonePolygon(state, "pool", viewport)).toEqual(zonePolygon(state, "pool", viewport));
    expect(state).toEqual(before);
  });
});
