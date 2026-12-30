import { describe, expect, it } from "vitest";
import { viewFor } from "@web-bg/engine";
import type { Project } from "@web-bg/engine";

import {
  addZone,
  bringZoneBack,
  duplicateLayout,
  layoutHasZone,
  removeZoneFromLayout,
  zoneMenuLabel,
} from "../src/design/edits/index.js";
import { initializeEditorGame } from "../src/game.js";
import { applyEdit } from "../src/design/edit.js";
import { createWorkspaceStateFromProject, importProject } from "../src/workspaceState.js";
import { restoreWorkspace } from "../src/autosave.js";
import type { SavedWorkspace } from "../src/autosave.js";
import { selectionUsedBy } from "../src/design/tree/actions.js";
import { buildScene } from "../src/table/scene.js";
import { layoutTable } from "../src/table/layout.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { createHexProject } from "./fixtures/hexProject.js";

function secondLayout(project: Project): Project {
  const second = structuredClone(project.layouts[0]!);
  second.id = "layout-second";
  second.name = "Second layout";
  return { ...project, layouts: [...project.layouts, second] };
}

function actionWithZone(zoneId: string): Project["coreActions"][number] {
  return {
    id: "use-zone",
    name: "Use zone",
    condition: { kind: "components", zoneId: { kind: "literal", value: zoneId } },
    cost: { kind: "literal", value: null },
    moves: [],
    budgetExempt: true,
    sourceId: "source-rulebook",
  };
}

function actionWithComponent(componentId: string): Project["coreActions"][number] {
  return {
    id: "use-piece",
    name: "Use piece",
    condition: {
      kind: "componentZone",
      componentId: { kind: "literal", value: componentId },
    },
    cost: { kind: "literal", value: null },
    moves: [],
    budgetExempt: true,
    sourceId: "source-rulebook",
  };
}

function parameterProject(kind: "icon" | "clause"): Project {
  const project = secondLayout(createDefaultProject());
  const template: Project["effectTemplates"][number] = {
    id: "effect-parameter",
    name: "Parameter effect",
    textPattern: "",
    parameters: { target: { kind: "literal", value: "stack" } },
    workspace: {},
    compiled: {
      kind: "moveComponent",
      componentId: { kind: "literal", value: "board" },
      toZoneId: { kind: "parameter", name: "target" },
      position: null,
      cell: null,
    },
    sourceId: "source-rulebook",
    trigger: { eventType: "component.moved", timing: "after", optional: false, order: 1 },
  };
  project.effectTemplates = [template];
  const piece = project.componentDefinitions.find((candidate) => candidate.id === "token")!;
  piece.name = "Token";
  if (kind === "icon") {
    piece.icons = [
      {
        id: "parameter-icon",
        name: "Parameter icon",
        effectTemplateId: template.id,
        actionId: null,
        parameters: { target: { kind: "literal", value: "grid" } },
      },
    ];
  } else {
    piece.clauses = [
      {
        id: "parameter-clause",
        sourceText: "Parameter clause",
        effectTemplateId: template.id,
        parameters: { target: { kind: "literal", value: "grid" } },
        status: "mapped",
      },
    ];
  }
  return project;
}

function withBadSecondSetup(project: Project): Project {
  const grid = project.zoneDefinitions.find((zone) => zone.id === "grid")!;
  grid.grid = { rows: 1, columns: 1 };
  layout(project, "layout-second").setupScript = [
    { id: "setup-move", effectTemplateId: "move-die", parameters: {} },
  ];
  project.effectTemplates = [
    {
      id: "move-die",
      name: "Move die",
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: {
        kind: "moveComponent",
        componentId: { kind: "literal", value: "die" },
        toZoneId: { kind: "literal", value: "grid" },
        position: null,
        cell: { row: 1, column: 1 },
      },
      sourceId: "source-rulebook",
    },
  ];
  return project;
}

function layout(project: Project, id = "layout-default") {
  const found = project.layouts.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`Missing layout ${id}.`);
  return found;
}

