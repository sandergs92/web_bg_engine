import { describe, expect, it } from "vitest";

import type { ComponentDefinition, Project } from "@web-bg/engine";

import { updateComponentAttributes } from "../src/attributeEdits.js";
import {
  convertAttributeType,
  setAttributeOptional,
  setAttributeValue,
} from "../src/design/edits/pieces.js";
import { sheetColumns } from "../src/design/sheet/columns.js";
import { valueFromText } from "../src/design/sheet/values.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

function card(project: Project): ComponentDefinition {
  const result = project.componentDefinitions.find((candidate) => candidate.id === "card");
  if (result === undefined) throw new Error("Missing card fixture");
  return result;
}

function optionalNumberProject(): Project {
  let project = setAttributeOptional(createDefaultProject(), "card", "rank", true);
  project = setAttributeValue(project, "card", "rank", null);
  return project;
}

describe("optional attribute editor values", () => {
  it("sets the column flag and accepts null only when it is enabled", () => {
    let project = createDefaultProject();
    expect(() => setAttributeValue(project, "card", "rank", null)).toThrow();
    project = setAttributeOptional(project, "card", "rank", true);
    expect(card(project).attributes.find((candidate) => candidate.id === "rank")?.optional).toBe(
      true,
    );
    project = setAttributeValue(project, "card", "rank", null);
    expect(
      card(project).attributes.find((candidate) => candidate.id === "rank")?.defaultValue,
    ).toBeNull();
    project = setAttributeOptional(project, "card", "rank", false);
    expect(
      card(project).attributes.find((candidate) => candidate.id === "rank")?.optional,
    ).toBeUndefined();
    expect(() => setAttributeValue(project, "card", "rank", null)).toThrow();
  });

  it("reads and writes an empty sheet cell as null", () => {
    const project = optionalNumberProject();
    const columns = sheetColumns(project, "card");
    const rank = columns.find((column) => column.attributeId === "rank")!;
    expect(rank.read(project, "layout-default", card(project))).toBe("");
    const filled = rank.write(project, "layout-default", "card", "4");
    expect(card(filled).attributes.find((candidate) => candidate.id === "rank")?.defaultValue).toBe(
      4,
    );
    const emptied = rank.write(filled, "layout-default", "card", "");
    expect(
      card(emptied).attributes.find((candidate) => candidate.id === "rank")?.defaultValue,
    ).toBeNull();
    expect(rank.read(emptied, "layout-default", card(emptied))).toBe("");
  });

  it("uses empty cells for every optional type and preserves null through retyping", () => {
    expect(valueFromText("", "number", true)).toEqual({ value: null });
    expect(valueFromText("", "string", true)).toEqual({ value: null });
    expect(valueFromText("", "boolean", true)).toEqual({ value: null });
    expect(valueFromText("", "number")).toEqual({ value: 0 });

    let project = optionalNumberProject();
    project = setAttributeOptional(project, "card", "active", true);
    const active = sheetColumns(project, "card").find((column) => column.attributeId === "active")!;
    const emptied = active.write(project, "layout-default", "card", "");
    expect(
      card(emptied).attributes.find((candidate) => candidate.id === "active")?.defaultValue,
    ).toBeNull();
    expect(active.read(emptied, "layout-default", card(emptied))).toBe("");

    const converted = convertAttributeType(optionalNumberProject(), "card", "rank", "string");
    expect(converted.skipped).toBe(0);
    expect(
      card(converted.project).attributes.find((candidate) => candidate.id === "rank")?.defaultValue,
    ).toBeNull();
  });

  it("keeps the look of an empty value when the kind of the column changes", () => {
    const project = optionalNumberProject();
    const face = project.cardLayouts![0]!;
    face.valueStyles = { rank: { null: { text: "None" }, "7": { text: "Seven" } } };
    const changed = convertAttributeType(project, "card", "rank", "string").project;
    expect(changed.cardLayouts![0]!.valueStyles?.rank).toEqual({
      null: { text: "None" },
      "7": { text: "Seven" },
    });
    const back = convertAttributeType(changed, "card", "rank", "number");
    expect(back.project.cardLayouts![0]!.valueStyles?.rank).toHaveProperty("null");
  });

  it("accepts optional definitions and overrides in the editor validator", () => {
    const project = createDefaultProject();
    const attributes = card(project).attributes.map((candidate) =>
      candidate.id === "rank" ? { ...candidate, optional: true, defaultValue: null } : candidate,
    );
    const updated = updateComponentAttributes(project, "card", attributes);
    expect(
      card(updated).attributes.find((candidate) => candidate.id === "rank")?.defaultValue,
    ).toBeNull();
  });
});
