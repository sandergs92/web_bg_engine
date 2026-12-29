import type { CardFaceLayoutDefinition, Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CardLayoutEditor, newCardRegion, numberInputValue } from "../src/CardLayoutEditor.js";
import { updateCardLayout } from "../src/cardEdits.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

function layout(project: Project): CardFaceLayoutDefinition {
  const item = project.cardLayouts?.find((candidate) => candidate.id === "card-layout-standard");
  if (item === undefined) throw new Error("Card layout is missing");
  return item;
}

function render(project: Project, layoutId = "card-layout-standard"): string {
  return renderToStaticMarkup(
    <CardLayoutEditor project={project} layoutId={layoutId} onChange={() => undefined} />,
  );
}

describe("newCardRegion", () => {
  it("uses deterministic IDs and defaults without mutating the layout", () => {
    const input = structuredClone(layout(createDefaultProject()));
    const before = structuredClone(input);
    expect(newCardRegion(input)).toEqual({
      id: "region-1", kind: "icon", x: 0, y: 0, width: 10, height: 10, fieldAttributeId: null,
    });
    expect(input).toEqual(before);
    input.regions.push(
      { ...input.regions[0]!, id: "region-1" },
      { ...input.regions[0]!, id: "region-3" },
    );
    expect(newCardRegion(input).id).toBe("region-2");
  });
});

describe("geometry text parsing", () => {
  it("handles fractional, negative, trailing-dot, blank, and malformed text", () => {
    expect(numberInputValue("3.5")).toBe(3.5);
    expect(numberInputValue("-2.5")).toBe(-2.5);
    expect(numberInputValue("3.")).toBe(3);
    for (const text of ["", " \t", "not-a-number"]) {
      expect(Number.isNaN(numberInputValue(text))).toBe(true);
    }
  });
});

describe("CardLayoutEditor", () => {
  it("server-renders the name, region controls, mm values, bindings, and actions", () => {
    const html = render(createDefaultProject());
    for (const value of ["Standard card", "region-title", "region-rank", "rank", "active", "note"]) {
      expect(html).toContain(value);
    }
    for (const kind of ["title", "text", "icon", "image", "field"]) {
      expect(html).toContain(`value="${kind}"`);
    }
    expect(html).toMatch(/readonly/i);
    expect(html).toMatch(/<input(?=[^>]*name="regions[.]0[.]x")(?=[^>]*type="number")(?=[^>]*value="2")[^>]*>/);
    expect(html).toContain('data-geometry-draft="blur"');
    expect(html).toContain('name="regions.4.fieldAttributeId"');
    expect(html.match(/>Remove</g)).toHaveLength(7);
    expect(html.match(/disabled=""/g)).toHaveLength(4);
    for (const label of ["Add region", "Apply", "Reset"]) expect(html).toContain(label);
  });

  it("shows alerts for missing and ambiguous layouts", () => {
    const project = createDefaultProject();
    expect(render(project, "missing")).toMatch(/role="alert".*exactly one/);
    project.cardLayouts!.push(structuredClone(layout(project)));
    expect(render(project)).toMatch(/role="alert".*exactly one/);
  });

  it("keeps non-finite number displays blank without changing the draft schema", () => {
    const project = createDefaultProject();
    layout(project).regions[0]!.x = Number.NaN;
    layout(project).regions[0]!.y = Number.POSITIVE_INFINITY;
    const html = render(project);
    expect(html).toMatch(/<input(?=[^>]*name="regions[.]0[.]x")(?=[^>]*value="")[^>]*>/);
    expect(html).toMatch(/<input(?=[^>]*name="regions[.]0[.]y")(?=[^>]*value="")[^>]*>/);
  });
});

describe("card layout model integration", () => {
  it("applies valid geometry edits and detaches the input", () => {
    const project = createDefaultProject();
    const before = structuredClone(project);
    const input = structuredClone(layout(project));
    input.regions[0]!.x = 3.5;
    input.regions[0]!.width = 60;
    const updated = updateCardLayout(project, input.id, input);
    expect(layout(updated)).toEqual(input);
    expect(project).toEqual(before);
    input.regions[0]!.x = 99;
    expect(layout(updated).regions[0]!.x).toBe(3.5);
  });

  it("rejects invalid linked-card references without mutating project or draft", () => {
    const project = createDefaultProject();
    const second = structuredClone(project.componentDefinitions.find((item) => item.id === "card")!);
    second.id = "card-2";
    if (second.appearance?.kind !== "card") throw new Error("Missing card appearance");
    second.appearance.front.fields.rank = "not a number" as unknown as number;
    project.componentDefinitions.push(second);
    const input = structuredClone(layout(project));
    input.regions[0]!.x = 4;
    const projectBefore = structuredClone(project);
    const inputBefore = structuredClone(input);
    expect(() => updateCardLayout(project, input.id, input)).toThrow(/rank/);
    expect(project).toEqual(projectBefore);
    expect(input).toEqual(inputBefore);
  });
});
