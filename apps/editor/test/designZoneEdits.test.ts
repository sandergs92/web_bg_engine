import { initializeGame } from "@web-bg/engine";
import type { Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import {
  addZone,
  deleteZone,
  duplicateZone,
  setBorders,
  setPerPlayer,
  setZoneGrid,
  setZoneHost,
  setZoneKind,
  setZoneShape,
  updateZone,
} from "../src/design/edits/zones.js";
import { moveComponentInLayout } from "../src/layoutDraft.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { placeOnTable } from "../src/design/edits/table.js";
import { layoutTable } from "../src/table/layout.js";

const rectangle = { kind: "rectangle", x: 0, y: 0, width: 50, height: 50 } as const;

function zoneBox(project: Project, zoneId: string) {
  const state = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(), 0).state;
  const zone = layoutTable(state, { viewer: null, view: null, play: false }).zones.find(
    (candidate) => candidate.definition.id === zoneId,
  );
  if (zone === undefined) throw new Error("Missing zone layout.");
  return zone.box;
}

function expectBox(
  actual: { x: number; y: number; width: number; height: number },
  expected: typeof actual,
) {
  expect(actual.x).toBeCloseTo(expected.x, 5);
  expect(actual.y).toBeCloseTo(expected.y, 5);
  expect(actual.width).toBeCloseTo(expected.width, 5);
  expect(actual.height).toBeCloseTo(expected.height, 5);
}

