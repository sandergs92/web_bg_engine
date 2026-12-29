import { initializeGame } from "@web-bg/engine";
import type { ComponentStateDefinition, Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ComponentStatesEditor } from "../src/ComponentStatesEditor.js";
import { nextStateId, updateComponentStates } from "../src/stateEdits.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

function definition(project: Project, id = "card") {
  const item = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`Missing ${id}`);
  return item;
}

function clone(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

function stateProject(referenced = true): Project {
  const project = createDefaultProject();
  definition(project).states = [
    { id: "card-state-1", name: "Up" },
    { id: "card-state-2", name: "Down" },
  ];
  if (referenced) {
    project.layouts[0]!.components.find((item) => item.definitionId === "card")!.state = "card-state-1";
  }
  return project;
}

function initialize(project: Project): void {
  initializeGame(project, "layout-default", createDefaultSeats(), 42);
}

describe("component state edits", () => {
  it("chooses the smallest available deterministic state ID", () => {
    expect(nextStateId("card", [])).toBe("card-state-1");
    expect(nextStateId("card", [
      { id: "card-state-1", name: "One" },
      { id: "card-state-3", name: "Three" },
    ])).toBe("card-state-2");
    expect(nextStateId("card", [{ id: "card-state-2", name: "Two" }])).toBe("card-state-1");
  });

  it("adds, renames, and removes states as detached engine-valid projects", () => {
    const project = stateProject();
    const before = clone(project);
    const addedStates = definition(project).states.map((state) => ({ ...state }));
    addedStates.push({ id: "card-state-3", name: "New state" });
    const added = updateComponentStates(project, "card", addedStates);

    expect(definition(added).states).toEqual(addedStates);
    expect(added).not.toBe(project);
    expect(added.layouts).not.toBe(project.layouts);
    expect(project).toEqual(before);
    addedStates[0]!.name = "input mutation";
    expect(definition(added).states[0]!.name).toBe("Up");
    added.layouts[0]!.name = "detached";
    expect(project.layouts[0]!.name).toBe("Default layout");
    expect(() => initialize(added)).not.toThrow();

    const renamed = updateComponentStates(added, "card", definition(added).states.map((state, index) =>
      index === 0 ? { ...state, name: "Renamed" } : state
    ));
    expect(definition(renamed).states[0]!.name).toBe("Renamed");
    expect(() => initialize(renamed)).not.toThrow();
    const removed = updateComponentStates(renamed, "card", definition(renamed).states.filter((state) => state.id !== "card-state-3"));
    expect(definition(removed).states.map((state) => state.id)).toEqual(["card-state-1", "card-state-2"]);
    expect(() => initialize(removed)).not.toThrow();
  });

  it("rejects duplicate or empty IDs/names and missing or ambiguous targets", () => {
    const project = stateProject();
    const before = clone(project);
    const invalid: ComponentStateDefinition[][] = [
      [{ id: "same", name: "One" }, { id: "same", name: "Two" }],
      [{ id: "", name: "One" }],
      [{ id: " ", name: "One" }],
      [{ id: "valid", name: "" }],
      [{ id: "valid", name: " " }],
    ];
    for (const states of invalid) expect(() => updateComponentStates(project, "card", states)).toThrow();
    expect(project).toEqual(before);
    expect(() => updateComponentStates(project, "missing", [])).toThrow(/exactly one/);
    const ambiguous = stateProject();
    ambiguous.componentDefinitions.push({ ...definition(ambiguous, "board") });
    expect(() => updateComponentStates(ambiguous, "board", [])).toThrow(/exactly one/);
  });

  it("rejects removal and ID rename referenced by every layout without mutation", () => {
    const project = stateProject();
    const copy = clone(project).layouts[0]!;
    copy.id = "layout-copy";
    const extra = copy.components.find((item) => item.definitionId === "card")!;
    copy.components.push({ ...extra, id: "card-copy" });
    project.layouts.push(copy);
    const before = clone(project);
    const current = definition(project).states;

    expect(() => updateComponentStates(project, "card", current.filter((state) => state.id !== "card-state-1"))).toThrow(/card-state-1/);
    expect(() => updateComponentStates(project, "card", [
      { id: "renamed", name: "Up" }, current[1]!,
    ])).toThrow(/card-state-1/);
    expect(project).toEqual(before);
  });

  it("allows removing genuinely unreferenced states", () => {
    const project = stateProject(false);
    const updated = updateComponentStates(project, "card", definition(project).states.slice(0, 1));
    expect(definition(updated).states).toHaveLength(1);
    expect(() => initialize(updated)).not.toThrow();
  });
});

describe("ComponentStatesEditor", () => {
  it("server-renders read-only IDs, current names, buttons, and target alerts", () => {
    const project = stateProject();
    definition(project).states[0]!.name = "Café 東京";
    const html = renderToStaticMarkup(<ComponentStatesEditor project={project} componentId="card" onChange={() => undefined} />);
    expect(html).toContain("readOnly");
    expect(html).toContain('value="card-state-1"');
    expect(html).toContain('value="Café 東京"');
    expect(html).toContain("Add state");
    expect(html.match(/>Remove</g)).toHaveLength(2);

    const missing = renderToStaticMarkup(<ComponentStatesEditor project={project} componentId="missing" onChange={() => undefined} />);
    expect(missing).toContain('role="alert"');
    project.componentDefinitions.push({ ...definition(project, "board") });
    const ambiguous = renderToStaticMarkup(<ComponentStatesEditor project={project} componentId="board" onChange={() => undefined} />);
    expect(ambiguous).toContain('role="alert"');
  });
});