describe("zones in other table layouts", () => {
  it("removes a zone and its pieces only from the open layout", () => {
    const project = secondLayout(createDefaultProject());
    expect(zoneMenuLabel(project, "layout-default", "pool")).toBe(
      "Not in this layout, with 2 pieces and 2 zones",
    );
    const next = removeZoneFromLayout(project, "layout-default", "pool");
    expect(layoutHasZone(layout(next), "pool")).toBe(false);
    expect(layoutHasZone(layout(next), "board-pool")).toBe(false);
    expect(layoutHasZone(layout(next, "layout-second"), "pool")).toBe(true);
    expect(layout(next).components.map((piece) => piece.id)).not.toContain("board");
    expect(layout(next).components.map((piece) => piece.id)).not.toContain("token");
    expect(layout(next, "layout-second").components.map((piece) => piece.id)).toContain("board");
  });

  it("does not offer removal in one layout or the last layout containing a zone", () => {
    expect(zoneMenuLabel(createDefaultProject(), "layout-default", "stack")).toBeNull();
    const project = secondLayout(createDefaultProject());
    expect(zoneMenuLabel(project, "layout-default", "stack")).toBe("Not in this layout");
    const withoutSecond = removeZoneFromLayout(project, "layout-second", "stack");
    expect(zoneMenuLabel(withoutSecond, "layout-default", "stack")).toBeNull();
  });

  it("brings back an empty zone in definition order", () => {
    const project = removeZoneFromLayout(
      secondLayout(createDefaultProject()),
      "layout-default",
      "stack",
    );
    const next = bringZoneBack(project, "layout-default", "stack");
    expect(layout(next).zones.map((zone) => zone.definitionId)).toEqual([
      "pool",
      "stack",
      "hand",
      "grid",
      "board-pool",
    ]);
    expect(layout(next).zones.find((zone) => zone.id === "stack")?.componentIds).toEqual([]);
    expect(layout(next, "layout-second").zones.map((zone) => zone.id)).toContain("stack");
  });

  it("names a host piece that is not on the open table", () => {
    const project = secondLayout(createDefaultProject());
    project.componentDefinitions.find((piece) => piece.id === "board")!.name = "Game board";
    const removed = removeZoneFromLayout(project, "layout-default", "pool");
    expect(() => bringZoneBack(removed, "layout-default", "board-pool")).toThrow(
      "The piece 'Game board' is not in this layout.",
    );
  });

  it("asks before deleting a zone only when several layouts contain it", () => {
    const project = addZone(createDefaultProject(), "pool", "Empty", {
      kind: "rectangle",
      x: 0,
      y: 0,
      width: 20,
      height: 20,
    });
    const id = project.zoneDefinitions.at(-1)!.id;
    expect(selectionUsedBy(project, { kind: "zone", id })).toEqual([]);
    const withSecond = secondLayout(project);
    expect(selectionUsedBy(withSecond, { kind: "zone", id })).toEqual([
      "Default layout",
      "Second layout",
    ]);
  });

  it("copies exactly the zones a layout has when duplicating it", () => {
    const project = removeZoneFromLayout(
      secondLayout(createDefaultProject()),
      "layout-default",
      "stack",
    );
    const next = duplicateLayout(project, "layout-default");
    const duplicate = next.layouts.at(-1)!;
    expect(layoutHasZone(duplicate, "stack")).toBe(false);
    expect(layoutHasZone(duplicate, "pool")).toBe(true);
    expect(duplicate.components).toHaveLength(layout(project).components.length);
  });

  it("refuses a rule that names the zone in plain words", () => {
    const project = secondLayout(createHexProject(7));
    expect(() => removeZoneFromLayout(project, "hex-layout-7", "board-def")).toThrow(
      "The action 'Place a counter' uses this zone.",
    );
  });

  it("refuses only the open layout's setup reference", () => {
    const project = secondLayout(createDefaultProject());
    layout(project).setupScript = [
      {
        id: "setup-grid",
        effectTemplateId: "missing-template",
        parameters: { zoneId: { kind: "literal", value: "grid" } },
      },
    ];
    expect(() => removeZoneFromLayout(project, "layout-default", "grid")).toThrow(
      "The setup of 'Default layout' uses this zone.",
    );
  });

  it("refuses a named value when a rule reads it", () => {
    const project = secondLayout(createDefaultProject());
    project.derivedValues = [
      {
        id: "score",
        name: "Score",
        formula: { kind: "zoneCount", zoneId: { kind: "literal", value: "grid" } },
        sourceId: "source-rulebook",
        perSeat: true,
      },
    ];
    project.coreActions = [
      {
        id: "use-score",
        name: "Use score",
        condition: { kind: "derived", derivedValueId: "score" },
        cost: { kind: "literal", value: null },
        moves: [],
        budgetExempt: true,
        sourceId: "source-rulebook",
      },
    ];
    expect(() => removeZoneFromLayout(project, "layout-default", "grid")).toThrow(
      "The named value 'Score' uses this zone.",
    );
  });

  it("ignores setup references belonging only to another layout", () => {
    const project = secondLayout(createDefaultProject());
    layout(project, "layout-second").setupScript = [
      {
        id: "setup-grid",
        effectTemplateId: "missing-template",
        parameters: { zoneId: { kind: "literal", value: "grid" } },
      },
    ];
    expect(() => removeZoneFromLayout(project, "layout-default", "grid")).not.toThrow();
  });

  it("refuses a rule that uses a hosted zone going with the removal", () => {
    const project = secondLayout(createDefaultProject());
    project.coreActions = [actionWithZone("board-pool")];
    expect(() => removeZoneFromLayout(project, "layout-default", "pool")).toThrow(
      "The action 'Use zone' uses this zone.",
    );
  });

  it("refuses a rule that names a starting piece being removed", () => {
    const project = secondLayout(createDefaultProject());
    project.coreActions = [actionWithComponent("die")];
    expect(() => removeZoneFromLayout(project, "layout-default", "grid")).toThrow(
      "The action 'Use piece' uses this piece.",
    );
  });

  it.each(["icon", "clause"] as const)("checks %s parameters for zone references", (kind) => {
    const project = parameterProject(kind);
    expect(() => removeZoneFromLayout(project, "layout-default", "grid")).toThrow(
      "The piece 'Token' uses this zone.",
    );
  });

  it("does not mistake a literal marker for a zone reference", () => {
    const project = secondLayout(
      addZone(createDefaultProject(), "pool", "literal", {
        kind: "rectangle",
        x: 0,
        y: 0,
        width: 20,
        height: 20,
      }),
    );
    project.coreActions = [
      {
        id: "literal-action",
        name: "Literal action",
        condition: { kind: "literal", value: true },
        cost: { kind: "literal", value: null },
        moves: [],
        budgetExempt: true,
        sourceId: "source-rulebook",
      },
    ];
    expect(() => removeZoneFromLayout(project, "layout-default", "literal")).not.toThrow();
  });

  it("validates every layout setup and keeps import errors plain", async () => {
    const valid = secondLayout(createDefaultProject());
    const state = createWorkspaceStateFromProject(valid);
    const bad = withBadSecondSetup(valid);
    const edited = applyEdit(state, () => bad);
    expect(edited.error).toContain("Second layout");

    const imported = await importProject(JSON.stringify(bad));
    if (!("error" in imported)) throw new Error("Invalid project was accepted.");
    expect(imported.error).toContain("Second layout");
    expect(imported.error).not.toMatch(/"grid"|concrete zone|component move|Target zone/);
    expect(imported.technicalError).toBeDefined();

    const saved: SavedWorkspace = {
      version: 1,
      project: bad,
      baseline: { project: valid, layoutId: "layout-default" },
      sampleId: null,
      layoutId: "layout-default",
      players: 2,
      mode: "design",
      seed: 42,
      moves: [],
      edited: false,
    };
    const restored = await restoreWorkspace(saved);
    expect(restored.loadError).toContain("Second layout");
    expect(restored.session).toBeNull();
  });

  it("lets Play omit presentation references to a zone left out", () => {
    const project = secondLayout(createDefaultProject());
    const grid = project.zoneDefinitions.find((zone) => zone.id === "grid")!;
    grid.grid = { rows: 1, columns: 1 };
    project.derivedValues = [
      {
        id: "score",
        name: "Score",
        formula: { kind: "zoneCount", zoneId: { kind: "literal", value: "grid" } },
        sourceId: "source-rulebook",
        perSeat: true,
      },
      {
        id: "mark",
        name: "Mark",
        formula: { kind: "literal", value: [{ row: 0, column: 0 }] },
        sourceId: "source-rulebook",
        pins: [{ target: { kind: "zone", zoneId: "grid" }, label: "Mark" }],
        highlight: { zoneId: "grid" },
      },
    ];
    project.sheets = [
      {
        id: "score-sheet",
        name: "Score sheet",
        shape: { kind: "rectangle", x: 0, y: 300, width: 200, height: 80 },
        rows: [{ id: "score-row", kind: "line", label: "Score", valueId: "score" }],
      },
    ];
    const next = removeZoneFromLayout(project, "layout-default", "grid");
    const { state } = initializeEditorGame(next, "layout-default", createDefaultSeats(), 42, {
      setup: false,
    });
    const view = viewFor(state, "s1");
    const table = layoutTable(state, { viewer: "s1", view, play: true });
    const scene = buildScene({
      state,
      layout: table,
      view,
      viewer: "s1",
      values: view.derivedValues ?? {},
      size: { width: 800, height: 600 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      camera: null,
      measure: (text, size) => text.length * size * 0.5,
    });
    expect(table.zones.some((zone) => zone.definition.id === "grid")).toBe(false);
    expect(Object.keys(view.derivedValues ?? {}).some((key) => key.startsWith("score"))).toBe(
      false,
    );
    expect(scene.items.some((item) => item.kind === "pin" || item.kind === "mark")).toBe(false);
    expect(
      scene.items
        .filter((item) => item.kind === "sheetCell")
        .every((item) => item.kind === "sheetCell" && item.value === null),
    ).toBe(true);
  });
});