describe("zone edits", () => {
  it("adds and updates a zone in every layout", () => {
    const project = createDefaultProject();
    project.layouts.push(structuredClone(project.layouts[0]!));
    project.layouts[1]!.id = "second";
    const next = addZone(project, "pool", "Draw pile", rectangle);
    expect(next.zoneDefinitions.at(-1)?.id).toBe("draw-pile");
    const second = addZone(next, "pool", "Draw pile", rectangle);
    expect(second.zoneDefinitions.at(-1)?.id).toBe("draw-pile-2");
    expect(
      next.layouts.every((layout) =>
        layout.zones.some((zone) => zone.definitionId === "draw-pile"),
      ),
    ).toBe(true);
    const updated = updateZone(next, "draw-pile", { name: "Draw pile" });
    expect(updated.zoneDefinitions.find((zone) => zone.id === "draw-pile")?.name).toBe("Draw pile");
  });

  it("changes grids and shapes and validates free shapes", () => {
    const project = createDefaultProject();
    const withGridZone = addZone(project, "grid", "Cells", rectangle);
    expect(withGridZone.zoneDefinitions.at(-1)?.grid).toEqual({ rows: 3, columns: 3 });
    const grid = setZoneGrid(project, "grid", { rows: 2, columns: 3 });
    expect(grid.zoneDefinitions.find((zone) => zone.id === "grid")?.grid).toEqual({
      rows: 2,
      columns: 3,
    });
    expect(() =>
      setZoneShape(project, "grid", {
        kind: "polygon",
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      }),
    ).toThrow(/three points/);
  });

  it("duplicates and deletes zones while removing their placed pieces", () => {
    const project = createDefaultProject();
    const duplicate = duplicateZone(project, "pool");
    expect(duplicate.zoneDefinitions.some((zone) => zone.id === "pool-copy")).toBe(true);
    expect(
      duplicate.layouts.every((layout) =>
        layout.zones.some((zone) => zone.definitionId === "pool-copy"),
      ),
    ).toBe(true);
    const deleted = deleteZone(duplicate, "pool");
    expect(deleted.zoneDefinitions.some((zone) => zone.id === "pool")).toBe(false);
    expect(
      deleted.layouts.every((layout) =>
        layout.components.every((piece) => piece.definitionId !== "board"),
      ),
    ).toBe(true);
  });

  it("does not remove same-named copies from other layouts", () => {
    const project = createDefaultProject();
    const second = moveComponentInLayout(structuredClone(project.layouts[0]!), "board", "stack");
    project.layouts.push({ ...second, id: "second-layout" });
    const deleted = deleteZone(project, "pool");
    expect(deleted.layouts[0]?.components.some((piece) => piece.id === "board")).toBe(false);
    expect(deleted.layouts[1]?.components.some((piece) => piece.id === "board")).toBe(true);
  });

  it("sets ordinary borders and retains derived links", () => {
    const project = createDefaultProject();
    const next = setBorders(project, "pool", ["stack", "hand"]);
    const zone = next.zoneDefinitions.find((candidate) => candidate.id === "pool")!;
    expect(zone.adjacency.filter((link) => link.kind === "zone")).toHaveLength(2);
    expect(zone.adjacency.some((link) => link.kind === "derived")).toBe(false);
    expect(
      next.zoneDefinitions.find((candidate) => candidate.id === "stack")?.adjacency,
    ).toContainEqual(expect.objectContaining({ targetZoneId: "pool" }));
    const removed = setBorders(next, "pool", ["stack"]);
    expect(
      removed.zoneDefinitions.find((candidate) => candidate.id === "hand")?.adjacency,
    ).not.toContainEqual(expect.objectContaining({ targetZoneId: "pool" }));
  });

  it("creates hands per player and grids three by three", () => {
    const project = createDefaultProject();
    const hand = addZone(project, "hand", "New hand", rectangle);
    expect(hand.zoneDefinitions.at(-1)).toMatchObject({
      perSeat: true,
      visibility: "owner-only",
    });
    const grid = addZone(hand, "grid", "New grid", rectangle);
    expect(grid.zoneDefinitions.at(-1)?.grid).toEqual({ rows: 3, columns: 3 });
  });

  it("assigns free cells when entering a grid and clears them when leaving", () => {
    const project = createDefaultProject();
    const layoutId = project.layouts[0]!.id;
    const one = placeOnTable(project, layoutId, "token", { zoneId: "stack" });
    const two = placeOnTable(one, layoutId, "token", { zoneId: "stack" });
    const grid = setZoneKind(two, "stack", "grid", createDefaultSeats());
    expect(
      grid.layouts[0]?.components
        .filter((piece) => piece.zoneId === "stack")
        .map((piece) => piece.cell),
    ).toEqual([
      { row: 0, column: 0 },
      { row: 0, column: 1 },
    ]);
    const row = setZoneKind(grid, "stack", "row", createDefaultSeats());
    expect(
      row.layouts[0]?.components
        .filter((piece) => piece.zoneId === "stack")
        .map((piece) => piece.cell),
    ).toEqual([null, null]);
  });

  it("reports a full grid in words and reconciles player ownership", () => {
    const project = createDefaultProject();
    const layoutId = project.layouts[0]!.id;
    const one = placeOnTable(project, layoutId, "token", { zoneId: "stack" });
    const two = placeOnTable(one, layoutId, "token", { zoneId: "stack" });
    const grid = setZoneKind(two, "stack", "grid", createDefaultSeats());
    expect(() => setZoneGrid(grid, "stack", { rows: 1, columns: 1 }, createDefaultSeats())).toThrow(
      /no free cell left for/,
    );
    const withSecond = placeOnTable(project, layoutId, "card", {
      zoneId: "hand",
      player: "s2",
    });
    const on = setPerPlayer(withSecond, "hand", true, createDefaultSeats());
    expect(
      on.layouts[0]?.components
        .filter((piece) => piece.zoneId === "hand")
        .map((piece) => piece.owner),
    ).toEqual(["s1", "s2"]);
    const off = setPerPlayer(on, "hand", false, createDefaultSeats());
    expect(
      off.layouts[0]?.components
        .filter((piece) => piece.zoneId === "hand")
        .map((piece) => piece.owner),
    ).toEqual([null, null]);
  });

  it("sets a placed-piece host and preserves the zone's screen position", () => {
    const project = createDefaultProject();
    const second = structuredClone(project.layouts[0]!);
    second.id = "layout-2";
    project.layouts.push(second);
    const before = zoneBox(project, "board-pool");
    const table = setZoneHost(project, "layout-default", createDefaultSeats(), "board-pool", null);
    expect(table.zoneDefinitions.find((zone) => zone.id === "board-pool")?.host).toEqual({
      kind: "table",
    });
    expect(
      table.layouts[0]?.components.find((piece) => piece.id === "board")?.childZoneIds,
    ).not.toContain("board-pool");
    expectBox(zoneBox(table, "board-pool"), before);
    const hosted = setZoneHost(
      table,
      "layout-default",
      createDefaultSeats(),
      "board-pool",
      "board",
    );
    expect(hosted.zoneDefinitions.find((zone) => zone.id === "board-pool")?.host).toEqual({
      kind: "board",
      componentId: "board",
    });
    expect(
      hosted.layouts[0]?.components.find((piece) => piece.id === "board")?.childZoneIds,
    ).toContain("board-pool");
    expectBox(zoneBox(hosted, "board-pool"), before);
    expect(
      hosted.layouts.every((layout) =>
        layout.components
          .find((piece) => piece.id === "board")
          ?.childZoneIds.includes("board-pool"),
      ),
    ).toBe(true);
  });

  it("asks for a missing placed piece in another layout", () => {
    const project = createDefaultProject();
    const second = structuredClone(project.layouts[0]!);
    second.id = "layout-2";
    second.name = "Layout 2";
    second.components = second.components.filter((piece) => piece.id !== "board");
    second.zones = second.zones.map((zone) => ({
      ...zone,
      componentIds: zone.componentIds.filter((id) => id !== "board"),
    }));
    project.layouts.push(second);
    expect(() =>
      setZoneHost(project, "layout-default", createDefaultSeats(), "board-pool", "board"),
    ).toThrow("Place the Board in Layout 2 first.");
  });
});
