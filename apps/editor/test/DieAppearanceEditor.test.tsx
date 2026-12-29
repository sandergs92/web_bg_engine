import type { ComponentAppearance, Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  DieAppearanceEditor,
  parseNullableNumber,
  withSideCount,
} from "../src/DieAppearanceEditor.js";
import { updateComponentAppearance } from "../src/appearanceEdits.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

type DieAppearance = Extract<ComponentAppearance, { kind: "die" }>;

function die(project: Project): DieAppearance {
  const target = project.componentDefinitions.find((item) => item.id === "die");
  const appearance = target?.appearance;
  if (target === undefined || appearance?.kind !== "die") throw new Error("Missing die appearance");
  return appearance;
}

function setDie(project: Project, appearance: DieAppearance): void {
  const target = project.componentDefinitions.find((item) => item.id === "die");
  if (target === undefined) throw new Error("Missing die");
  target.appearance = appearance;
}

function render(project: Project, componentId = "die"): string {
  return renderToStaticMarkup(
    <DieAppearanceEditor project={project} componentId={componentId} onChange={() => undefined} />,
  );
}

describe("die appearance helpers", () => {
  it("grows with deterministic IDs and numbered values, then shrinks without mutation", () => {
    const original: DieAppearance = {
      kind: "die",
      sideCount: 3,
      faces: [
        { id: "face-1", text: "一 ❄", icon: "icon-snow", value: 1.5 },
        { id: "face-3", text: " Dos ", icon: null, value: null },
        { id: "other", text: "three", icon: null, value: 3 },
      ],
    };
    const before = structuredClone(original);
    const grown = withSideCount(original, 5);
    expect(grown.sideCount).toBe(5);
    expect(grown.faces.slice(0, 3)).toEqual(original.faces);
    expect(grown.faces.slice(3)).toEqual([
      { id: "face-2", text: "4", icon: null, value: 4 },
      { id: "face-4", text: "5", icon: null, value: 5 },
    ]);
    expect(original).toEqual(before);
    const shrunk = withSideCount(grown, 2);
    expect(shrunk).toEqual({ ...original, sideCount: 2, faces: original.faces.slice(0, 2) });
    expect(grown.sideCount).toBe(5);
  });

  it("rejects invalid counts and parses only finite nullable numbers", () => {
    const base = die(createDefaultProject());
    for (const count of [1, 21, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => withSideCount(base, count)).toThrow(RangeError);
    }
    expect(parseNullableNumber(" \t\n")).toBeNull();
    expect(parseNullableNumber("")).toBeNull();
    expect(parseNullableNumber(" 1.5 ")).toBe(1.5);
    expect(parseNullableNumber("9007199254740992")).toBe(9007199254740992);
    for (const text of ["nope", "Infinity", "-Infinity", "NaN", "1e400"]) {
      expect(() => parseNullableNumber(text)).toThrow(RangeError);
    }
  });
});

describe("DieAppearanceEditor", () => {
  it("server-renders current faces, stable labels, read-only IDs, and controls", () => {
    const project = createDefaultProject();
    die(project).faces[0]!.text = "  一 ❄ 東京  ";
    const html = render(project);
    expect(html).toContain('value="6"');
    expect(html).toContain('value="face-1"');
    expect(html).toContain('value="  一 ❄ 東京  "');
    expect(html).toContain('value="icon-snow"');
    expect(html).toContain("Face text face-1");
    expect(html).toContain("Face icon face-1");
    expect(html).toContain("Face value face-1");
    expect(html).toMatch(/<input(?=[^>]*type="text")(?=[^>]*inputMode="decimal")(?=[^>]*name="faces\.0\.value")[^>]*>/);
    expect(html).toMatch(/readonly/i);
    expect(html).toContain("Add face");
    expect(html.match(/>Remove</g)).toHaveLength(6);

    const full = createDefaultProject();
    setDie(full, withSideCount(die(full), 20));
    const fullHtml = render(full);
    expect(fullHtml).toContain('data-side-count="20"');
    expect(fullHtml.match(/disabled=""/g)).toHaveLength(1);
    const small = createDefaultProject();
    setDie(small, withSideCount(die(small), 2));
    const smallHtml = render(small);
    expect(smallHtml).toContain('data-side-count="2"');
    expect(smallHtml.match(/disabled=""/g)).toHaveLength(2);
  });

  it("shows alerts for missing, wrong-type, and ambiguous targets", () => {
    const project = createDefaultProject();
    expect(render(project, "missing")).toMatch(/role="alert".*exactly one/);
    expect(render(project, "board")).toMatch(/role="alert".*die type and appearance/);
    const target = project.componentDefinitions.find((item) => item.id === "die")!;
    project.componentDefinitions.push({ ...target });
    expect(render(project)).toMatch(/role="alert".*exactly one/);
  });
});

describe("die appearance model integration", () => {
  it("commits valid Unicode and appended faces while detaching input data", () => {
    const project = createDefaultProject();
    const before = structuredClone(project);
    const input = withSideCount(die(project), 7);
    input.faces[0]!.text = "  東京 ❄  ";
    const updated = updateComponentAppearance(project, "die", input);
    expect(die(updated).faces[0]!.text).toBe("  東京 ❄  ");
    expect(die(updated).faces[6]).toEqual({ id: "face-7", text: "7", icon: null, value: 7 });
    expect(updated).not.toBe(project);
    expect(project).toEqual(before);
    input.faces[6]!.text = "mutated";
    expect(die(updated).faces[6]!.text).toBe("7");
  });
});
