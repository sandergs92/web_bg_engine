import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { valuesForAttribute } from "../src/design/cardFace/labels.js";
import { SliderField } from "../src/design/fields/Fields.js";
import { ThemeProvider } from "../src/theme/ThemeProvider.js";
import { cardPaperMode, majorityPaper } from "../src/design/cardFace/paper.js";
import {
  patchCardPaper,
  setCardPaper,
  setPaper,
  setPaperForAll,
  setValueStyle,
  updateRegion,
} from "../src/design/edits/cardFaces.js";
import { applyEdit } from "../src/design/edit.js";
import { changeProject } from "../src/workspaceState.js";
import { duplicatePiece } from "../src/design/edits/pieces.js";
import { createDefaultWorkspaceState, createDefaultProject } from "./fixtures/defaultProject.js";

const faceId = "card-layout-standard";

function card(project: ReturnType<typeof createDefaultProject>, id = "card") {
  const piece = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (piece?.appearance?.kind !== "card") throw new Error("Missing card");
  return piece;
}

function frontFace(project: ReturnType<typeof createDefaultProject>, id = "card") {
  const piece = card(project, id);
  if (piece.appearance?.kind !== "card") throw new Error("Missing appearance");
  return piece.appearance.front;
}

describe("card face presentation values", () => {
  it("lists occurring values in card order and appends styled values", () => {
    let project = createDefaultProject();
    project = duplicatePiece(project, "card");
    const copy = project.componentDefinitions.at(-1)!;
    if (copy.appearance?.kind !== "card") throw new Error("Missing copy");
    copy.appearance.front.fields = { ...copy.appearance.front.fields, rank: 8 };
    project = setValueStyle(project, faceId, "rank", "9", { text: "Nine" });
    const values = valuesForAttribute(project, faceId, "rank", "front");
    expect(values.map((value) => value.key)).toEqual(["7", "8", "9"]);
    expect(values.at(-1)?.style?.text).toBe("Nine");
  });

  it("includes values from other card faces and marks them elsewhere", () => {
    let project = createDefaultProject();
    project = duplicatePiece(project, "card");
    const copy = project.componentDefinitions.at(-1)!;
    if (copy.appearance?.kind !== "card") throw new Error("Missing copy");
    copy.appearance.front.layoutId = "other-face";
    copy.appearance.front.fields = {};
    const rank = copy.attributes.find((attribute) => attribute.id === "rank");
    if (rank === undefined) throw new Error("Missing rank");
    rank.defaultValue = 8;
    project.cardLayouts?.push({ id: "other-face", name: "Other face", regions: [] });
    const values = valuesForAttribute(project, faceId, "rank", "front");
    expect(values.map((value) => [value.key, value.elsewhere ?? false])).toEqual([
      ["7", false],
      ["8", true],
    ]);
  });

  it("includes fields from both sides of other cards", () => {
    let project = createDefaultProject();
    project = duplicatePiece(project, "card");
    const copy = project.componentDefinitions.at(-1)!;
    if (copy.appearance?.kind !== "card") throw new Error("Missing copy");
    copy.appearance.front.layoutId = "other-face";
    copy.appearance.front.fields = { rank: 8 };
    copy.appearance.back.fields = { rank: 9 };
    project.cardLayouts?.push({ id: "other-face", name: "Other face", regions: [] });
    const values = valuesForAttribute(project, faceId, "rank", "front");
    expect(values.map((value) => [value.key, value.elsewhere ?? false])).toEqual([
      ["7", false],
      ["8", true],
      ["9", true],
    ]);
  });

  it("includes the other side of a card using this face", () => {
    const project = createDefaultProject();
    const piece = card(project);
    if (piece.appearance?.kind !== "card") throw new Error("Missing appearance");
    piece.appearance.back.layoutId = "other-face";
    piece.appearance.back.fields = { rank: 8 };
    project.cardLayouts?.push({ id: "other-face", name: "Other face", regions: [] });
    const values = valuesForAttribute(project, faceId, "rank", "front");
    expect(values.map((value) => [value.key, value.elsewhere ?? false])).toEqual([
      ["7", false],
      ["8", true],
    ]);
  });

  it("includes own values from placed copies in the chosen layout", () => {
    const project = createDefaultProject();
    const layout = project.layouts[0]!;
    const original = layout.components.find((copy) => copy.definitionId === "card")!;
    const placed = structuredClone(original);
    placed.id = "placed-card";
    placed.attributes = [
      {
        id: "placed-rank",
        definitionId: "rank",
        name: "Rank",
        type: "number",
        value: 9,
      },
    ];
    layout.components.push(placed);
    layout.zones.find((zone) => zone.id === placed.zoneId)!.componentIds.push(placed.id);
    const second = structuredClone(layout);
    second.id = "second-layout";
    second.components = second.components.filter((copy) => copy.id !== placed.id);
    for (const zone of second.zones) {
      zone.componentIds = zone.componentIds.filter((id) => id !== placed.id);
    }
    project.layouts.push(second);

    const chosen = valuesForAttribute(project, faceId, "rank", "front", "layout-default");
    expect(chosen.map((value) => value.key)).toContain("9");
    const other = valuesForAttribute(project, faceId, "rank", "front", "second-layout");
    expect(other.map((value) => value.key)).not.toContain("9");
  });

  it("uses face fields before component defaults", () => {
    const project = createDefaultProject();
    const values = valuesForAttribute(project, faceId, "rank", "front");
    expect(values.map((value) => value.label)).toEqual(["7"]);
    const piece = card(project);
    if (piece.appearance?.kind !== "card") throw new Error("Missing appearance");
    expect(piece.appearance.front.fields.rank).toBe(7);
  });
});

