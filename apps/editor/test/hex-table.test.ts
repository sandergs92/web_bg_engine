import { initializeGame, viewFor } from "@web-bg/engine";
import type { DerivedValueDefinition, GameState, Project, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { cellName, cellNameForState, directionalCell } from "../src/cellNames.js";
import { layoutTable } from "../src/table/layout.js";
import { buildScene, hitTest } from "../src/table/scene.js";
import type { Scene } from "../src/table/scene.js";
import { roundTokenShape } from "../src/table/pieceShape.js";
import { targetAt } from "../src/table/stage/utils.js";
import { tablePalette } from "../src/theme/palette.js";
import { drawScene } from "../src/table/draw/index.js";
import { fakeContext } from "./fakeContext.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { createHexProject } from "./fixtures/hexProject.js";

function seats(): Seat[] {
  return createDefaultSeats(2);
}

function game(project: Project): GameState {
  const layout = project.layouts[0];
  if (layout === undefined) throw new Error("Missing fixture layout");
  return structuredClone(initializeGame(project, layout.id, seats(), 42).state);
}

function sceneFor(state: GameState, width = 1440, height = 900): Scene {
  const layout = layoutTable(state, { viewer: null, view: null, play: false });
  return buildScene({
    state,
    layout,
    view: null,
    viewer: null,
    values: viewFor(state, "s1").derivedValues ?? {},
    size: { width, height },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    camera: null,
    measure: (text, size) => text.length * size * 0.55,
  });
}

function board(state: GameState | Project) {
  const project = "project" in state ? state.project : state;
  const definition = project.zoneDefinitions.find((zone) => zone.id === "board-def");
  if (definition === undefined) throw new Error("Missing board definition");
  return definition;
}

function cellCentre(scene: Scene, row: number, column: number) {
  const cell = scene.items.find(
    (item) =>
      item.kind === "cell" &&
      item.zoneId === "board" &&
      item.cell.row === row &&
      item.cell.column === column,
  );
  if (cell?.kind !== "cell") throw new Error(`Missing cell ${row},${column}`);
  return {
    item: cell,
    point: { x: cell.box.x + cell.box.width / 2, y: cell.box.y + cell.box.height / 2 },
  };
}

describe("six-sided table grids", () => {
  it.each([7, 11] as const)("lays out a regular %i by %i board with names and sides", (size) => {
    const state = game(createHexProject(size));
    const layout = layoutTable(state, { viewer: null, view: null, play: false });
    const laidOut = layout.zones.find((zone) => zone.zoneId === "board");
    expect(laidOut?.cells).toHaveLength(size * size);
    expect(laidOut?.cells.every((cell) => cell.polygon?.length === 6)).toBe(true);
    expect(laidOut?.cells.some((cell) => cell.bands?.length === 2)).toBe(true);
    const scene = sceneFor(state);
    const names = scene.items.filter((item) => item.kind === "label" && item.cellName === true);
    expect(names.length).toBeGreaterThanOrEqual(size * 2);
    expect(cellName(board(state), { row: size - 1, column: 3 })).toBe("D1");
    expect(cellNameForState(state, "board", { row: 0, column: 3 })).toBe(`D${size}`);
  });

  it("offers generated targets only on existing cells and initializes scored endings", () => {
    const project = createHexProject(7, "progress");
    const missing = { row: 2, column: 2 };
    board(project).grid!.missing = [missing];
    const state = game(project);
    const moves = viewFor(state, "s1").legalMoves ?? [];
    expect(moves.length).toBeGreaterThan(40);
    expect(
      moves.every((move) => {
        const cell = move.payload.cell;
        if (typeof cell !== "object" || cell === null || Array.isArray(cell)) return false;
        return missing.row !== cell.row || missing.column !== cell.column;
      }),
    ).toBe(true);
    const ended = game(createHexProject(7, "ended"));
    expect(ended.status).toBe("ended");
    expect(ended.scores).toEqual({ s1: 64, s2: 32 });
    expect(ended.ranking).toEqual(["s1", "s2"]);
  });

  it("uses the exact hex hit area near its edges and leaves missing cells without a target", () => {
    const project = createHexProject(7);
    const missing = { row: 2, column: 2 };
    board(project).grid!.missing = [missing];
    const state = game(project);
    const scene = sceneFor(state);
    const centre = cellCentre(scene, 3, 3);
    expect(hitTest(scene, centre.point)?.id).toBe(centre.item.id);
    const corner = { x: centre.item.box.x + 1, y: centre.item.box.y + 1 };
    expect(hitTest(scene, corner)?.kind).not.toBe("cell");
    const left = cellCentre(scene, missing.row, missing.column - 1);
    const missingPoint = {
      x: left.point.x + left.item.box.width,
      y: left.point.y,
    };
    expect(hitTest(scene, missingPoint)).toBeNull();
    const absent = scene.items.some(
      (item) =>
        item.kind === "cell" &&
        item.cell.row === missing.row &&
        item.cell.column === missing.column,
    );
    expect(absent).toBe(false);
    expect(targetAt(scene, missingPoint, [{ zoneId: "board", cell: missing }])).toBeNull();
  });

  it("hits a target that is the whole board only where the board has cells", () => {
    const scene = sceneFor(game(createHexProject(7)));
    const target = { zoneId: "board", cell: null };
    const centre = cellCentre(scene, 3, 3);
    expect(targetAt(scene, centre.point, [target])?.item.kind).toBe("zone");
    const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === "board");
    if (zone?.kind !== "zone") throw new Error("Missing board zone");
    expect(targetAt(scene, { x: zone.box.x + 2, y: zone.box.y + 2 }, [target])).toBeNull();
  });

  it("ignores Shift for the arrow keys on a square grid", () => {
    const definition = board(game(createHexProject(7)));
    delete definition.grid!.cells;
    const at = { row: 3, column: 3 };
    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
      const next = directionalCell(definition, at, key, true);
      expect(next).not.toBeNull();
      expect(next).toEqual(directionalCell(definition, at, key, false));
      expect(Math.abs(next!.row - at.row) + Math.abs(next!.column - at.column)).toBe(1);
    }
  });

  it("outlines a highlighted empty cell in its own shape", () => {
    const project = createHexProject(7);
    const highlighted: DerivedValueDefinition = {
      id: "marked-cell",
      name: "Marked cell",
      sourceId: project.rulebook.sources[0]?.id ?? "source",
      formula: { kind: "literal", value: [{ row: 3, column: 3 }] },
      highlight: { zoneId: "board-def" },
    };
    project.derivedValues.push(highlighted);
    const scene = sceneFor(game(project));
    const mark = scene.items.find((item) => item.kind === "mark");
    if (mark?.kind !== "mark") throw new Error("Missing mark");
    expect(mark.polygons?.[0]).toEqual(cellCentre(scene, 3, 3).item.polygon);
  });

  it("treats a token without an appearance as round", () => {
    const state = game(createHexProject(7, "chain"));
    const piece = state.components.find((component) => component.id === "red-chain-1")!;
    const definition = state.project.componentDefinitions.find(
      (candidate) => candidate.id === piece.definitionId,
    )!;
    delete definition.appearance;
    expect(roundTokenShape(state, piece.id)).toBe("disc");
  });

  it("uses engine neighbours for arrows and Shift diagonals", () => {
    const state = game(createHexProject(7));
    const definition = board(state);
    const at = { row: 3, column: 3 };
    expect(directionalCell(definition, at, "ArrowRight", false)).toEqual({ row: 3, column: 4 });
    expect(directionalCell(definition, at, "ArrowLeft", false)).toEqual({ row: 3, column: 2 });
    expect(directionalCell(definition, at, "ArrowUp", false)).toEqual({ row: 2, column: 3 });
    expect(directionalCell(definition, at, "ArrowUp", true)).toEqual({ row: 2, column: 2 });
    expect(directionalCell(definition, at, "ArrowDown", false)).toEqual({ row: 4, column: 3 });
    expect(directionalCell(definition, at, "ArrowDown", true)).toEqual({ row: 4, column: 4 });
  });

  it("shows only the top piece and its count in a hex cell", () => {
    const state = game(createHexProject(7, "progress"));
    const extra = {
      ...state.components.find((component) => component.id === "red-board-1")!,
      id: "red-extra",
    };
    state.components.push(extra);
    state.zones.find((zone) => zone.id === "board")!.componentIds.push(extra.id);
    const layout = layoutTable(state, { viewer: null, view: null, play: false });
    const laidOut = layout.zones.find((zone) => zone.zoneId === "board")!;
    const cell = laidOut.cells.find(
      (candidate) => candidate.cell.row === 0 && candidate.cell.column === 0,
    )!;
    const pieces = laidOut.pieces.filter(
      (piece) => piece.cell?.row === 0 && piece.cell.column === 0,
    );
    expect(cell.count).toBe(2);
    expect(pieces).toHaveLength(2);
    expect(pieces.at(-1)?.componentId).toBe("red-extra");
    expect(pieces.at(-1)!.box.width).toBeCloseTo(cell.box.width * 0.8);
  });

  it("outlines pieces in a straight highlighted chain", () => {
    const state = game(createHexProject(7, "chain"));
    const scene = sceneFor(state);
    const marks = scene.items.filter((item) => item.kind === "mark");
    const pieces = scene.items.filter((item) => item.kind === "piece");
    expect(marks).toHaveLength(1);
    expect(marks[0]?.kind === "mark" && marks[0].line).not.toBeNull();
    if (marks[0]?.kind !== "mark") throw new Error("Missing chain mark");
    expect(marks[0].boxes).toHaveLength(7);
    for (const box of marks[0].boxes) {
      expect(pieces.some((piece) => piece.kind === "piece" && piece.box === box)).toBe(true);
    }
  });

  it("supports optional square sides and cell names", () => {
    const project = createDefaultProject();
    const grid = project.zoneDefinitions.find((zone) => zone.id === "grid")!;
    grid.grid = { rows: 2, columns: 2 };
    grid.sides = { top: "red", bottom: "red", left: "blue", right: "blue" };
    grid.cellNames = { rows: "numbers", columns: "letters", fromBottom: true };
    const state = game(project);
    const scene = sceneFor(state);
    const cells = scene.items.filter((item) => item.kind === "cell" && item.zoneId === "grid");
    expect(cells.some((item) => item.kind === "cell" && item.bands !== undefined)).toBe(true);
    expect(scene.items.some((item) => item.kind === "label" && item.cellName === true)).toBe(true);
    const fake = fakeContext();
    drawScene(
      fake.context,
      scene,
      state,
      { selected: null, hovered: null, focused: null, legalPieces: new Set(), legalTargets: [] },
      tablePalette("light"),
    );
    expect(fake.writes.some((write) => write.name === "fillStyle" && write.value === "red")).toBe(
      true,
    );
  });

  it("draws circular outlines for round tokens and keeps square outlines unchanged", () => {
    const state = game(createHexProject(7, "chain"));
    const scene = sceneFor(state);
    const piece = scene.items.find(
      (item) => item.kind === "piece" && item.piece.componentId === "red-chain-1",
    );
    if (piece?.kind !== "piece") throw new Error("Missing chain counter");
    const size = Math.min(piece.box.width, piece.box.height);
    const selected = fakeContext();
    drawScene(
      selected.context,
      scene,
      state,
      {
        selected: "red-chain-1",
        hovered: null,
        focused: null,
        legalPieces: new Set(),
        legalTargets: [],
      },
      tablePalette("light"),
    );
    expect(
      selected.calls.some(
        (call) => call.name === "arc" && Math.abs(Number(call.args[2]) - (size / 2 + 1.5)) < 0.001,
      ),
    ).toBe(true);
    const marked = fakeContext();
    drawScene(
      marked.context,
      scene,
      state,
      { selected: null, hovered: null, focused: null, legalPieces: new Set(), legalTargets: [] },
      tablePalette("light"),
    );
    expect(
      marked.calls.some(
        (call) => call.name === "arc" && Math.abs(Number(call.args[2]) - (size / 2 + 2)) < 0.001,
      ),
    ).toBe(true);
  });

  it("keeps square grid cells on the original rectangular drawing path", () => {
    const project = createDefaultProject();
    const grid = project.zoneDefinitions.find((zone) => zone.id === "grid")!;
    grid.grid = { rows: 2, columns: 2 };
    const state = game(project);
    const scene = sceneFor(state);
    const cells = scene.items.filter((item) => item.kind === "cell" && item.zoneId === "grid");
    expect(cells).toHaveLength(4);
    expect(
      cells.every(
        (item) => item.kind === "cell" && item.polygon === undefined && item.bands === undefined,
      ),
    ).toBe(true);
    const fake = fakeContext();
    drawScene(
      fake.context,
      scene,
      state,
      { selected: null, hovered: null, focused: null, legalPieces: new Set(), legalTargets: [] },
      tablePalette("light"),
    );
    expect(fake.calls.some((call) => call.name === "rect")).toBe(true);
  });
});
