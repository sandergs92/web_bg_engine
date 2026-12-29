import { initializeGame } from "@web-bg/engine";
import type { ComponentType, Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ComponentEditor } from "../src/ComponentEditor.js";
import { updateComponentBasics } from "../src/componentEdits.js";
import type { ComponentBasicsPatch } from "../src/componentEdits.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

function definition(project: Project, id: string) {
  const item = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`Missing ${id}`);
  return item;
}

function initialize(project: Project): void {
  initializeGame(project, "layout-default", createDefaultSeats(), 42);
}

function legacyProject(): Project {
  const project = createDefaultProject();
  for (const item of project.componentDefinitions) delete item.appearance;
  const boardZone = project.zoneDefinitions.find((item) => item.id === "board-pool");
  if (boardZone?.host.kind === "board") boardZone.host = { kind: "table" };
  for (const layout of project.layouts) {
    for (const item of layout.components) item.childZoneIds = [];
  }
  return project;
}

describe("component basics edits", () => {
  it("updates size and quantity immutably and initializes", () => {
    const project = createDefaultProject();
    const before = JSON.parse(JSON.stringify(project)) as Project;
    const updated = updateComponentBasics(project, "card", { width: 64.5, height: 89, quantity: 2 });

    expect(definition(updated, "card")).toMatchObject({ id: "card", size: { width: 64.5, height: 89 }, quantity: 2 });
    expect(updated.layouts).toEqual(project.layouts);
    expect(updated.zoneDefinitions).toEqual(project.zoneDefinitions);
    expect(updated.componentDefinitions.map((item) => item.id)).toEqual(project.componentDefinitions.map((item) => item.id));
    expect(project).toEqual(before);
    expect(updated).not.toBe(project);
    expect(updated.componentDefinitions).not.toBe(project.componentDefinitions);
    expect(() => initialize(updated)).not.toThrow();
    definition(updated, "card").size.width = 1;
    expect(definition(project, "card").size.width).toBe(63.5);
  });

  it("accepts unlimited and every legitimate legacy type change", () => {
    const project = createDefaultProject();
    const limited = updateComponentBasics(project, "card", { quantity: 1 });
    const unlimited = updateComponentBasics(limited, "card", { quantity: null });
    expect(definition(unlimited, "card").quantity).toBeNull();
    expect(() => initialize(unlimited)).not.toThrow();

    const legacy = legacyProject();
    for (const item of legacy.componentDefinitions) {
      for (const type of ["board", "card", "token", "die"] as const) {
        if (type === item.type) continue;
        const updated = updateComponentBasics(legacy, item.id, { type });
        expect(definition(updated, item.id).type).toBe(type);
        expect(() => initialize(updated)).not.toThrow();
      }
    }
  });

  it("rejects invalid dimensions and quantities without mutation", () => {
    const project = createDefaultProject();
    const before = JSON.parse(JSON.stringify(project)) as Project;
    const patches: ComponentBasicsPatch[] = [
      { width: 0 }, { width: -1 }, { width: NaN }, { width: Infinity },
      { height: 0 }, { height: -1 }, { height: NaN }, { height: Infinity },
      { quantity: -1 }, { quantity: 1.5 }, { quantity: Number.MAX_SAFE_INTEGER + 1 },
      { quantity: NaN }, { quantity: Infinity },
    ];
    for (const patch of patches) expect(() => updateComponentBasics(project, "card", patch)).toThrow();
    expect(() => updateComponentBasics(project, "card", { type: "other" as ComponentType })).toThrow(/type/);
    expect(project).toEqual(before);
  });

  it("checks supply against instances in every layout", () => {
    const project = createDefaultProject();
    const copy = JSON.parse(JSON.stringify(project.layouts[0])) as Project["layouts"][number];
    copy.id = "layout-copy";
    const card = copy.components.find((item) => item.definitionId === "card")!;
    copy.components.push({ ...card, id: "card-extra" });
    copy.zones.find((zone) => zone.id === "hand")!.componentIds.push("card-extra");
    project.layouts.push(copy);
    expect(() => updateComponentBasics(project, "card", { quantity: 1 })).toThrow(/below 2/);
    expect(() => updateComponentBasics(project, "card", { quantity: 2 })).not.toThrow();
  });

  it("rejects appearance mismatches and board-host mismatches", () => {
    const project = createDefaultProject();
    const before = JSON.parse(JSON.stringify(project)) as Project;
    expect(() => updateComponentBasics(project, "card", { type: "token" })).toThrow(/appearance/);
    expect(project).toEqual(before);

    const legacy = createDefaultProject();
    const board = definition(legacy, "board");
    board.id = "board-def";
    delete board.appearance;
    legacy.layouts[0]!.components.find((item) => item.id === "board")!.definitionId = "board-def";
    const legacyBefore = JSON.parse(JSON.stringify(legacy)) as Project;
    expect(() => updateComponentBasics(legacy, "board-def", { type: "card" })).toThrow(/board zone/);
    expect(() => updateComponentBasics(legacy, "board-def", { type: "board" })).not.toThrow();
    expect(legacy).toEqual(legacyBefore);
  });

  it("requires exactly one target definition", () => {
    const project = createDefaultProject();
    expect(() => updateComponentBasics(project, "missing", {})).toThrow(/exactly one/);
    project.componentDefinitions.push({ ...definition(project, "board") });
    expect(() => updateComponentBasics(project, "board", {})).toThrow(/exactly one/);
  });
});

describe("ComponentEditor", () => {
  it("server-renders current values, labels, and target alerts", () => {
    const project = createDefaultProject();
    const html = renderToStaticMarkup(<ComponentEditor project={project} componentId="card" onChange={() => undefined} />);
    for (const label of ["Type", "Width (mm)", "Height (mm)", "Quantity"]) expect(html).toContain(label);
    for (const value of ["63.5", "88", "unlimited", "card"]) expect(html).toContain(`value="${value}"`);
    expect(html).toContain("<select");
    const missing = renderToStaticMarkup(<ComponentEditor project={project} componentId="missing" onChange={() => undefined} />);
    expect(missing).toContain('role="alert"');
    project.componentDefinitions.push({ ...definition(project, "board") });
    const ambiguous = renderToStaticMarkup(<ComponentEditor project={project} componentId="board" onChange={() => undefined} />);
    expect(ambiguous).toContain('role="alert"');
  });
});