describe("exact slider values", () => {
  it("renders an exact numeric field beside the slider", () => {
    const html = renderToStaticMarkup(
      createElement(
        ThemeProvider,
        null,
        createElement(SliderField, {
          label: "Text size",
          value: 5.2,
          min: 1,
          max: 40,
          step: 0.5,
          onChange: () => null,
          onEndEdit: () => undefined,
        }),
      ),
    );
    expect(html).toContain('role="slider"');
    expect(html).toContain('aria-label="Text size, exact"');
    expect(html).toContain('value="5.2"');
  });
});

describe("face-only attributes", () => {
  it("accepts them through the project edit boundary", () => {
    const project = createDefaultProject();
    card(project).attributes = [];
    const state = changeProject(createDefaultWorkspaceState(), project);
    expect(state.startError).toBeNull();
    const result = applyEdit(state, (current) =>
      setValueStyle(current, faceId, "rank", "7", { text: "Seven" }),
    );
    expect(result.error).toBeNull();
  });
});

describe("card paper inheritance", () => {
  it("leaves an unset style unset until a part is changed", () => {
    const project = createDefaultProject();
    expect(frontFace(project).style).toBeUndefined();
    const patched = patchCardPaper(project, "card", "front", { background: "#123456" });
    expect(frontFace(patched).style?.background).toBe("#123456");
  });

  it("treats an explicit copy of the majority paper as like its face", () => {
    let project = createDefaultProject();
    project = duplicatePiece(project, "card");
    const copy = project.componentDefinitions.filter(
      (piece) => piece.type === "card" && piece.id !== "card",
    )[0]!;
    const shared = majorityPaper(project, faceId, "front")!.style;
    project = setCardPaper(project, copy.id, "front", shared);
    expect(cardPaperMode(project, card(project, copy.id), "front")).toBe("like");
  });

  it("patches only the common paper and can copy it to every card", () => {
    let project = createDefaultProject();
    project = duplicatePiece(project, "card");
    project = duplicatePiece(project, "card");
    const original = card(project);
    const own = { background: "#123456", accent: "#654321", pattern: "dots" } as const;
    project = setCardPaper(project, original.id, "front", own);
    project = setPaper(project, faceId, "front", { background: "#abcdef" });
    const copies = project.componentDefinitions.filter(
      (piece) => piece.type === "card" && piece.id !== original.id,
    );
    expect(frontFace(project, original.id).style).toEqual(own);
    for (const copy of copies) {
      if (copy.appearance?.kind !== "card") throw new Error("Missing copy");
      expect(copy.appearance.front.style?.background).toBe("#abcdef");
    }
    project = setPaperForAll(project, faceId, "front");
    for (const piece of project.componentDefinitions) {
      if (piece.type !== "card" || piece.appearance?.kind !== "card") continue;
      expect(frontFace(project, piece.id).style?.background).toBe("#abcdef");
    }
  });

  it("counts the paper shared by most cards of a face as like its face", () => {
    let project = createDefaultProject();
    project = duplicatePiece(project, "card");
    project = duplicatePiece(project, "card");
    const original = card(project);
    project = setCardPaper(project, original.id, "front", {
      background: "#123456",
      accent: "#654321",
      pattern: "dots",
    });
    const changed = card(project, original.id);
    const copies = project.componentDefinitions.filter((piece) => piece.id !== original.id);
    expect(cardPaperMode(project, changed, "front")).toBe("own");
    for (const copy of copies) expect(cardPaperMode(project, copy, "front")).toBe("like");
    expect(majorityPaper(project, faceId, "front")?.style).toBeNull();
  });
});

describe("region geometry validation", () => {
  it("leaves a fixed colour out when it is cleared", () => {
    const project = createDefaultProject();
    const styled = updateRegion(project, faceId, "region-title", {
      style: { color: "#123456" },
    });
    const cleared = updateRegion(styled, faceId, "region-title", { style: {} });
    const face = cleared.cardLayouts?.find((candidate) => candidate.id === faceId);
    expect(
      face?.regions.find((region) => region.id === "region-title")?.style?.color,
    ).toBeUndefined();
  });

  it("uses the smallest card footprint and preserves fixed resize edges", () => {
    let project = createDefaultProject();
    project = duplicatePiece(project, "card");
    const copy = project.componentDefinitions.at(-1)!;
    copy.size = { width: 30, height: 40 };
    expect(() => updateRegion(project, faceId, "region-title", { x: 20, width: 20 })).toThrow(
      "The region must stay inside the card.",
    );
  });

  it("refuses a region outside its card", () => {
    const project = createDefaultProject();
    expect(() => updateRegion(project, faceId, "region-title", { x: 63 })).toThrow(
      "The region must stay inside the card.",
    );
  });
});
