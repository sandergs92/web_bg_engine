// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { initializeGame } from "@web-bg/engine";
import type { ComponentInstance, GameState, Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import {
  cellFrame,
  componentFrame,
  drawnComponentIds,
  gridCellAt,
  hitTest,
  pointInPolygon,
  tableScale,
  zoomViewport,
  zoneDepth,
  zoneFrame,
  zonePolygon,
  type Frame,
} from "../src/tableGeometry.js";

const viewport = { width: 1200, height: 800 };

function separated(a: Frame, b: Frame): boolean {
  return a.x + a.width < b.x || b.x + b.width < a.x ||
    a.y + a.height < b.y || b.y + b.height < a.y;
}

function contains(outer: Frame, inner: Frame): boolean {
  return inner.x >= outer.x && inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height;
}

function game(change?: (project: Project) => void): GameState {
  const project = createDefaultProject();
  change?.(project);
  const layout = project.layouts[0]!;
  return structuredClone(initializeGame(project, layout.id, createDefaultSeats(), 42).state);
}

function emptyTicTacToe(): GameState {
  const project = JSON.parse(readFileSync(
    new URL("../src/samples/tic-tac-toe.json", import.meta.url),
    "utf8",
  )) as Project;
  return structuredClone(initializeGame(project, "ttt-layout", [
    { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
    { id: "s2", kind: "human", displayName: "Player 2", attributes: [] },
  ], 42).state);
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

function hostedGame(type: "row" | "stack"): GameState {
  const state = game((project) => {
    project.componentDefinitions.find((candidate) => candidate.id === "board")!.size = { width: 20, height: 20 };
    const stack = project.zoneDefinitions.find((candidate) => candidate.id === "stack")!;
    stack.type = type;
    if (stack.shape.kind === "rectangle") stack.shape.width = 50;
    const hosted = project.zoneDefinitions.find((candidate) => candidate.id === "board-pool")!;
    hosted.type = "grid";
    hosted.grid = { rows: 1, columns: 1 };
    project.layouts[0]!.components.find((candidate) => candidate.id === "token")!.cell = { row: 0, column: 0 };
  });
  const pool = state.zones.find((candidate) => candidate.id === "pool")!;
  const stack = state.zones.find((candidate) => candidate.id === "stack")!;
  pool.componentIds = pool.componentIds.filter((id) => id !== "board");
  const hosted = state.zones.find((candidate) => candidate.id === "board-pool")!;
  hosted.componentIds = hosted.componentIds.filter((id) => id !== "token");
  const token = state.components.find((candidate) => candidate.id === "token")!;
  token.zoneId = "pool";
  token.cell = null;
  pool.componentIds.push("token");
  stack.componentIds = [];
  state.components.find((candidate) => candidate.id === "board")!.zoneId = "stack";
  const count = type === "stack" ? 4 : 3;
  for (let index = 1; index < count; index += 1) add(state, `host-${index}`, "stack");
  stack.componentIds.push("board");
  return state;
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
    expect(zoneFrame(state, "pool", viewport)).toEqual({ x: 20, y: 20, width: 600, height: 400 });
    expect(zoneFrame(state, "board-pool", viewport)).toEqual({ x: 60, y: 60, width: 200, height: 200 });
    expect(zoneDepth(state, "pool")).toBe(0);
    expect(zoneDepth(state, "board-pool")).toBe(1);
    const hand = { x: 20, y: 440, width: 360, height: 200 };
    expect(zoneFrame(state, "hand::s1", viewport)).toEqual(hand);
    expect(zoneFrame(state, "hand::s2", viewport)).toEqual(hand);
  });

  it("separates unrelated default zones while allowing intentional containment and per-seat copies", () => {
    const state = game();
    const pool = zoneFrame(state, "pool", viewport);
    const stack = zoneFrame(state, "stack", viewport);
    const hand = zoneFrame(state, "hand::s1", viewport);
    const grid = zoneFrame(state, "grid", viewport);
    const board = componentFrame(state, "board", viewport);
    const boardPool = zoneFrame(state, "board-pool", viewport);
    expect(stack).toEqual({ x: 640, y: 20, width: 200, height: 160 });
    expect(grid).toEqual({ x: 640, y: 220, width: 300, height: 300 });

    const unrelated = [["pool", pool], ["stack", stack], ["hand", hand], ["grid", grid]] as const;
    for (let left = 0; left < unrelated.length; left++) {
      for (let right = left + 1; right < unrelated.length; right++) {
        const [leftName, leftFrame] = unrelated[left]!;
        const [rightName, rightFrame] = unrelated[right]!;
        expect(separated(leftFrame, rightFrame), `${leftName} and ${rightName} must have a gap`).toBe(true);
      }
    }
    for (const [name, frame] of [["stack", stack], ["hand", hand], ["grid", grid]] as const) {
      expect(separated(boardPool, frame), `board-pool and ${name} must not overlap`).toBe(true);
      expect(separated(board, frame), `board and ${name} must not overlap`).toBe(true);
    }
    expect(board).toEqual(pool);
    expect(contains(pool, board)).toBe(true);
    expect(contains(board, boardPool)).toBe(true);
    expect(contains(pool, boardPool)).toBe(true);
    expect(zoneFrame(state, "hand::s2", viewport)).toEqual(hand);
  });

  it("keeps default pieces inside their zones and hits canonical empty targets", () => {
    const state = game();
    expect(contains(zoneFrame(state, "board-pool", viewport), componentFrame(state, "token", viewport))).toBe(true);
    expect(contains(zoneFrame(state, "hand::s1", viewport), componentFrame(state, "card", viewport))).toBe(true);
    expect(state.components.find((component) => component.id === "die")?.cell).toEqual({ row: 0, column: 0 });
    expect(componentFrame(state, "die", viewport)).toEqual({ x: 640, y: 220, width: 40, height: 40 });

    const scale = tableScale(state, viewport);
    expect(scale).toBe(2);
    const gridCenter = { x: 395 * scale, y: 185 * scale };
    expect(gridCenter).toEqual({ x: 790, y: 370 });
    expect(hitTest(state, viewport, gridCenter)).toEqual({ componentId: null, zoneId: "grid" });
    const stackCenter = { x: 370 * scale, y: 50 * scale };
    expect(stackCenter).toEqual({ x: 740, y: 100 });
    expect(hitTest(state, viewport, stackCenter)).toEqual({ componentId: null, zoneId: "stack" });
  });

  it("uses definition footprints, grid cells, and stack offsets", () => {
    const state = game((project) => {
      project.layouts[0]!.components.find((component) => component.id === "die")!.cell = { row: 1, column: 2 };
    });
    expect(componentFrame(state, "die", viewport)).toEqual({ x: 720, y: 260, width: 40, height: 40 });
    const stacked = game();
    add(stacked, "t1", "stack", "token", 2);
    expect(componentFrame(stacked, "t1", viewport)).toEqual({ x: 640, y: 20, width: 40, height: 40 });
    add(stacked, "t2", "stack", "token", 1);
    expect(componentFrame(stacked, "t2", viewport)).toEqual({ x: 644, y: 24, width: 40, height: 40 });
    const grid = game();
    add(grid, "g1", "grid", "token", 7, { row: 0, column: 0 });
    expect(componentFrame(grid, "g1", viewport)).toEqual({ x: 644, y: 224, width: 40, height: 40 });
  });

  it("addresses an empty grid using its snap-sized cells", () => {
    const state = emptyTicTacToe();
    const view = { width: 400, height: 300 };
    expect(cellFrame(state, "board", { row: 0, column: 0 }, view)).toEqual({
      x: 20, y: 20, width: 40, height: 40,
    });
    expect(cellFrame(state, "board", { row: 2, column: 2 }, view)).toEqual({
      x: 100, y: 100, width: 40, height: 40,
    });
    expect(gridCellAt(state, "board", view, { x: 21, y: 21 })).toEqual({ row: 0, column: 0 });
    expect(gridCellAt(state, "board", view, { x: 101, y: 101 })).toEqual({ row: 2, column: 2 });
    expect(gridCellAt(state, "board", view, { x: 19, y: 21 })).toBeNull();
    expect(gridCellAt(state, "board", view, { x: 21, y: 19 })).toBeNull();
    expect(gridCellAt(state, "board", view, { x: 141, y: 21 })).toBeNull();
    expect(gridCellAt(state, "board", view, { x: 21, y: 141 })).toBeNull();
  });

  it("uses declared dimensions for empty and occupied grids and centers pieces", () => {
    const empty = emptyTicTacToe();
    const occupied = emptyTicTacToe();
    const mark = occupied.components.find((component) => component.id === "x-1")!;
    mark.zoneId = "board";
    mark.cell = { row: 0, column: 0 };
    const supply = occupied.zones.find((zone) => zone.componentIds.includes("x-1"))!;
    supply.componentIds = supply.componentIds.filter((id) => id !== "x-1");
    occupied.zones.find((zone) => zone.id === "board")!.componentIds.push("x-1");
    occupied.project.componentDefinitions.find((definition) => definition.id === "mark-x")!.size = {
      width: 10, height: 20,
    };
    const view = { width: 400, height: 300 };
    for (let row = 0; row < 3; row += 1) {
      for (let column = 0; column < 3; column += 1) {
        expect(cellFrame(occupied, "board", { row, column }, view))
          .toEqual(cellFrame(empty, "board", { row, column }, view));
      }
    }
    expect(componentFrame(occupied, "x-1", view)).toEqual({
      x: 35, y: 30, width: 10, height: 20,
    });
    expect(gridCellAt(occupied, "board", view, { x: 140, y: 20 })).toBeNull();
    expect(gridCellAt(occupied, "board", view, { x: 20, y: 140 })).toBeNull();
  });

  it("uses the occupied grid's arrangement size for cell frames and hits", () => {
    const state = game();
    expect(cellFrame(state, "grid", { row: 1, column: 2 }, viewport)).toEqual({
      x: 720, y: 260, width: 40, height: 40,
    });
    expect(gridCellAt(state, "grid", viewport, { x: 721, y: 261 })).toEqual({ row: 1, column: 2 });
  });

  it("flows rows horizontally and wraps pools at the frame width", () => {
    const row = game((project) => { project.zoneDefinitions.find((zone) => zone.id === "stack")!.type = "row"; });
    add(row, "r1", "stack");
    add(row, "r2", "stack", "token", 1);
    expect(componentFrame(row, "r2", viewport)).toEqual({ x: 684, y: 20, width: 40, height: 40 });

    const pool = game((project) => {
      const zone = project.zoneDefinitions.find((candidate) => candidate.id === "stack")!;
      zone.type = "pool";
      if (zone.shape.kind === "rectangle") zone.shape.width = 50;
    });
    add(pool, "p1", "stack");
    add(pool, "p2", "stack", "token", 1);
    add(pool, "p3", "stack", "token", 2);
    expect(componentFrame(pool, "p3", viewport)).toEqual({ x: 640, y: 64, width: 40, height: 40 });
  });

  it("fits rows normally and evenly overlaps overflowing rows with topmost hit testing", () => {
    const fitting = game((project) => {
      const zone = project.zoneDefinitions.find((candidate) => candidate.id === "stack")!;
      zone.type = "row";
      if (zone.shape.kind === "rectangle") zone.shape.width = 100;
    });
    add(fitting, "r1", "stack");
    add(fitting, "r2", "stack", "token", 1);
    expect(componentFrame(fitting, "r2", viewport, "s1").x).toBe(684);

    const overflowing = game((project) => {
      const zone = project.zoneDefinitions.find((candidate) => candidate.id === "stack")!;
      zone.type = "row";
      if (zone.shape.kind === "rectangle") zone.shape.width = 50;
    });
    add(overflowing, "r1", "stack");
    add(overflowing, "r2", "stack", "token", 1);
    add(overflowing, "r3", "stack", "token", 2);
    const frames = ["r1", "r2", "r3"].map((id) => componentFrame(overflowing, id, viewport, "s1"));
    expect(frames[0]!.x).toBe(640);
    expect(frames[1]!.x).toBe(670);
    expect(frames[2]!.x).toBe(700);
    expect(frames[2]!.x + frames[2]!.width).toBe(740);
    expect(hitTest(overflowing, viewport, { x: 675, y: 30 }, "s1")).toEqual({
      componentId: "r2", zoneId: "stack",
    });
    expect(hitTest(overflowing, viewport, { x: 705, y: 30 }, "s1")).toEqual({
      componentId: "r3", zoneId: "stack",
    });
  });

  it("draws and hits only the top three stack offsets in Play", () => {
    const state = game();
    for (let index = 1; index <= 5; index += 1) add(state, `t${index}`, "stack", "token", index);
    const zone = state.zones.find((candidate) => candidate.id === "stack")!;
    expect(drawnComponentIds(state, zone, "s1")).toEqual(["t3", "t4", "t5"]);
    expect(componentFrame(state, "t3", viewport, "s1").x).toBe(640);
    expect(componentFrame(state, "t4", viewport, "s1").x).toBe(644);
    expect(componentFrame(state, "t5", viewport, "s1").x).toBe(648);
    expect(hitTest(state, viewport, { x: 642, y: 22 }, "s1")).toEqual({
      componentId: "t3", zoneId: "stack",
    });
    expect(hitTest(state, viewport, { x: 650, y: 30 }, "s1")).toEqual({
      componentId: "t5", zoneId: "stack",
    });
    expect(componentFrame(state, "t5", viewport).x).toBe(656);
  });

  it("uses Play context for hosted zone frames, polygons, cells, and hits", () => {
    for (const type of ["row", "stack"] as const) {
      const state = hostedGame(type);
      const playHost = componentFrame(state, "board", viewport, "s1");
      const designHost = componentFrame(state, "board", viewport);
      const playZone = zoneFrame(state, "board-pool", viewport, "s1");
      const designZone = zoneFrame(state, "board-pool", viewport);
      expect(playZone.x).toBe(playHost.x + 40);
      expect(designZone.x).toBe(designHost.x + 40);
      expect(playZone.x).not.toBe(designZone.x);
      expect(zonePolygon(state, "board-pool", viewport, "s1")[0]).toEqual({
        x: playZone.x, y: playZone.y,
      });

      const cell = { row: 0, column: 0 };
      const playCell = cellFrame(state, "board-pool", cell, viewport, "s1");
      const designCell = cellFrame(state, "board-pool", cell, viewport);
      expect(playCell.x).toBe(playZone.x);
      expect(designCell.x).toBe(designZone.x);
      const playPoint = { x: playCell.x + 1, y: playCell.y + 1 };
      const designPoint = { x: designCell.x + 1, y: designCell.y + 1 };
      expect(gridCellAt(state, "board-pool", viewport, playPoint, "s1")).toEqual(cell);
      expect(gridCellAt(state, "board-pool", viewport, designPoint)).toEqual(cell);
      expect(hitTest(state, viewport, playPoint, "s1").zoneId).toBe("board-pool");
      expect(hitTest(state, viewport, designPoint).zoneId).toBe("board-pool");
    }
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
      { x: 640, y: 20 }, { x: 840, y: 20 }, { x: 840, y: 180 }, { x: 640, y: 180 },
    ]);
  });

  it("applies zoom and offsets exactly once at public geometry boundaries", () => {
    const state = game();
    const transformed = { ...viewport, zoom: 1.5, offsetX: 7, offsetY: -11 };
    expect(tableScale(state, transformed)).toBe(3);
    expect(zoneFrame(state, "pool", transformed)).toEqual({ x: 37, y: 19, width: 900, height: 600 });
    expect(zoneFrame(state, "board-pool", transformed)).toEqual({ x: 97, y: 79, width: 300, height: 300 });
    expect(componentFrame(state, "token", transformed)).toEqual({ x: 97, y: 79, width: 60, height: 60 });
    expect(zonePolygon(state, "pool", transformed)).toEqual([
      { x: 37, y: 19 }, { x: 937, y: 19 }, { x: 937, y: 619 }, { x: 37, y: 619 },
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
    expect(hitTest(state, viewport, { x: 65, y: 65 })).toEqual({ componentId: "token", zoneId: "board-pool" });
    expect(hitTest(state, viewport, { x: 150, y: 150 })).toEqual({ componentId: null, zoneId: "board-pool" });
    expect(hitTest(state, viewport, { x: 700, y: 100 })).toEqual({ componentId: null, zoneId: "stack" });
    expect(hitTest(state, viewport, { x: 1000, y: 700 })).toEqual({ componentId: null, zoneId: null });
    const transformed = { ...viewport, zoom: 2, offsetX: 100, offsetY: 50 };
    expect(hitTest(state, transformed, { x: 260, y: 210 })).toEqual({ componentId: "token", zoneId: "board-pool" });
    const stacked = game();
    add(stacked, "t1", "stack");
    add(stacked, "t2", "stack");
    expect(hitTest(stacked, viewport, { x: 650, y: 30 })).toEqual({ componentId: "t2", zoneId: "stack" });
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
