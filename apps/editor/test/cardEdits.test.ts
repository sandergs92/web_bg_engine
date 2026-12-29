import { initializeGame } from "@web-bg/engine";
import type { CardFace, CardFaceLayoutDefinition, Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { nextCardRegionId, updateCardFace, updateCardLayout } from "../src/cardEdits.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

function definition(project: Project, id = "card") {
  const item = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`Missing ${id}`);
  return item;
}
function card(project: Project, id = "card") {
  const appearance = definition(project, id).appearance;
  if (appearance?.kind !== "card") throw new Error("Card appearance is missing");
  return appearance;
}
function layout(project: Project): CardFaceLayoutDefinition {
  const item = project.cardLayouts?.find((candidate) => candidate.id === "card-layout-standard");
  if (item === undefined) throw new Error("Card layout is missing");
  return item;
}
function clone(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}
function initialize(project: Project): void {
  initializeGame(project, "layout-default", createDefaultSeats(), 42);
}

describe("card face and layout reference edits", () => {
  it("updates Unicode faces on either side, preserves the other side, and initializes", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const front: CardFace = {
      ...structuredClone(card(project).front),
      title: "東京 café", text: "保持 é\n第二行", image: "画像/東京.png",
      fields: { ...card(project).front.fields, rank: 8, note: { 文字: "東京" } },
    };
    const withFront = updateCardFace(project, "card", "front", front);
    expect(card(withFront).front).toEqual(front);
    expect(card(withFront).back).toEqual(card(project).back);
    initialize(withFront);
    const detachedFront = structuredClone(card(withFront).front);
    front.title = "changed";
    front.fields.rank = 99;
    expect(card(withFront).front).toEqual(detachedFront);

    const back: CardFace = {
      ...structuredClone(card(withFront).back), title: "裏 面", text: " Dos 東京 ",
      image: null, icons: ["icon-sword"], fields: {},
    };
    const withBack = updateCardFace(withFront, "card", "back", back);
    expect(card(withBack).front).toEqual(card(withFront).front);
    expect(card(withBack).back).toEqual(back);
    initialize(withBack);
    expect(project).toEqual(before);
  });

  it("rejects unknown references, missing fields, and wrong field types immutably", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const base = structuredClone(card(project).front);
    const missingFields: Partial<CardFace> = { ...base };
    delete missingFields.fields;
    const invalid: CardFace[] = [
      { ...base, layoutId: "missing" },
      { ...base, icons: ["missing"] },
      { ...base, fields: { ...base.fields, unknown: 1 } },
      missingFields as CardFace,
      { ...base, fields: { ...base.fields, rank: "7" } },
    ];
    for (const face of invalid) expect(() => updateCardFace(project, "card", "front", face)).toThrow();
    expect(project).toEqual(before);
    expect(() => updateCardFace(project, "missing", "front", base)).toThrow(/exactly one/);
    expect(() => updateCardFace(project, "board", "front", base)).toThrow(/card appearance/);
    const ambiguous = clone(project);
    ambiguous.componentDefinitions.push(structuredClone(definition(ambiguous)));
    const ambiguousBefore = clone(ambiguous);
    expect(() => updateCardFace(ambiguous, "card", "front", base)).toThrow(/exactly one/);
    expect(ambiguous).toEqual(ambiguousBefore);
  });

  it("adds valid geometry and nonfield regions and detaches layout input", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const input = structuredClone(layout(project));
    input.name = "標準カード 東京";
    input.regions[0]!.x = 3;
    input.regions.push({ id: nextCardRegionId(input), kind: "icon", x: 1, y: 1, width: 5, height: 5, fieldAttributeId: null });
    const updated = updateCardLayout(project, input.id, input);
    expect(layout(updated)).toEqual(input);
    initialize(updated);
    expect(project).toEqual(before);
    input.regions[0]!.x = 99;
    expect(layout(updated).regions[0]!.x).toBe(3);
    layout(updated).regions[0]!.x = 100;
    expect(input.regions[0]!.x).toBe(99);
  });

  it("rejects used-region removal, null or missing bindings, and ID changes", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const base = layout(project);
    const removed = structuredClone(base);
    removed.regions = removed.regions.filter((region) => region.id !== "region-rank");
    const nullBinding = structuredClone(base);
    nullBinding.regions.find((region) => region.id === "region-rank")!.fieldAttributeId = null;
    const missingBinding = structuredClone(base);
    missingBinding.regions.find((region) => region.id === "region-rank")!.fieldAttributeId = "missing";
    const renamed = { ...structuredClone(base), id: "other" };
    for (const candidate of [removed, nullBinding, missingBinding, renamed]) {
      expect(() => updateCardLayout(project, base.id, candidate)).toThrow();
    }
    expect(() => updateCardLayout(project, "missing", base)).toThrow(/exactly one/);
    expect(project).toEqual(before);
  });

  it("checks typed fields on every card linked to a reusable layout", () => {
    const project = createDefaultProject();
    const second = structuredClone(definition(project));
    second.id = "card-2";
    const secondAppearance = structuredClone(card(project));
    secondAppearance.front.fields.rank = "not a number";
    second.appearance = secondAppearance;
    project.componentDefinitions.push(second);
    const before = clone(project);
    const input = structuredClone(layout(project));
    input.name = "Changed";
    expect(() => updateCardLayout(project, input.id, input)).toThrow(/rank/);
    expect(project).toEqual(before);
  });

  it("chooses the smallest noncolliding deterministic region ID", () => {
    const base = layout(createDefaultProject());
    expect(nextCardRegionId(base)).toBe("region-1");
    const withIds = (ids: string[]): CardFaceLayoutDefinition => ({
      ...base,
      regions: ids.map((id) => ({ ...base.regions[0]!, id })),
    });
    expect(nextCardRegionId(withIds(["region-1", "region-3", "other"]))).toBe("region-2");
    expect(nextCardRegionId(withIds(["region-2"]))).toBe("region-1");
  });
});
