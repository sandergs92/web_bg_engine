import { initializeGame } from "@web-bg/engine";
import type { GameState, Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { shapeToTable, zoneShapeSpace } from "../src/design/table/coordinates.js";
import { applyShapeChanges, moveZones, resizeZone } from "../src/design/table/draft.js";
import { bounds } from "../src/table/geometry.js";
import { layoutTable } from "../src/table/layout.js";
import type { TableLayout } from "../src/table/layout.js";

function game(project: Project = createDefaultProject()): GameState {
  const layout = project.layouts[0];
  if (layout === undefined) throw new Error("Missing default layout");
  return initializeGame(project, layout.id, createDefaultSeats(), 42, { setup: false }).state;
}

function table(state: GameState): TableLayout {
  return layoutTable(state, { viewer: null, view: null, play: false });
}

function expectBox(
  actual: { x: number; y: number; width: number; height: number },
  expected: typeof actual,
) {
  expect(actual.x).toBeCloseTo(expected.x);
  expect(actual.y).toBeCloseTo(expected.y);
  expect(actual.width).toBeCloseTo(expected.width);
  expect(actual.height).toBeCloseTo(expected.height);
}

describe("Design table drafts", () => {
  it("converts board-pool through its host scale and origin", () => {
    const state = game();
    const layout = table(state);
    const zone = layout.zones.find((candidate) => candidate.definition.id === "board-pool");
    if (zone === undefined) throw new Error("Missing board-pool");
    const space = zoneShapeSpace(zone);
    if (space === null) throw new Error("Expected a valid host transform");
    expect(space.scale.x).not.toBe(1);
    expectBox(bounds(shapeToTable(zone.definition.shape, space)), zone.box);

    const delta = { x: 12, y: -6 };
    const result = moveZones(state.project, layout, ["board-pool"], delta, {
      step: { width: 10, height: 10 },
      scale: 2,
      snap: false,
    });
    expect(result.changes).toHaveLength(1);
    const change = result.changes[0]!;
    expectBox(bounds(shapeToTable(change.shape, space)), {
      x: zone.box.x + delta.x,
      y: zone.box.y + delta.y,
      width: zone.box.width,
      height: zone.box.height,
    });
    const original = zone.definition.shape;
    if (original.kind !== "rectangle" || change.shape.kind !== "rectangle") {
      throw new Error("Expected rectangular board-pool geometry");
    }
    expect(change.shape.x - original.x).toBeCloseTo(delta.x / space.scale.x);

    const resized = resizeZone(
      state.project,
      layout,
      "board-pool",
      "right",
      { x: 5, y: 0 },
      {
        step: { width: 10, height: 10 },
        scale: 2,
        snap: false,
      },
    );
    const resizedShape = resized.changes[0]!.shape;
    expectBox(bounds(shapeToTable(resizedShape, space)), {
      x: zone.box.x,
      y: zone.box.y,
      width: zone.box.width + 5,
      height: zone.box.height,
    });
  });

  it("lets a hosted child follow a selected host without moving twice", () => {
    const state = game();
    const layout = table(state);
    const pool = layout.zones.find((zone) => zone.definition.id === "pool")!;
    const child = layout.zones.find((zone) => zone.definition.id === "board-pool")!;
    const result = moveZones(state.project, layout, ["pool", "board-pool"], { x: 10, y: 0 }, {
      step: { width: 10, height: 10 },
      scale: 2,
      snap: false,
    });
    expect(result.changes.map((change) => change.zoneId)).toEqual(["pool"]);
    const changed = applyShapeChanges(state.project, result.changes);
    const after = table({ ...state, project: changed });
    const movedPool = after.zones.find((zone) => zone.definition.id === "pool")!;
    const movedChild = after.zones.find((zone) => zone.definition.id === "board-pool")!;
    expect(movedPool.box.x - pool.box.x).toBeCloseTo(10);
    expect(movedChild.box.x - child.box.x).toBeCloseTo(10);
  });

  it("skips hosted geometry with a zero or non-finite scale", () => {
    const project = createDefaultProject();
    const pool = project.zoneDefinitions.find((zone) => zone.id === "pool");
    if (pool?.shape.kind !== "rectangle") throw new Error("Expected a rectangular pool");
    pool.shape.width = 5;
    pool.shape.height = 5;
    const state = game(project);
    const layout = table(state);
    const child = layout.zones.find((zone) => zone.definition.id === "board-pool")!;
    expect(child.box.width).toBe(0);
    expect(zoneShapeSpace(child)).toBeNull();
    const moved = moveZones(state.project, layout, ["board-pool"], { x: 10, y: 0 }, {
      step: { width: 10, height: 10 },
      scale: 2,
      snap: false,
    });
    const resized = resizeZone(state.project, layout, "board-pool", "right", { x: 10, y: 0 }, {
      step: { width: 10, height: 10 },
      scale: 2,
      snap: false,
    });
    expect(moved.changes).toEqual([]);
    expect(resized.changes).toEqual([]);
    expect(JSON.stringify({ moved, resized })).not.toMatch(/NaN|Infinity/);
  });

  it("uses the group's outer box for alignment guides", () => {
    const state = game();
    const layout = table(state);
    const result = moveZones(
      state.project,
      layout,
      ["stack", "grid"],
      { x: -169, y: 0 },
      {
        step: { width: 10, height: 10 },
        scale: 2,
      },
    );
    expect(result.changes).toHaveLength(2);
    expect(result.guides.vertical).toContain(300);
  });

  it("moves every selected zone by the same table delta", () => {
    const state = game();
    const layout = table(state);
    const ids = ["stack", "grid"];
    const before = ids.map((id) => layout.zones.find((zone) => zone.definition.id === id)!);
    const delta = { x: 5, y: 7 };
    const result = moveZones(state.project, layout, ids, delta, {
      step: { width: 10, height: 10 },
      scale: 2,
      snap: false,
    });
    expect(result.changes).toHaveLength(2);
    for (const [index, id] of ids.entries()) {
      const zone = before[index]!;
      const space = zoneShapeSpace(zone);
      if (space === null) throw new Error("Expected a valid host transform");
      const change = result.changes.find((candidate) => candidate.zoneId === id)!;
      expectBox(bounds(shapeToTable(change.shape, space)), {
        x: zone.box.x + delta.x,
        y: zone.box.y + delta.y,
        width: zone.box.width,
        height: zone.box.height,
      });
    }
    const changed = applyShapeChanges(state.project, result.changes);
    expect(changed.zoneDefinitions.find((zone) => zone.id === "pool")).toEqual(
      state.project.zoneDefinitions.find((zone) => zone.id === "pool"),
    );
  });
});
