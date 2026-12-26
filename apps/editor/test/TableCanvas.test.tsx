import { initializeGame } from "@web-bg/engine";
import type { GameState, Project, ZoneShape } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import TableCanvas, { canvasPoint, cellAtPoint, computeZoneDraft, drawTable, dropTarget, hitTestVisible, isVisibleResizeHandle, panViewport, zoneDraftState, zonePointInHostSpace } from "../src/TableCanvas.js";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import { cellFrame, componentFrame, hitTest, tableScale, zoneDepth, zoneFrame, zonePolygon } from "../src/tableGeometry.js";
import { zoneResizeHandle } from "../src/zoneGeometry.js";

const viewport = { width: 1200, height: 800 };

function game(change?: (project: Project) => void): GameState {
  const project = createDefaultProject();
  change?.(project);
  const layout = project.layouts[0]!;
  return initializeGame(project, layout.id, createDefaultSeats(), 42).state;
}

function add(state: GameState, id: string, zoneId: string): void {
  state.components.push({ id, definitionId: "token", zoneId, position: 0, cell: null, state: null, owner: null, attributes: [], childZoneIds: [] });
  state.zones.find((zone) => zone.id === zoneId)!.componentIds.push(id);
}

function secretGame(): GameState {
  const state = game((project) => {
    project.componentDefinitions.find((component) => component.id === "board")!.size = { width: 20, height: 20 };
  });
  const zone = state.zones.find((candidate) => candidate.id === "hand::s2")!;
  state.components.push({
    id: "secret-card", definitionId: "card", zoneId: zone.id, position: 1, cell: null,
    state: "secret-state", owner: "s2",
    attributes: [{ id: "secret-attribute", definitionId: "rank", name: "secret-attribute", type: "number", value: 99 }],
    childZoneIds: [],
  });
  zone.componentIds.push("secret-card");
  return state;
}

function mockContext() {
  let dash: number[] = [];
  const strokes: { color: CanvasRenderingContext2D["strokeStyle"]; dash: number[] }[] = [];
  const alphas: number[] = [];
  const fills: CanvasRenderingContext2D["fillStyle"][] = [];
  const rectStrokes: CanvasRenderingContext2D["strokeStyle"][] = [];
  const strokeWidths: number[] = [];
  const rectStrokeWidths: number[] = [];
  const methods = {
    clearRect: vi.fn(), strokeRect: vi.fn(() => {
      rectStrokes.push(context.strokeStyle);
      rectStrokeWidths.push(context.lineWidth);
    }), beginPath: vi.fn(), moveTo: vi.fn(),
    lineTo: vi.fn(), closePath: vi.fn(), fillText: vi.fn(),
    fillRect: vi.fn(() => { alphas.push(context.globalAlpha); fills.push(context.fillStyle); }),
    setLineDash: vi.fn((value: number[]) => { dash = value; }),
    stroke: vi.fn(() => {
      strokes.push({ color: context.strokeStyle, dash: [...dash] });
      strokeWidths.push(context.lineWidth);
    }),
  };
  const context = Object.assign(methods, { strokeStyle: "", fillStyle: "", globalAlpha: 1, lineWidth: 1 }) as unknown as CanvasRenderingContext2D;
  return { context, methods, strokes, alphas, fills, rectStrokes, strokeWidths, rectStrokeWidths };
}

function orderedZones(state: GameState) {
  return state.zones
    .map((zone, index) => ({ zone, index, depth: zoneDepth(state, zone.id) }))
    .sort((a, b) => a.depth - b.depth || a.index - b.index)
    .map(({ zone }) => zone);
}

