import { initializeGame } from "@web-bg/engine";
import type { GameState, Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import TableCanvas, { drawTable } from "../src/TableCanvas.js";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import { componentFrame, zoneDepth, zonePolygon } from "../src/tableGeometry.js";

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

function mockContext() {
  let dash: number[] = [];
  const strokes: { color: CanvasRenderingContext2D["strokeStyle"]; dash: number[] }[] = [];
  const methods = {
    clearRect: vi.fn(), strokeRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(),
    lineTo: vi.fn(), closePath: vi.fn(), fillText: vi.fn(), fillRect: vi.fn(),
    setLineDash: vi.fn((value: number[]) => { dash = value; }),
    stroke: vi.fn(() => { strokes.push({ color: context.strokeStyle, dash: [...dash] }); }),
  };
  const context = Object.assign(methods, { strokeStyle: "", fillStyle: "" }) as unknown as CanvasRenderingContext2D;
  return { context, methods, strokes };
}

function orderedZones(state: GameState) {
  return state.zones
    .map((zone, index) => ({ zone, index, depth: zoneDepth(state, zone.id) }))
    .sort((a, b) => a.depth - b.depth || a.index - b.index)
    .map(({ zone }) => zone);
}

describe("table canvas drawing", () => {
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

  it("rejects a null context", () => {
    expect(() => drawTable(null as unknown as CanvasRenderingContext2D, game(), viewport))
      .toThrow(/canvas rendering context.*required/i);
  });
});

describe("TableCanvas", () => {
  it("server-renders an accessible canvas with default dimensions and fallback text", () => {
    const html = renderToStaticMarkup(<TableCanvas state={game()} />);
    expect(html).toContain("<canvas");
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Game table"');
    expect(html).toContain('width="1200"');
    expect(html).toContain('height="800"');
    expect(html).toContain("Your browser does not support canvas.");
  });
});
