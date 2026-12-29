import type { ComponentInstance, Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { componentJsonError, LayoutEditor, parseAttributeOverrides } from "../src/LayoutEditor.js";
import { addComponentToLayout, moveComponentInLayout } from "../src/layoutDraft.js";
import { nextComponentInstanceId, updateLayout } from "../src/layoutEdits.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

const clone = <T,>(value: T): T => structuredClone(value);
function render(project: Project, layoutId = "layout-default"): string {
  return renderToStaticMarkup(<LayoutEditor project={project} layoutId={layoutId} seats={createDefaultSeats()}
    onLayoutChange={() => undefined} onChange={() => undefined} />);
}

describe("parseAttributeOverrides", () => {
  it("accepts arrays and rejects malformed JSON and non-arrays", () => {
    const attributes = [{ id: "rank", definitionId: "rank", name: "Rank", type: "number", value: 7 }];
    expect(parseAttributeOverrides(JSON.stringify(attributes))).toEqual(attributes);
    expect(() => parseAttributeOverrides("{bad")).toThrow(/valid JSON/);
    expect(() => parseAttributeOverrides("{}")).toThrow(/array/);
  });
});

describe("LayoutEditor", () => {
  it("server-renders layout, placement, add, and action controls", () => {
    const html = render(createDefaultProject());
    for (const value of ["layout-selector", "layout-default", "Default layout", "components.0.id", "components.0.definitionId",
      "components.0.zoneId", "Position", "Cell row", "Cell column", "Clear cell", "Owner", "State", "Attribute overrides",
      "Child zone IDs", "Add", "Apply", "Reset", "Per-seat owners must be edited before Apply.", "pool", "stack", "hand", "grid", "board-pool"]) {
      expect(html).toContain(value);
    }
    expect(html).toMatch(/<input(?=[^>]*name="components[.]0[.]id")(?=[^>]*readOnly)[^>]*>/);
    expect(html).toMatch(/<input(?=[^>]*name="components[.]0[.]definitionId")(?=[^>]*readOnly)[^>]*>/);
    expect(html).toContain("board-pool");
  });
  it("handles prototype-like component IDs with own-property JSON errors", () => {
    const errors = JSON.parse('{"__proto__":"bad","toString":"worse"}') as Record<string, string>;
    expect(componentJsonError(errors, "__proto__")).toBe("bad");
    expect(componentJsonError(errors, "toString")).toBe("worse");
    expect(componentJsonError({}, "__proto__")).toBeNull();
    expect(componentJsonError({}, "toString")).toBeNull();
    const project = createDefaultProject();
    const layout = project.layouts[0]!;
    for (const [index, id] of ["__proto__", "toString"].entries()) {
      const component = layout.components[index]!;
      const previous = component.id;
      component.id = id;
      for (const zone of layout.zones) zone.componentIds = zone.componentIds.map((member) => member === previous ? id : member);
    }
    const html = render(project);
    expect(html).toContain('data-component-id="__proto__"');
    expect(html).toContain('data-component-id="toString"');
  });
  it("alerts for missing and ambiguous layouts", () => {
    const project = createDefaultProject();
    expect(render(project, "missing")).toMatch(/role="alert".*exactly one/);
    project.layouts.push(clone(project.layouts[0]!));
    expect(render(project)).toMatch(/role="alert".*exactly one/);
  });
});

describe("layout placement model integration", () => {
  it("moves and adds against the current draft without retaining inputs", () => {
    const project = createDefaultProject();
    const projectBefore = clone(project);
    const draft = clone(project.layouts[0]!);
    const draftBefore = clone(draft);
    const moved = moveComponentInLayout(draft, "token", "pool");
    const draftProject = { ...project, layouts: project.layouts.map((layout) => layout.id === draft.id ? moved : layout) };
    const instance: ComponentInstance = { id: nextComponentInstanceId(draftProject, "token"), definitionId: "token", zoneId: "pool",
      position: 0, cell: null, state: null, owner: null, attributes: [], childZoneIds: [] };
    const instanceBefore = clone(instance);
    const added = addComponentToLayout(moved, instance);
    const updated = updateLayout(project, draft.id, added, createDefaultSeats());
    expect(updated.layouts[0]!.components.some((item) => item.id === instance.id)).toBe(true);
    expect(updated.layouts[0]!.zones.find((zone) => zone.id === "pool")!.componentIds).toContain(instance.id);
    expect(project).toEqual(projectBefore);
    expect(draft).toEqual(draftBefore);
    expect(instance).toEqual(instanceBefore);
  });
  it("rejects an ambiguous per-seat owner without mutating project or draft", () => {
    const project = createDefaultProject();
    const draft = clone(project.layouts[0]!);
    draft.components.find((item) => item.id === "card")!.owner = null;
    const projectBefore = clone(project);
    const draftBefore = clone(draft);
    expect(() => updateLayout(project, draft.id, draft, createDefaultSeats())).toThrow(/owner|ambiguous/);
    expect(project).toEqual(projectBefore);
    expect(draft).toEqual(draftBefore);
  });
});
