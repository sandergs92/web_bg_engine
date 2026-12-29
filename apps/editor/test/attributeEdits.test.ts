import { initializeGame } from "@web-bg/engine";
import type { AttributeDefinition, Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { nextAttributeId, updateComponentAttributes } from "../src/attributeEdits.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

function definition(project: Project, id = "card") {
  const item = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`Missing ${id}`);
  return item;
}
function card(project: Project) {
  const appearance = definition(project).appearance;
  if (appearance?.kind !== "card") throw new Error("Card appearance is missing");
  return appearance;
}
function clone(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}
function initialize(project: Project): void {
  initializeGame(project, "layout-default", createDefaultSeats(), 42);
}
function tokenWithOverride(): Project {
  const project = createDefaultProject();
  definition(project, "token").attributes = [
    { id: "strength", name: "Strength", type: "number", defaultValue: 1 },
  ];
  const instance = project.layouts[0]!.components.find((item) => item.definitionId === "token")!;
  instance.attributes = [
    { id: "strength", definitionId: "strength", name: "Strength", type: "number", value: 2 },
  ];
  return project;
}

describe("component attribute edits", () => {
  it("chooses the smallest noncolliding deterministic ID", () => {
    expect(nextAttributeId("card", [])).toBe("card-attribute-1");
    expect(nextAttributeId("card", [
      { id: "card-attribute-1", name: "One", type: "string", defaultValue: "1" },
      { id: "card-attribute-3", name: "Three", type: "string", defaultValue: "3" },
    ])).toBe("card-attribute-2");
    expect(nextAttributeId("card", [
      { id: "card-attribute-2", name: "Two", type: "string", defaultValue: "2" },
    ])).toBe("card-attribute-1");
  });

  it("edits names and adds defaults without retaining mutable input", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const attributes = definition(project).attributes.map((item) => ({ ...item }));
    attributes[0]!.name = "Café 東京";
    attributes.push({ id: "card-attribute-1", name: "New", type: "string", defaultValue: "default" });
    const updated = updateComponentAttributes(project, "card", attributes);
    attributes[0]!.name = "input mutation";
    attributes[3]!.defaultValue = "changed";
    expect(project).toEqual(before);
    expect(updated).not.toBe(project);
    expect(updated.layouts).not.toBe(project.layouts);
    expect(updated.layouts).toEqual(project.layouts);
    expect(definition(updated).attributes[0]!.name).toBe("Café 東京");
    expect(definition(updated).attributes[3]!.defaultValue).toBe("default");
    const { state } = initializeGame(updated, "layout-default", createDefaultSeats(), 42);
    expect(state.components.find((item) => item.id === "card")?.attributes).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "card-attribute-1", value: "default" })]),
    );
  });

  it("allows adding and removing genuinely unreferenced attributes", () => {
    const project = createDefaultProject();
    const added = updateComponentAttributes(project, "token", [
      ...definition(project, "token").attributes,
      { id: "token-attribute-1", name: "Temporary", type: "boolean", defaultValue: false },
    ]);
    initialize(added);
    const removed = updateComponentAttributes(added, "token", definition(added, "token").attributes.slice(0, -1));
    expect(definition(removed, "token").attributes).toEqual([]);
    initialize(removed);
  });

  it("rejects invalid definitions and defaults without mutation", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const valid = { id: "valid", name: "Valid", type: "string", defaultValue: "ok" } as AttributeDefinition;
    const invalid: unknown[] = [
      [valid, valid], [{ ...valid, id: "" }], [{ ...valid, id: " " }],
      [{ ...valid, name: "" }], [{ ...valid, name: " " }], [{ ...valid, type: "date" }],
      [{ ...valid, defaultValue: 1 }], [{ ...valid, type: "number", defaultValue: 1.5 }],
      [{ ...valid, type: "number", defaultValue: Number.MAX_SAFE_INTEGER + 1 }],
      [{ ...valid, type: "boolean", defaultValue: "true" }],
      [{ ...valid, type: "json", defaultValue: undefined }],
      [{ ...valid, type: "json", defaultValue: { bad: undefined } }],
    ];
    for (const attributes of invalid) {
      expect(() => updateComponentAttributes(project, "card", attributes as AttributeDefinition[])).toThrow();
    }
    expect(() => updateComponentAttributes(project, "card", null as unknown as AttributeDefinition[])).toThrow(/array/);
    expect(() => updateComponentAttributes(project, "missing", [])).toThrow(/exactly one/);
    const ambiguous = clone(project);
    ambiguous.componentDefinitions.push({ ...definition(ambiguous, "board") });
    expect(() => updateComponentAttributes(ambiguous, "board", [])).toThrow(/exactly one/);
    expect(project).toEqual(before);
  });

  it("rejects instance override removal, rename, retype, and invalid values", () => {
    const project = tokenWithOverride();
    const before = clone(project);
    const current = definition(project, "token").attributes;
    expect(() => updateComponentAttributes(project, "token", [])).toThrow(/strength/);
    expect(() => updateComponentAttributes(project, "token", [{ ...current[0]!, id: "renamed" }])).toThrow(/strength/);
    expect(() => updateComponentAttributes(project, "token", [
      { ...current[0]!, type: "string", defaultValue: "1" },
    ])).toThrow(/wrong type/);
    const invalidValue = clone(project);
    invalidValue.layouts[0]!.components.find((item) => item.definitionId === "token")!.attributes[0]!.value = 1.5;
    expect(() => updateComponentAttributes(invalidValue, "token", current)).toThrow(/safe integer/);
    expect(project).toEqual(before);
  });

  it("protects card region and face references but allows missing face keys", () => {
    const project = createDefaultProject();
    const withoutRank = definition(project).attributes.filter((item) => item.id !== "rank");
    delete card(project).front.fields.rank;
    const before = clone(project);
    expect(() => updateComponentAttributes(project, "card", withoutRank)).toThrow(/rank/);
    expect(project).toEqual(before);
    const missingKey = clone(project);
    delete card(missingKey).front.fields.rank;
    const updated = updateComponentAttributes(missingKey, "card", definition(missingKey).attributes);
    initialize(updated);
    const validControl = createDefaultProject();
    initialize(updateComponentAttributes(validControl, "card", definition(validControl).attributes));
    const nullBinding = createDefaultProject();
    card(nullBinding).front.fields = {};
    nullBinding.cardLayouts![0]!.regions.find((region) => region.id === "region-rank")!.fieldAttributeId = null;
    const nullBefore = clone(nullBinding);
    expect(() => updateComponentAttributes(nullBinding, "card", definition(nullBinding).attributes)).toThrow(/missing attribute/);
    expect(nullBinding).toEqual(nullBefore);
    const retype = createDefaultProject();
    const rank = definition(retype).attributes.find((item) => item.id === "rank")!;
    const retyped = { ...rank, type: "string" as const, defaultValue: "1" };
    expect(() => updateComponentAttributes(retype, "card", [
      retyped, ...definition(retype).attributes.filter((item) => item.id !== "rank"),
    ])).toThrow(/rank/);
  });

  it("initializes a fully consistent retype of definition, override, and face value", () => {
    const project = createDefaultProject();
    const instance = project.layouts[0]!.components.find((item) => item.definitionId === "card")!;
    instance.attributes = [
      { id: "rank", definitionId: "rank", name: "Rank", type: "string", value: "7" },
    ];
    card(project).front.fields.rank = "7";
    const attributes = definition(project).attributes.map((item) => item.id === "rank"
      ? { ...item, type: "string" as const, defaultValue: "1" } : item);
    const updated = updateComponentAttributes(project, "card", attributes);
    initialize(updated);
    const { state } = initializeGame(updated, "layout-default", createDefaultSeats(), 42);
    expect(state.components.find((item) => item.id === "card")?.attributes.find((item) => item.id === "rank")).toMatchObject({
      type: "string", value: "7",
    });
  });
});
