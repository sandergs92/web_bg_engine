import { initializeGame, viewFor } from "@web-bg/engine";
import type { GameState, Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { instruction, readChoices } from "../src/play/choices.js";
import {
  changedSheetCells,
  sheetActionDescription,
  sheetActionMap,
  withoutSheetActions,
} from "../src/play/sheetChoices.js";
import { layoutTable } from "../src/table/layout.js";
import { buildScene } from "../src/table/scene.js";
import { drawSheet, drawSheetCell } from "../src/table/draw/sheet.js";
import { sheetCellVisible } from "../src/table/sheets.js";
import { tablePalette } from "../src/theme/palette.js";
import type { Scene, SceneSheetCellItem } from "../src/table/types.js";
import { fakeContext } from "./fakeContext.js";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { createDiceProject } from "./fixtures/diceProject.js";

function game(project: Project = createDiceProject(), count = 2): GameState {
  return initializeGame(project, project.layouts[0]!.id, createDefaultSeats(count), 42).state;
}

function sceneFor(state: GameState, viewer = "s1"): Scene {
  const view = viewFor(state, viewer);
  const layout = layoutTable(state, { viewer, view, play: true });
  return buildScene({
    state,
    layout,
    view,
    viewer,
    values: view.derivedValues ?? {},
    size: { width: 1120, height: 780 },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    camera: null,
    measure: (text, size) => text.length * size * 0.55,
  });
}

function cell(scene: Scene, row: string, seat = "s1"): SceneSheetCellItem {
  const item = scene.items.find(
    (candidate): candidate is SceneSheetCellItem =>
      candidate.kind === "sheetCell" && candidate.rowId === row && candidate.seatId === seat,
  );
  if (item === undefined) throw new Error(`Missing sheet cell ${row}/${seat}`);
  return item;
}

describe("score sheets", () => {
  it("shows previews and filled values and totals from the viewer's view", () => {
    const initial = game();
    const initialScene = sceneFor(initial);
    expect(cell(initialScene, "ones").text).toBe("1");
    expect(cell(initialScene, "ones").preview).toBe(true);
    expect(cell(initialScene, "total").text).toBe("");

    const state = structuredClone(initial);
    const seat = state.seats.find((candidate) => candidate.id === "s1")!;
    seat.attributes.find((attribute) => attribute.definitionId === "ones")!.value = 3;
    const view = viewFor(state, "s1");
    const layout = layoutTable(state, { viewer: "s1", view, play: true });
    const scene = buildScene({
      state,
      layout,
      view,
      viewer: "s1",
      values: view.derivedValues ?? {},
      size: { width: 1120, height: 780 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      camera: null,
      measure: (text, size) => text.length * size * 0.55,
    });
    expect(cell(scene, "ones").text).toBe("3");
    expect(cell(scene, "ones").preview).toBe(false);
    expect(cell(scene, "total").text).toBe("3");

    const redacted = structuredClone(view);
    delete redacted.derivedValues!["ones::s1"];
    redacted.seats
      .find((candidate) => candidate.id === "s1")!
      .attributes.find((attribute) => attribute.definitionId === "ones")!.value = null;
    const hiddenLayout = layoutTable(state, { viewer: "s1", view: redacted, play: true });
    const hiddenScene = buildScene({
      state,
      layout: hiddenLayout,
      view: redacted,
      viewer: "s1",
      values: redacted.derivedValues ?? {},
      size: { width: 1120, height: 780 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      camera: null,
      measure: (text, size) => text.length * size * 0.55,
    });
    expect(cell(hiddenScene, "ones").text).toBe("1");
    expect(cell(hiddenScene, "ones").text).not.toBe("3");
  });

  it("keeps player names and colour keys in the head row", () => {
    const scene = sceneFor(game());
    const sheet = scene.items.find((item) => item.kind === "sheet");
    if (sheet?.kind !== "sheet") throw new Error("Missing sheet");
    const firstRow = sheet.rows[0];
    if (firstRow === undefined) throw new Error("Missing sheet rows");
    const players = scene.items.filter(
      (item) => item.kind === "sheetText" && item.role === "player",
    );
    expect(players).toHaveLength(2);
    for (const player of players) {
      if (player.kind !== "sheetText") throw new Error("Missing player label");
      expect(player.box.y + player.box.height).toBeLessThanOrEqual(firstRow.box.y);
    }
  });

  it("includes sheets in Play fit and honours shownInPlay", () => {
    const project = createDiceProject();
    const state = game(project);
    const view = viewFor(state, "s1");
    const shown = layoutTable(state, { viewer: "s1", view, play: true });
    expect(shown.sheets).toHaveLength(1);
    expect(shown.content.y + shown.content.height).toBeGreaterThanOrEqual(630);
    project.sheets![0]!.shownInPlay = false;
    const hiddenState = game(project);
    const hidden = layoutTable(hiddenState, {
      viewer: "s1",
      view: viewFor(hiddenState, "s1"),
      play: true,
    });
    expect(hidden.sheets).toEqual([]);
    const design = layoutTable(hiddenState, { viewer: null, view: null, play: false });
    expect(design.sheets).toHaveLength(1);
  });

  it("offers exactly one action in the viewer column and removes its bar button", () => {
    const project = createDiceProject();
    const action = project.coreActions.find((candidate) => candidate.id === "score-fours")!;
    action.condition = { kind: "literal", value: true };
    const state = game(project);
    const view = viewFor(state, "s1");
    const layout = layoutTable(state, { viewer: "s1", view, play: true });
    const actions = sheetActionMap(state, view, layout.sheets, "s1");
    const key = "sheetCell:score-sheet:fours:s1";
    expect(actions.has(key)).toBe(true);
    expect(actions.has("sheetCell:score-sheet:fours:s2")).toBe(false);
    const shown = {
      pieces: new Set(state.components.map((component) => component.id)),
      zones: new Set(state.zones.map((zone) => zone.id)),
    };
    const choices = readChoices(state, "s1", shown);
    expect(choices.buttons.some((button) => button.move.id === actions.get(key)!.id)).toBe(false);
    const bar = withoutSheetActions(choices, actions);
    expect(bar.buttons.some((button) => button.move.id === actions.get(key)!.id)).toBe(false);
    const item = cell(sceneFor(state), "fours");
    expect(sheetActionDescription(item)).toBe("Fours: 4, choose");
  });

  it("keeps the instruction useful when a sheet is the only action", () => {
    const project = createDiceProject();
    for (const action of project.coreActions) {
      action.condition = { kind: "literal", value: action.id === "score-fours" };
    }
    const state = game(project);
    const shown = {
      pieces: new Set(state.components.map((component) => component.id)),
      zones: new Set(state.zones.map((zone) => zone.id)),
    };
    const choices = readChoices(state, "s1", shown);
    expect(choices.buttons).toEqual([]);
    expect(instruction(state, "s1", choices)).toBe("Choose an action.");
  });

  it("leaves an action in the bar when the row has multiple offered moves", () => {
    const project = createDiceProject();
    const action = project.coreActions.find((candidate) => candidate.id === "score-fours")!;
    action.condition = { kind: "literal", value: true };
    action.moves.push({ type: "custom.score-fours-alt", label: "Score Fours alt", payload: {} });
    const state = game(project);
    const view = viewFor(state, "s1");
    const layout = layoutTable(state, { viewer: "s1", view, play: true });
    const actions = sheetActionMap(state, view, layout.sheets, "s1");
    expect(actions.has("sheetCell:score-sheet:fours:s1")).toBe(false);
  });

  it("aligns headings, preserves edge padding, and paints the whole hovered row", () => {
    const scene = sceneFor(game());
    const sheet = scene.items.find((item) => item.kind === "sheet");
    if (sheet?.kind !== "sheet") throw new Error("Missing sheet");
    const heading = sheet.rows[0];
    const line = sheet.rows[1];
    if (heading === undefined || line === undefined) throw new Error("Missing rows");
    const headingLabel = scene.items.find(
      (item) => item.kind === "sheetText" && item.rowId === heading.row.id,
    );
    const lineLabel = scene.items.find(
      (item) => item.kind === "sheetText" && item.rowId === line.row.id,
    );
    if (headingLabel?.kind !== "sheetText" || lineLabel?.kind !== "sheetText") {
      throw new Error("Missing row labels");
    }
    expect(headingLabel.semibold).toBe(true);
    expect(headingLabel.box.x).toBe(lineLabel.box.x);
    expect(headingLabel.box.y).toBeGreaterThan(heading.box.y);
    const player = scene.items.find((item) => item.kind === "sheetText" && item.role === "player");
    const column = sheet.columns[0];
    if (player?.kind !== "sheetText" || column === undefined) throw new Error("Missing player");
    expect(player.box.x + player.box.width).toBeLessThanOrEqual(
      column.box.x + column.box.width - 12,
    );
    const cell = scene.items.find(
      (item): item is SceneSheetCellItem => item.kind === "sheetCell" && item.rowId === "ones",
    );
    if (cell === undefined) throw new Error("Missing cell");
    const numbers = fakeContext();
    drawSheetCell(numbers.context, cell, tablePalette("light"), {
      hovered: false,
      focused: false,
      actionable: false,
      changed: false,
    });
    expect(numbers.texts[0]?.x).toBe(cell.box.x + cell.box.width - 12);
    const hovered = fakeContext();
    drawSheet(hovered.context, sheet, tablePalette("light"), "ones");
    expect(
      hovered.calls.some(
        (call) =>
          call.name === "fillRect" &&
          call.args[0] === line.box.x &&
          call.args[1] === line.box.y &&
          call.args[2] === line.box.width &&
          call.args[3] === line.box.height,
      ),
    ).toBe(true);
  });

  it("requires a whole visible cell of at least 16 pixels", () => {
    const size = { width: 100, height: 100 };
    expect(sheetCellVisible({ x: 0, y: 0, width: 50, height: 16 }, size)).toBe(true);
    expect(sheetCellVisible({ x: 0, y: 0, width: 50, height: 15 }, size)).toBe(false);
    expect(sheetCellVisible({ x: -1, y: 0, width: 50, height: 16 }, size)).toBe(false);
    expect(sheetCellVisible({ x: 51, y: 0, width: 50, height: 16 }, size)).toBe(false);
  });

  it("marks only cells whose redacted values changed", () => {
    const initial = game();
    const before = viewFor(initial, "s1");
    const state = structuredClone(initial);
    state.seats
      .find((seat) => seat.id === "s1")!
      .attributes.find((attribute) => attribute.definitionId === "fours")!.value = 8;
    const after = viewFor(state, "s1");
    const sheets = layoutTable(state, { viewer: "s1", view: after, play: true }).sheets;
    const changed = changedSheetCells(state, before, after, sheets);
    expect(changed.has("sheetCell:score-sheet:fours:s1")).toBe(true);
    expect(changed.has("sheetCell:score-sheet:total:s1")).toBe(true);
    expect(changed.has("sheetCell:score-sheet:ones:s1")).toBe(false);
    expect(changed.has("sheetCell:score-sheet:fours:s2")).toBe(false);
  });
});
