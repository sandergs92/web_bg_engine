import type { Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  ComponentAttributesEditor,
  defaultForAttributeType,
  parseAttributeDefault,
} from "../src/ComponentAttributesEditor.js";
import { nextAttributeId, updateComponentAttributes } from "../src/attributeEdits.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

function definition(project: Project, id = "card") {
  const item = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`Missing ${id}`);
  return item;
}

function editorProject(): Project {
  const project = createDefaultProject();
  definition(project).attributes.push({
    id: "suit", name: "Café 東京", type: "string", defaultValue: " hearts ",
  });
  return project;
}

describe("attribute default helpers", () => {
  it("provides an empty default for every attribute type", () => {
    expect(defaultForAttributeType("string")).toBe("");
    expect(defaultForAttributeType("number")).toBe(0);
    expect(defaultForAttributeType("boolean")).toBe(false);
    expect(defaultForAttributeType("json")).toBeNull();
  });

  it("parses raw strings, numbers, booleans, and formatted JSON", () => {
    expect(parseAttributeDefault("string", " Café 東京 ")).toBe(" Café 東京 ");
    expect(parseAttributeDefault("number", "42")).toBe(42);
    expect(parseAttributeDefault("number", "")).toBe(0);
    expect(parseAttributeDefault("boolean", "true")).toBe(true);
    expect(parseAttributeDefault("boolean", "false")).toBe(false);
    expect(parseAttributeDefault("json", '{\n  "rank": 7,\n  "active": true\n}')).toEqual({ rank: 7, active: true });
    expect(parseAttributeDefault("json", "null")).toBeNull();
  });

  it("rejects fractional, unsafe, and nonnumeric numbers", () => {
    expect(() => parseAttributeDefault("number", "   ")).toThrow(/whitespace/);
    for (const text of ["1.5", "9007199254740992", "not-a-number", "Infinity"]) {
      expect(() => parseAttributeDefault("number", text)).toThrow(/safe integer/);
    }
  });

  it("rejects other boolean text and invalid JSON", () => {
    for (const text of ["yes", "True", " true", ""]) {
      expect(() => parseAttributeDefault("boolean", text)).toThrow(/true.*false/);
    }
    expect(() => parseAttributeDefault("json", "{bad")).toThrow(/Invalid JSON/);
    expect(() => parseAttributeDefault("json", "1e400")).toThrow(/finite/);
  });
});

describe("component attribute list integration", () => {
  it("uses the next deterministic ID when adding through the model", () => {
    const project = createDefaultProject();
    const token = definition(project, "token");
    token.attributes = [
      { id: "token-attribute-1", name: "One", type: "string", defaultValue: "1" },
      { id: "token-attribute-3", name: "Three", type: "string", defaultValue: "3" },
    ];
    const id = nextAttributeId("token", token.attributes);
    const updated = updateComponentAttributes(project, "token", [
      ...token.attributes,
      { id, name: "New attribute", type: "string", defaultValue: "" },
    ]);

    expect(id).toBe("token-attribute-2");
    expect(definition(updated, "token").attributes[2]).toEqual({
      id: "token-attribute-2", name: "New attribute", type: "string", defaultValue: "",
    });
    expect(updated).not.toBe(project);
    expect(token.attributes).toHaveLength(2);
  });
});

describe("ComponentAttributesEditor", () => {
  it("server-renders stable IDs, current values, controls, and the type-reset note", () => {
    const html = renderToStaticMarkup(
      <ComponentAttributesEditor project={editorProject()} componentId="card" onChange={() => undefined} />,
    );
    expect(html).toContain("readOnly");
    for (const value of ["rank", "active", "note", "suit", "Café 東京", " hearts ", "1"]) {
      expect(html).toContain(`value="${value}"`);
    }
    expect(html).toContain('name="attributes.0.type"');
    expect(html).toContain('type="number"');
    expect(html).toContain("<textarea");
    expect(html).toContain("null");
    expect(html).toContain("Add attribute");
    expect(html.match(/>Remove</g)).toHaveLength(4);
    expect(html).toContain("Changing type applies a new empty default.");
  });

  it("shows alerts for missing and ambiguous targets", () => {
    const project = editorProject();
    const missing = renderToStaticMarkup(
      <ComponentAttributesEditor project={project} componentId="missing" onChange={() => undefined} />,
    );
    expect(missing).toContain('role="alert"');
    expect(missing).toContain("exactly one definition");

    project.componentDefinitions.push({ ...definition(project, "board") });
    const ambiguous = renderToStaticMarkup(
      <ComponentAttributesEditor project={project} componentId="board" onChange={() => undefined} />,
    );
    expect(ambiguous).toContain('role="alert"');
    expect(ambiguous).toContain("exactly one definition");
  });
});
