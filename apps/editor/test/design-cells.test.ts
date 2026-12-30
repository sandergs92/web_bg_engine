import { describe, expect, it } from "vitest";
import type { CellAddress, Project } from "@web-bg/engine";

import {
  defaultOutline,
  gridForOutline,
  outlineDetails,
  setCellNames,
  setGridCellKind,
  setGridOutline,
  setGridSide,
  toggleGridCell,
} from "../src/design/edits/index.js";
import { setZoneGrid } from "../src/design/edits/zones.js";
import { placeOnTable } from "../src/design/edits/table.js";
import { hexGridCells } from "../src/table/hex.js";
import { squareGridCells } from "../src/table/square.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";
import { createHexProject } from "./fixtures/hexProject.js";

function board(project: Project) {
  const zone = project.zoneDefinitions.find((candidate) => candidate.id === "board-def");
  if (zone?.grid === undefined) throw new Error("Missing board grid.");
  return zone.grid;
}

function at(row: number, column: number): CellAddress {
  return { row, column };
}

describe("grid outlines in Design", () => {
  it("compiles and recognises the slanted board, triangle and hexagon", () => {
    const slanted = gridForOutline({ kind: "slanted", rows: 4, columns: 6 });
    expect(slanted).toEqual({ rows: 4, columns: 6, cells: "hex" });
    expect(outlineDetails(slanted)).toEqual({ kind: "slanted", rows: 4, columns: 6 });

    const triangle = gridForOutline({ kind: "triangle", rows: 4 });
    expect(triangle.rows).toBe(4);
    expect(triangle.columns).toBe(4);
    expect(triangle.missing).toHaveLength(6);
    expect(outlineDetails(triangle)).toEqual({ kind: "triangle", rows: 4 });

    const hexagon = gridForOutline({ kind: "hexagon", side: 3 });
    expect(hexagon.rows).toBe(5);
    expect(hexagon.columns).toBe(5);
    expect(hexagon.missing).toHaveLength(6);
    expect(outlineDetails(hexagon)).toEqual({ kind: "hexagon", side: 3 });
  });

  it("compiles and recognises a rectangle with odd rows shifted right", () => {
    const rectangle = gridForOutline({ kind: "rectangle", rows: 4, cellsPerRow: 3 });
    expect(rectangle.rows).toBe(4);
    expect(rectangle.columns).toBe(5);
    expect(rectangle.missing).toHaveLength(8);
    expect(outlineDetails(rectangle)).toEqual({
      kind: "rectangle",
      rows: 4,
      cellsPerRow: 3,
    });
    expect(rectangle.missing).toContainEqual(at(0, 3));
    expect(rectangle.missing).toContainEqual(at(1, 0));
    expect(rectangle.missing).toContainEqual(at(3, 1));
    expect(rectangle.missing).not.toContainEqual(at(1, 1));
  });

  it("keeps an unrecognised left-out shape as Own shape", () => {
    const grid = gridForOutline({ kind: "slanted", rows: 3, columns: 3 });
    grid.missing = [at(1, 1)];
    expect(outlineDetails(grid)).toEqual({ kind: "own", rows: 3, columns: 3 });
  });

  it("chooses dimensions from the current board", () => {
    const grid = gridForOutline({ kind: "slanted", rows: 4, columns: 8 });
    expect(defaultOutline("triangle", grid)).toEqual({ kind: "triangle", rows: 8 });
    expect(defaultOutline("hexagon", grid)).toEqual({ kind: "hexagon", side: 5 });
    expect(defaultOutline("rectangle", grid)).toEqual({
      kind: "rectangle",
      rows: 4,
      cellsPerRow: 8,
    });
  });

  it("toggles cells and refuses to strand a named starting piece", () => {
    const layoutId = "hex-layout-7";
    let project = createHexProject(7);
    project = placeOnTable(project, layoutId, "red-counter", {
      zoneId: "board",
      cell: at(0, 0),
    });
    project = placeOnTable(project, layoutId, "red-counter", {
      zoneId: "board",
      cell: at(3, 3),
    });
    expect(() => toggleGridCell(project, "board-def", at(3, 3), layoutId)).toThrow(
      "Red counter 3 stands in D4. Move it first.",
    );
    const toggled = toggleGridCell(project, "board-def", at(2, 2), layoutId);
    expect(board(toggled).missing).toContainEqual(at(2, 2));
    const restored = toggleGridCell(toggled, "board-def", at(2, 2), layoutId);
    expect(board(restored).missing).toBeUndefined();
  });

  it("reports smaller dimensions and other layouts in plain words", () => {
    const layoutId = "hex-layout-7";
    let project = createHexProject(7);
    project = placeOnTable(project, layoutId, "red-counter", {
      zoneId: "board",
      cell: at(3, 3),
    });
    expect(() => setZoneGrid(project, "board-def", { rows: 3, columns: 7 }, [], layoutId)).toThrow(
      "Red counter 2 stands in D4. Move it first.",
    );

    const other = structuredClone(project.layouts[0]!);
    other.id = "other-layout";
    other.name = "Other layout";
    project.layouts.push(other);
    const open = structuredClone(other);
    open.id = "open-layout";
    open.name = "Open layout";
    open.zones = [];
    open.components = [];
    project.layouts.push(open);
    expect(() =>
      setZoneGrid(project, "board-def", { rows: 3, columns: 7 }, [], "open-layout"),
    ).toThrow("7 by 7: Red counter 2 stands in D4 and 1 more. Move them first.");
  });

  it("clears outline missing cells only for a recognised outline", () => {
    let project = createHexProject(7);
    project = setGridOutline(project, "board-def", { kind: "triangle", rows: 4 }, "hex-layout-7");
    project = setGridCellKind(project, "board-def", "square", "hex-layout-7");
    expect(board(project).cells).toBe("square");
    expect(board(project).missing).toBeUndefined();

    project = setGridCellKind(project, "board-def", "hex", "hex-layout-7");
    project = setGridOutline(project, "board-def", { kind: "slanted", rows: 3, columns: 3 });
    project = toggleGridCell(project, "board-def", at(1, 1));
    project = setGridCellKind(project, "board-def", "square");
    expect(board(project).missing).toContainEqual(at(1, 1));
  });

  it("keeps sides and cell names editable and optional", () => {
    let project = createHexProject(7);
    project = setGridSide(project, "board-def", "top", "");
    expect(project.zoneDefinitions.find((zone) => zone.id === "board-def")?.sides?.top).toBe(
      undefined,
    );
    project = setCellNames(project, "board-def", null);
    expect(project.zoneDefinitions.find((zone) => zone.id === "board-def")?.cellNames).toBe(
      undefined,
    );
    project = setCellNames(project, "board-def", { rows: "numbers", columns: "letters" });
    expect(project.zoneDefinitions.find((zone) => zone.id === "board-def")?.cellNames).toEqual({
      rows: "numbers",
      columns: "letters",
    });
  });

  it("fits hex boards by present cells and includes all cells only in edit mode", () => {
    const project = createHexProject(7);
    const zone = project.zoneDefinitions.find((candidate) => candidate.id === "board-def");
    if (zone?.grid === undefined) throw new Error("Missing hex board.");
    const box = { x: 0, y: 0, width: 500, height: 400 };
    zone.grid = { ...zone.grid, rows: 3, columns: 3 };
    zone.grid.missing = [at(0, 1), at(0, 2), at(1, 2)];
    delete zone.cellNames;
    const present = hexGridCells(zone, box);
    const xs = present.flatMap((cell) => cell.polygon?.map((point) => point.x) ?? []);
    const ys = present.flatMap((cell) => cell.polygon?.map((point) => point.y) ?? []);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(box.width / 2);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(box.height / 2);
    const editing = hexGridCells(zone, box, true);
    expect(editing).toHaveLength(9);
    const full = hexGridCells({ ...zone, grid: { ...zone.grid, missing: [] } }, box);
    for (const cell of editing) {
      const expected = full.find(
        (candidate) =>
          candidate.cell.row === cell.cell.row && candidate.cell.column === cell.cell.column,
      );
      expect(cell.polygon).toEqual(expected?.polygon);
      expect(cell.box).toEqual(expected?.box);
    }
  });

  it("divides square grids evenly even when cells are taller than wide", () => {
    const project = createDefaultProject();
    const zone = project.zoneDefinitions.find((candidate) => candidate.id === "grid");
    if (zone === undefined) throw new Error("Missing square grid.");
    zone.grid = { rows: 2, columns: 3 };
    const cells = squareGridCells(zone, { x: 0, y: 0, width: 200, height: 90 });
    expect(cells).toHaveLength(6);
    for (const cell of cells) {
      expect(cell.box.width).toBeCloseTo(200 / 3);
      expect(cell.box.height).toBe(45);
    }
    expect(cells[0]?.box).toEqual({ x: 0, y: 0, width: 200 / 3, height: 45 });
    expect(cells[5]?.box.x).toBeCloseTo(400 / 3);
  });
});