describe("table canvas drawing", () => {
  it("draws the lines of a declared grid", () => {
    const state = game((project) => {
      project.zoneDefinitions.find((zone) => zone.id === "grid")!.grid = { rows: 2, columns: 2 };
    });
    const { context, methods, rectStrokes } = mockContext();
    drawTable(context, state, viewport);
    const cell = cellFrame(state, "grid", { row: 1, column: 1 }, viewport);
    expect(methods.strokeRect).toHaveBeenCalledWith(cell.x, cell.y, cell.width, cell.height);
    expect(rectStrokes).toContain("#999");
  });

  it("highlights legal grid cells with cellFrame instead of the whole zone", () => {
    const state = game((project) => {
      project.zoneDefinitions.find((zone) => zone.id === "grid")!.grid = { rows: 2, columns: 2 };
    });
    const cell = { row: 1, column: 1 };
    const frame = cellFrame(state, "grid", cell, viewport);
    const { context, methods, strokes, rectStrokes, rectStrokeWidths } = mockContext();
    drawTable(
      context, state, viewport, undefined, undefined, undefined, "s1", false,
      ["grid"], "token", [{ zoneId: "grid", cell }],
    );
    expect(methods.strokeRect).toHaveBeenCalledWith(frame.x, frame.y, frame.width, frame.height);
    expect(rectStrokes).toContain("#2f9e44");
    expect(rectStrokeWidths[rectStrokes.indexOf("#2f9e44")]).toBe(3);
    expect(strokes.some((stroke) => stroke.color === "#2f9e44")).toBe(false);
  });

  it("clears and scales the table, draws depth-sorted zone paths, and preserves input", () => {
    const state = game((project) => {
      project.zoneDefinitions.find((zone) => zone.id === "pool")!.name = "Pool α";
      project.zoneDefinitions.find((zone) => zone.id === "stack")!.visibility = "hidden-from-all";
    });
    const before = structuredClone(state);
    const { context, methods, strokes } = mockContext();
    drawTable(context, state, viewport);

    expect(methods.clearRect).toHaveBeenCalledWith(0, 0, 1200, 800);
    expect(methods.strokeRect).toHaveBeenCalledWith(0, 0, 1200, 800);
    expect(methods.beginPath).toHaveBeenCalledTimes(state.zones.length);
    expect(methods.closePath).toHaveBeenCalledTimes(state.zones.length);
    const expectedPoints = orderedZones(state).map((zone) => zonePolygon(state, zone.id, viewport)[0]!);
    expect(methods.moveTo.mock.calls).toEqual(expectedPoints.map((point) => [point.x, point.y]));
    expect(methods.fillText.mock.calls.map((call) => call[0])).toContain("Pool α");
    expect(strokes).toEqual(expect.arrayContaining([
      { color: "#1769aa", dash: [] },
      { color: "#777", dash: [4, 2] },
    ]));
    expect(state).toEqual(before);
  });

  it("uses canonical component order and footprints, with state and owner labels", () => {
    const state = game();
    add(state, "pool-second", "pool");
    add(state, "pool-first", "pool");
    state.components.find((component) => component.id === "card")!.state = "flipped";
    state.components.find((component) => component.id === "token")!.owner = "s2";
    const { context, methods } = mockContext();
    drawTable(context, state, viewport);

    const ids = orderedZones(state).flatMap((zone) => zone.componentIds);
    expect(methods.fillRect).toHaveBeenCalledTimes(ids.length);
    expect(methods.fillRect.mock.calls).toEqual(ids.map((id) => {
      const frame = componentFrame(state, id, viewport);
      return [frame.x, frame.y, frame.width, frame.height];
    }));
    const labels = methods.fillText.mock.calls.map((call) => call[0]);
    expect(labels).toEqual(expect.arrayContaining(["pool-second", "pool-first", "card/flipped@s1", "token@s2"]));
    expect(labels.indexOf("pool-second")).toBeLessThan(labels.indexOf("pool-first"));
  });

  it("draws a translucent ghost with its footprint and label without mutating inputs", () => {
    const state = game();
    const ghost = { componentId: "token", point: { x: 500, y: 600 } };
    const stateBefore = structuredClone(state);
    const ghostBefore = structuredClone(ghost);
    const viewportBefore = structuredClone(viewport);
    const { context, methods, alphas } = mockContext();
    drawTable(context, state, viewport, ghost);

    const frame = componentFrame(state, "token", viewport);
    expect(methods.fillRect).toHaveBeenCalledWith(500, 600, frame.width, frame.height);
    expect(methods.fillText).toHaveBeenCalledWith("Moving token", 502, 612);
    expect(alphas).toContain(0.5);
    expect(context.globalAlpha).toBe(1);
    expect(state).toEqual(stateBefore);
    expect(ghost).toEqual(ghostBefore);
    expect(viewport).toEqual(viewportBefore);
  });

  it("restores the caller's previous ghost alpha", () => {
    const { context } = mockContext();
    context.globalAlpha = 0.25;
    drawTable(context, game(), viewport, { componentId: "token", point: { x: 500, y: 600 } });
    expect(context.globalAlpha).toBe(0.25);
  });

  it("applies the viewport offset to the table outline", () => {
    const state = game();
    const { context, methods } = mockContext();
    const transformed = { ...viewport, zoom: 2, offsetX: 40, offsetY: -30 };
    drawTable(context, state, transformed);
    expect(methods.strokeRect).toHaveBeenCalledWith(
      40, -30, state.project.table.width * tableScale(state, transformed), state.project.table.height * tableScale(state, transformed),
    );
  });

  it("overrides one zone shape with a detached draft and rejects missing zones", () => {
    const state = game();
    const shape: ZoneShape = { kind: "rectangle", x: 1, y: 2, width: 30, height: 40 };
    const before = structuredClone(state);
    const next = zoneDraftState(state, { zoneId: "pool", shape });
    const definition = next.project.zoneDefinitions.find((item) => item.id === "pool")!;
    expect(next).not.toBe(state);
    expect(next.project).not.toBe(state.project);
    expect(next.project.zoneDefinitions).not.toBe(state.project.zoneDefinitions);
    expect(next.zones).toBe(state.zones);
    expect(next.components).toBe(state.components);
    expect(definition).not.toBe(state.project.zoneDefinitions.find((item) => item.id === "pool"));
    expect(definition.shape).toEqual(shape);
    expect(definition.shape).not.toBe(shape);
    expect(next.project.zoneDefinitions.find((item) => item.id === "stack"))
      .toBe(state.project.zoneDefinitions.find((item) => item.id === "stack"));
    expect(state).toEqual(before);
    shape.x = 99;
    expect(definition.shape).toMatchObject({ x: 1 });
    expect(() => zoneDraftState(state, { zoneId: "missing", shape })).toThrow(/exactly one/);
  });

  it("draws draft polygons and frames from the overridden shape without mutating input", () => {
    const state = game();
    const shape: ZoneShape = { kind: "polygon", points: [{ x: 15, y: 15 }, { x: 75, y: 15 }, { x: 45, y: 65 }] };
    const draft = { zoneId: "pool", shape };
    const before = structuredClone(state);
    const overridden = zoneDraftState(state, draft);
    const { context, methods } = mockContext();
    drawTable(context, state, viewport, undefined, undefined, draft);
    const points = zonePolygon(overridden, "pool", viewport);
    expect(methods.moveTo).toHaveBeenCalledWith(points[0]!.x, points[0]!.y);
    for (const point of points.slice(1)) expect(methods.lineTo).toHaveBeenCalledWith(point.x, point.y);
    const frame = zoneFrame(overridden, "pool", viewport);
    expect(methods.fillText).toHaveBeenCalledWith("pool", frame.x + 2, frame.y + 12);
    expect(state).toEqual(before);
  });

  it("draws the selected zone handle with contrasting fill and stroke", () => {
    const state = game();
    const { context, methods, fills, rectStrokes } = mockContext();
    const handle = zoneResizeHandle(state, "pool", viewport);
    drawTable(context, state, viewport, undefined, "pool");
    expect(methods.fillRect).toHaveBeenLastCalledWith(handle.x, handle.y, handle.width, handle.height);
    expect(methods.strokeRect).toHaveBeenLastCalledWith(handle.x, handle.y, handle.width, handle.height);
    expect(fills[fills.length - 1]).toBe("#fff");
    expect(rectStrokes[rectStrokes.length - 1]).toBe("#222");
  });

  it("highlights visible legal zones and selection, but never hidden records", () => {
    const state = secretGame();
    const { context, strokes, strokeWidths, rectStrokes, rectStrokeWidths } = mockContext();
    drawTable(
      context, state, viewport, undefined, undefined, undefined, "s1", false,
      ["pool", "hand::s2"], "token",
    );
    const legalIndex = strokes.findIndex((stroke) => stroke.color === "#2f9e44");
    expect(legalIndex).toBeGreaterThanOrEqual(0);
    expect(strokes.filter((stroke) => stroke.color === "#2f9e44")).toHaveLength(1);
    expect(strokeWidths[legalIndex]).toBe(3);
    const selectedIndex = rectStrokes.indexOf("#f08c00");
    expect(selectedIndex).toBeGreaterThanOrEqual(0);
    expect(rectStrokes.filter((color) => color === "#f08c00")).toHaveLength(1);
    expect(rectStrokeWidths[selectedIndex]).toBe(3);
    expect(context.lineWidth).toBe(1);

    const hidden = mockContext();
    drawTable(
      hidden.context, state, viewport, undefined, undefined, undefined, "s1", true,
      ["hand::s2"], "secret-card",
    );
    expect(hidden.strokes.some((stroke) => stroke.color === "#2f9e44")).toBe(false);
    expect(hidden.rectStrokes).not.toContain("#f08c00");
  });

  it("redacts hidden seat records while preserving full and default drawing", () => {
    const state = secretGame();
    const seat = mockContext();
    drawTable(seat.context, state, viewport, undefined, undefined, undefined, "s1", false);
    const seatLabels = seat.methods.fillText.mock.calls.map((call) => String(call[0]));
    expect(seatLabels).toContain("Hidden (1)");
    expect(seatLabels.join("\\n")).not.toMatch(/secret-card|secret-state|secret-attribute/);
    expect(seat.strokes).toContainEqual({ color: "#777", dash: [4, 2] });

    const full = mockContext();
    drawTable(full.context, state, viewport, undefined, undefined, undefined, "s1", true);
    const fullLabels = full.methods.fillText.mock.calls.map((call) => String(call[0]));
    expect(fullLabels).toContain("secret-card/secret-state@s2");
    expect(fullLabels.join("\\n")).not.toContain("Hidden (1)");

    const defaultView = mockContext();
    drawTable(defaultView.context, state, viewport);
    expect(defaultView.methods.fillText.mock.calls.map((call) => String(call[0])))
      .toContain("secret-card/secret-state@s2");
  });

  it("rejects a null context", () => {
    expect(() => drawTable(null as unknown as CanvasRenderingContext2D, game(), viewport))
      .toThrow(/canvas rendering context.*required/i);
  });
});

