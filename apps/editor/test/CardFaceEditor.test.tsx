import type { CardFace, Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CardFaceEditor, parseIconIds } from "../src/CardFaceEditor.js";
import { updateCardFace } from "../src/cardEdits.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

function card(project: Project) {
  const appearance = project.componentDefinitions.find((item) => item.id === "card")?.appearance;
  if (appearance?.kind !== "card") throw new Error("Missing card appearance");
  return appearance;
}

function render(project: Project, side: "front" | "back" = "front", componentId = "card"): string {
  return renderToStaticMarkup(
    <CardFaceEditor project={project} componentId={componentId} side={side} onChange={() => undefined} />,
  );
}

describe("card icon parsing", () => {
  it("trims IDs, drops empty entries, and preserves duplicates", () => {
    expect(parseIconIds(" icon-sword, ,icon-sword,, 東京 ,")).toEqual(["icon-sword", "icon-sword", "東京"]);
    expect(parseIconIds(" , ")).toEqual([]);
  });
});

describe("CardFaceEditor", () => {
  it("server-renders front and back values, layout, field labels, and Clear fields", () => {
    const project = createDefaultProject();
    const front = render(project);
    for (const value of ["Café 東京", "保持 é", "Second line", "icon-sword", "card-layout-standard"]) {
      expect(front).toContain(value);
    }
    for (const name of ["layoutId", "title", "text", "image", "icons", "fields.rank", "fields.active", "fields.note"]) {
      expect(front).toContain(`name="${name}"`);
    }
    expect(front).toContain('value="Café 東京"');
    expect(front).toContain('value="icon-sword"');
    expect(front).toContain('selected=""');
    for (const label of ["Layout", "Title", "Text", "Image", "Icon IDs", "Field rank", "Field active", "Field note", "Clear fields"]) {
      expect(front).toContain(label);
    }
    expect(front).toContain("<textarea");
    expect(front).toContain("null");

    const back = render(project, "back");
    for (const value of ["Verso", " Dos ", "card-back.png", "card-layout-standard"]) expect(back).toContain(value);
    expect(back).toContain('value="Verso"');
    expect(back).toContain('value="card-back.png"');
    expect(back).toContain("Clear fields");
  });

  it("keeps numeric drafts as text and renders cleared fields as missing", () => {
    const project = createDefaultProject();
    expect(render(project)).toMatch(/<input(?=[^>]*name="fields[.]rank")(?=[^>]*type="text")(?=[^>]*inputMode="decimal")[^>]*>/);
    const cleared = updateCardFace(project, "card", "front", { ...card(project).front, fields: {} });
    const html = render(cleared);
    expect(html.match(/data-presence="missing"/g)).toHaveLength(3);
    expect(html).toMatch(/<input(?=[^>]*name="fields[.]rank")(?=[^>]*value="")[^>]*>/);
  });

  it("shows alerts for missing, wrong-type, and ambiguous targets", () => {
    const project = createDefaultProject();
    expect(render(project, "front", "missing")).toMatch(/role="alert".*exactly one/);
    expect(render(project, "front", "board")).toMatch(/role="alert".*card appearance/);
    project.componentDefinitions.push(structuredClone(project.componentDefinitions.find((item) => item.id === "card")!));
    expect(render(project)).toMatch(/role="alert".*exactly one/);
  });

  it("shows alerts for broken field references and wrong current field types", () => {
    const project = createDefaultProject();
    const layout = project.cardLayouts![0]!;
    layout.regions.find((region) => region.id === "region-rank")!.fieldAttributeId = "missing";
    expect(render(project)).toMatch(/role="alert".*attribute/);

    const wrongType = createDefaultProject();
    card(wrongType).front.fields.rank = "seven" as unknown as number;
    expect(render(wrongType)).toMatch(/role="alert".*rank/);
  });
});

describe("card face model integration", () => {
  it("commits exact Unicode, nullable images, icons, and typed fields without mutating input", () => {
    const project = createDefaultProject();
    const before = structuredClone(project);
    const face: CardFace = {
      ...structuredClone(card(project).front),
      title: "東京 café", text: "保持 é\n第二行", image: "画像/東京.png",
      icons: ["icon-sword"], fields: { rank: 8, active: false, note: { 文字: "東京" } },
    };
    const updated = updateCardFace(project, "card", "front", face);
    expect(card(updated).front).toEqual(face);
    expect(card(updated).back).toEqual(card(project).back);
    expect(project).toEqual(before);
    face.title = "mutated";
    face.icons.push("icon-sword");
    expect(card(updated).front.title).toBe("東京 café");
    expect(card(updated).front.icons).toEqual(["icon-sword"]);

    const back = { ...structuredClone(card(project).back), image: null, icons: ["icon-sword"], fields: {} };
    const withBack = updateCardFace(project, "card", "back", back);
    expect(card(withBack).back).toEqual(back);
    expect(() => updateCardFace(project, "card", "front", { ...face, icons: ["icon-sword", "icon-sword"] })).toThrow();
    expect(project).toEqual(before);
  });
});
