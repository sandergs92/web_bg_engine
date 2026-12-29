import type { ComponentAppearance, Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AppearanceEditor, parseCustomPoints } from "../src/AppearanceEditor.js";
import { updateComponentAppearance } from "../src/appearanceEdits.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

function definition(project: Project, id: string) {
  const item = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`Missing ${id}`);
  return item;
}

function appearance(project: Project, id: string): ComponentAppearance {
  const value = definition(project, id).appearance;
  if (value === undefined) throw new Error(`Missing appearance for ${id}`);
  return value;
}

function clone(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

function render(project: Project, componentId: string): string {
  return renderToStaticMarkup(
    <AppearanceEditor project={project} componentId={componentId} onChange={() => undefined} />,
  );
}

describe("custom point parsing", () => {
  it("accepts negative and fractional millimetre coordinates", () => {
    expect(parseCustomPoints('[{"x":-1.5,"y":2.25},{"x":0,"y":-3}]')).toEqual([
      { x: -1.5, y: 2.25 }, { x: 0, y: -3 },
    ]);
  });

  it("rejects malformed JSON and invalid point shapes", () => {
    for (const text of ["{bad", "null", "{}", "[null]", "[[]]", '[{"x":1}]', '[{"x":"1","y":2}]']) {
      expect(() => parseCustomPoints(text)).toThrow();
    }
    expect(() => parseCustomPoints("{bad")).toThrow(/JSON/);
    expect(() => parseCustomPoints("null")).toThrow(/array/);
  });

  it("rejects non-finite coordinates", () => {
    for (const text of ['[{"x":1e400,"y":0}]', '[{"x":0,"y":-1e400}]']) {
      expect(() => parseCustomPoints(text)).toThrow(/finite/);
    }
  });
});

describe("AppearanceEditor", () => {
  it("server-renders the board image with its stable label and value", () => {
    const html = render(createDefaultProject(), "board");
    expect(html).toContain("Image");
    expect(html).toContain('for="board-image"');
    expect(html).toContain('type="text"');
    expect(html).toContain('value="board.png"');
  });

  it("server-renders token shape, colour, custom points, and mm guidance", () => {
    const html = render(createDefaultProject(), "token");
    for (const label of ["Shape", "Colour", "Custom points (mm)", "millimetres"]) expect(html).toContain(label);
    for (const value of ["pawn", "meeple", "custom", "green"]) expect(html).toContain(`value="${value}"`);
    expect(html).toContain("<textarea");
    expect(html).toContain('name="customShape"');
    expect(html).toContain("20");
  });

  it("directs card and die targets to dedicated editors", () => {
    const project = createDefaultProject();
    expect(render(project, "card")).toMatch(/role="alert".*dedicated card/);
    expect(render(project, "die")).toMatch(/role="alert".*dedicated die/);
  });

  it("rejects missing and ambiguous targets with alerts", () => {
    const project = createDefaultProject();
    expect(render(project, "missing")).toMatch(/role="alert".*exactly one/);
    project.componentDefinitions.push({ ...definition(project, "board") });
    expect(render(project, "board")).toMatch(/role="alert".*exactly one/);
  });
});

describe("appearance model integration", () => {
  it("commits parsed token points immutably and detaches input data", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const points = parseCustomPoints('[{"x":-1.5,"y":2.25},{"x":20,"y":0}]');
    const updated = updateComponentAppearance(project, "token", {
      kind: "token", shape: "custom", color: "#12abEF", customShape: points,
    });
    expect(appearance(updated, "token")).toEqual({
      kind: "token", shape: "custom", color: "#12abEF",
      customShape: [{ x: -1.5, y: 2.25 }, { x: 20, y: 0 }],
    });
    expect(project).toEqual(before);
    points[0]!.x = 99;
    expect(appearance(updated, "token")).toEqual({
      kind: "token", shape: "custom", color: "#12abEF",
      customShape: [{ x: -1.5, y: 2.25 }, { x: 20, y: 0 }],
    });
  });

  it("updates board images through the same validated model", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const updated = updateComponentAppearance(project, "board", { kind: "board", image: "maps/東京 café.png" });
    expect(appearance(updated, "board")).toEqual({ kind: "board", image: "maps/東京 café.png" });
    expect(project).toEqual(before);
    const cleared = updateComponentAppearance(project, "board", { kind: "board", image: "" });
    expect(appearance(cleared, "board")).toEqual({ kind: "board", image: "" });
    expect(() =>
      updateComponentAppearance(project, "board", { kind: "board", image: null as unknown as string }),
    ).toThrow();
    expect(project).toEqual(before);
  });
});