describe("canvas pointer geometry", () => {
  it("converts client coordinates and returns a detached pan", () => {
    expect(canvasPoint({ left: 10, top: 20 }, 15, 28)).toEqual({ x: 5, y: 8 });
    const initial = { ...viewport, zoom: 2, offsetX: 10, offsetY: 20 };
    const next = panViewport(initial, 5, -7);
    expect(next).toEqual({ ...initial, offsetX: 15, offsetY: 13 });
    expect(next).not.toBe(initial);
    expect(initial.offsetX).toBe(10);
  });

  it("rejects nonfinite canvas and pan inputs", () => {
    expect(() => canvasPoint({ left: Number.NaN, top: 0 }, 0, 0)).toThrow(RangeError);
    expect(() => canvasPoint({ left: 0, top: 0 }, Number.POSITIVE_INFINITY, 0)).toThrow(RangeError);
    expect(() => panViewport(viewport, Number.NaN, 0)).toThrow(RangeError);
    expect(() => panViewport(viewport, 0, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("converts hosted resize points to host space and computes a resized draft", () => {
    const state = game((project) => { project.table.snapGrid = { width: 10, height: 10 }; });
    expect(zonePointInHostSpace(state, "board-pool", viewport, { x: 212, y: 212 })).toEqual({ x: 96, y: 96 });
    expect(zonePointInHostSpace(state, "board-pool", viewport, { x: 220, y: 220 })).toEqual({ x: 100, y: 100 });
    const original = state.project.zoneDefinitions.find((item) => item.id === "board-pool")!.shape;
    const onError = vi.fn();
    const draft = computeZoneDraft(state, "zone-resize", "board-pool", original,
      { x: 200, y: 200 }, { x: 0, y: 0 }, viewport, onError);
    expect(draft).toEqual({ zoneId: "board-pool", shape: { kind: "rectangle", x: 20, y: 20, width: 70, height: 70 } });
    expect(onError).not.toHaveBeenCalled();
  });

  it("reports invalid resize and returns no draft to commit", () => {
    const state = game((project) => { project.table.snapGrid = { width: 10, height: 10 }; });
    const original = state.project.zoneDefinitions.find((item) => item.id === "pool")!.shape;
    const onError = vi.fn();
    const result = computeZoneDraft(state, "zone-resize", "pool", original,
      { x: 0, y: 0 }, { x: 0, y: 0 }, viewport, onError);
    expect(result).toBeUndefined();
    expect(onError).toHaveBeenCalledWith("Resized rectangle dimensions must be positive.");
  });
});

describe("grid cell hit testing", () => {
  it("returns the declared cell under a point and null for non-grid zones", () => {
    const state = game((project) => {
      project.zoneDefinitions.find((zone) => zone.id === "grid")!.grid = { rows: 2, columns: 2 };
    });
    const cell = { row: 1, column: 0 };
    const frame = cellFrame(state, "grid", cell, viewport);
    const point = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
    expect(cellAtPoint(state, viewport, "grid", point)).toEqual(cell);
    expect(cellAtPoint(state, viewport, "pool", point)).toBeNull();
  });
});

describe("visible hit testing", () => {
  it("hides hidden components and zones only in seat view", () => {
    const state = secretGame();
    const secretFrame = componentFrame(state, "secret-card", viewport);
    const componentPoint = { x: secretFrame.x + secretFrame.width / 2, y: secretFrame.y + secretFrame.height / 2 };
    const handFrame = zoneFrame(state, "hand::s2", viewport);
    const zonePoint = { x: handFrame.x + handFrame.width - 2, y: handFrame.y + handFrame.height - 2 };
    for (const point of [componentPoint, zonePoint]) {
      const fullHit = hitTest(state, viewport, point);
      expect(fullHit.zoneId).toBe("hand::s2");
      expect(hitTestVisible(state, viewport, point, "s1", false)).toEqual({ componentId: null, zoneId: null });
      expect(hitTestVisible(state, viewport, point, "s1", true)).toEqual(fullHit);
      expect(hitTestVisible(state, viewport, point, "s1")).toEqual(fullHit);
      expect(hitTestVisible(state, viewport, point, "s2", false)).toEqual(fullHit);
    }
    expect(hitTest(state, viewport, componentPoint).componentId).toBe("secret-card");
    expect(dropTarget(state, viewport, zonePoint, "s1", false)).toBeNull();
    expect(dropTarget(state, viewport, zonePoint, "s1", true)).toBe("hand::s2");
  });
});

describe("visible resize handles", () => {
  it("rejects hidden selected zones without disabling visible handles", () => {
    const state = secretGame();
    const hiddenHandle = zoneResizeHandle(state, "hand::s2", viewport);
    const hiddenPoint = { x: hiddenHandle.x + hiddenHandle.width / 2, y: hiddenHandle.y + hiddenHandle.height / 2 };
    expect(isVisibleResizeHandle(state, viewport, hiddenPoint, "hand::s2", "s1", false, true)).toBe(false);
    expect(isVisibleResizeHandle(state, viewport, hiddenPoint, "hand::s2", "s1", true, true)).toBe(true);
    expect(isVisibleResizeHandle(state, viewport, hiddenPoint, "hand::s2", "s1", false, false)).toBe(false);
    expect(isVisibleResizeHandle(state, viewport, hiddenPoint, undefined, "s1", false, true)).toBe(false);

    const visibleHandle = zoneResizeHandle(state, "stack", viewport);
    const visiblePoint = { x: visibleHandle.x + visibleHandle.width / 2, y: visibleHandle.y + visibleHandle.height / 2 };
    expect(isVisibleResizeHandle(state, viewport, visiblePoint, "stack", "s1", false, true)).toBe(true);
  });
});

describe("canvas drop targets", () => {
  it("returns the hit zone ID and null for a miss", () => {
    const state = game((project) => {
      project.componentDefinitions.find((component) => component.id === "board")!.size = { width: 20, height: 20 };
    });
    expect(dropTarget(state, viewport, { x: 700, y: 100 })).toBe("stack");
    expect(dropTarget(state, viewport, { x: 1000, y: 700 })).toBeNull();
  });
});

describe("TableCanvas", () => {
  it("server-renders an accessible responsive canvas with fallback text", () => {
    const html = renderToStaticMarkup(<TableCanvas state={game()} />);
    expect(html).toContain('class="canvas-viewport"');
    expect(html).toContain("<canvas");
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Game table"');
    expect(html).toContain('width="1200"');
    expect(html).toContain('height="800"');
    expect(html).toMatch(/touch-action:\s*none/);
    expect(html).toContain("Your browser does not support canvas.");
  });

  it("server-renders viewport dimensions", () => {
    const html = renderToStaticMarkup(<TableCanvas state={game()} viewport={{ width: 640, height: 480 }} />);
    expect(html).toContain('width="640"');
    expect(html).toContain('height="480"');
  });
});
