import { describe, expect, it } from "vitest";

import {
  addCardFace,
  addRegion,
  deleteCardFace,
  deleteRegion,
  moveRegion,
  renameCardFace,
  setCardPaper,
  setPaper,
  setValueStyle,
  updateRegion,
} from "../src/design/edits/cardFaces.js";
import { duplicatePiece } from "../src/design/edits/pieces.js";
import { createDefaultProject } from "../src/project.js";

const paper = { background: "white", accent: "navy", pattern: "plain" } as const;

describe("card face edits", () => {
  it("adds, renames, and deletes an unused face", () => {
    const project = createDefaultProject();
    const added = addCardFace(project, "Back face");
    expect(added.cardLayouts?.at(-1)).toMatchObject({ id: "back-face", name: "Back face" });
    expect(renameCardFace(added, "back-face", "Reverse").cardLayouts?.at(-1)?.name).toBe("Reverse");
    expect(
      deleteCardFace(added, "back-face").cardLayouts?.some((face) => face.id === "back-face"),
    ).toBe(false);
    expect(() => deleteCardFace(project, "card-layout-standard")).toThrow(/used by/);
  });

  it("adds, updates, reorders, and deletes regions and value styles", () => {
    const project = createDefaultProject();
    const withRegion = addRegion(project, "card-layout-standard", "field");
    const region = withRegion.cardLayouts?.[0]?.regions.at(-1);
    if (region === undefined) throw new Error("The new region is missing.");
    expect(region.fieldAttributeId).toBe("rank");
    const updated = updateRegion(withRegion, "card-layout-standard", region.id, {
      width: 30,
    });
    expect(updated.cardLayouts?.[0]?.regions.at(-1)?.width).toBe(30);
    const styled = setValueStyle(updated, "card-layout-standard", "rank", "7", {
      text: "Seven",
    });
    expect(styled.cardLayouts?.[0]?.valueStyles?.rank?.["7"]?.text).toBe("Seven");
    const moved = moveRegion(styled, "card-layout-standard", region.id, "left");
    expect(moved.cardLayouts?.[0]?.regions.at(-2)?.id).toBe(region.id);
    expect(
      deleteRegion(moved, "card-layout-standard", region.id).cardLayouts?.[0]?.regions.some(
        (item) => item.id === region.id,
      ),
    ).toBe(false);
  });

  it("refuses attributes that no card has", () => {
    const project = createDefaultProject();
    const region = project.cardLayouts?.[0]?.regions.find((item) => item.kind === "field");
    if (region === undefined) throw new Error("Missing field region.");
    expect(() =>
      updateRegion(project, "card-layout-standard", region.id, {
        fieldAttributeId: "not-on-a-card",
      }),
    ).toThrow("No card has that attribute.");
    expect(() =>
      setValueStyle(project, "card-layout-standard", "not-on-a-card", "x", { text: "X" }),
    ).toThrow("No card has that attribute.");
    const withoutCardAttributes = {
      ...project,
      componentDefinitions: project.componentDefinitions.map((piece) =>
        piece.appearance?.kind === "card" ? { ...piece, attributes: [] } : piece,
      ),
    };
    expect(() => addRegion(withoutCardAttributes, "card-layout-standard", "field")).toThrow(
      "No card has that attribute.",
    );
  });

  it("sets paper for a whole layout side or one card", () => {
    let project = duplicatePiece(createDefaultProject(), "card");
    project = setPaper(project, "card-layout-standard", "front", paper);
    expect(
      project.componentDefinitions
        .filter((piece) => piece.type === "card")
        .every(
          (piece) =>
            piece.appearance?.kind === "card" && piece.appearance.front.style?.accent === "navy",
        ),
    ).toBe(true);
    project = setCardPaper(project, "card", "front", null);
    const card = project.componentDefinitions.find((piece) => piece.id === "card");
    expect(card?.appearance?.kind === "card" && card.appearance.front.style).toBeUndefined();
  });
});
