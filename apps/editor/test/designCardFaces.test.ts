import { describe, expect, it } from "vitest";

import { applyEdit } from "../src/design/edit.js";

import {
  addCardFace,
  addCardSymbol,
  addRegion,
  deleteCardFace,
  deleteRegion,
  moveRegion,
  removeCardSymbol,
  renameCardFace,
  setCardFace,
  setCardPaper,
  setPaper,
  setValueStyle,
  updateRegion,
} from "../src/design/edits/cardFaces.js";
import { duplicatePiece, updatePiece } from "../src/design/edits/pieces.js";
import { createDefaultWorkspaceState, createDefaultProject } from "./fixtures/defaultProject.js";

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
        piece.appearance?.kind === "card"
          ? {
              ...piece,
              attributes: [],
              appearance: {
                ...piece.appearance,
                front: { ...piece.appearance.front, fields: {} },
                back: { ...piece.appearance.back, fields: {} },
              },
            }
          : piece,
      ),
    };
    expect(() => addRegion(withoutCardAttributes, "card-layout-standard", "field")).toThrow(
      "No card has that attribute.",
    );
  });

  it("accepts attributes that occur only in card face fields", () => {
    const project = createDefaultProject();
    const piece = project.componentDefinitions.find((candidate) => candidate.id === "card");
    if (piece?.appearance?.kind !== "card") throw new Error("Missing card");
    piece.attributes = [];
    const updated = updateRegion(project, "card-layout-standard", "region-rank", {
      fieldAttributeId: "rank",
    });
    expect(
      updated.cardLayouts?.[0]?.regions.find((region) => region.id === "region-rank")
        ?.fieldAttributeId,
    ).toBe("rank");
    expect(() =>
      setValueStyle(updated, "card-layout-standard", "rank", "7", { text: "Seven" }),
    ).not.toThrow();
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

  it("drops stale face fields without dropping the card's own values", () => {
    let project = structuredClone(createDefaultProject());
    const placed = project.layouts[0]!.components.find((piece) => piece.id === "card")!;
    placed.attributes = [
      { id: "rank", definitionId: "rank", name: "Rank", type: "number", value: 9 },
    ];
    const original = project.componentDefinitions.find((piece) => piece.id === "card")!;
    project = addCardFace(project, "Sparse");
    project = addRegion(project, "sparse", "field");
    const changed = setCardFace(project, "card", "front", "sparse");
    const card = changed.componentDefinitions.find((piece) => piece.id === "card")!;
    expect(card.appearance?.kind === "card" && card.appearance.front.fields).toEqual({ rank: 7 });
    expect(card.attributes).toEqual(original.attributes);
    expect(changed.layouts[0]?.components.find((piece) => piece.id === "card")?.attributes).toEqual(
      placed.attributes,
    );
    const automatic = setCardFace(changed, "card", "front", "automatic");
    const automaticCard = automatic.componentDefinitions.find((piece) => piece.id === "card")!;
    expect(
      automaticCard.appearance?.kind === "card" && automaticCard.appearance.front.fields,
    ).toEqual({});
    expect(automaticCard.attributes).toEqual(original.attributes);
    const result = applyEdit(createDefaultWorkspaceState(), (current) => {
      const withFace = addCardFace(current, "Sparse");
      const withRegion = addRegion(withFace, "sparse", "field");
      return setCardFace(withRegion, "card", "front", "sparse");
    });
    expect(result.error).toBeNull();
  });

  it("reuses and removes picture symbols by reference after a rename", () => {
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((piece) => piece.id === "card");
    if (card?.appearance?.kind !== "card") throw new Error("Missing card");
    card.icons.push({
      id: "picture-symbol",
      name: "Old",
      picture: "asset:p",
      effectTemplateId: null,
      actionId: null,
      parameters: {},
    });
    card.appearance.front.icons.push("picture-symbol");
    project.assets = [{ id: "p", name: "New", data: "data:image/png;base64,AA==" }];
    const added = addCardSymbol(project, ["card"], "New", "front", "asset:p");
    const addedCard = added.componentDefinitions.find((piece) => piece.id === "card")!;
    expect(addedCard.icons.filter((icon) => icon.picture === "asset:p")).toHaveLength(1);
    expect(addedCard.icons.find((icon) => icon.picture === "asset:p")?.name).toBe("New");
    const removed = removeCardSymbol(added, ["card"], "New", "asset:p");
    const removedCard = removed.componentDefinitions.find((piece) => piece.id === "card")!;
    expect(removedCard.icons.some((icon) => icon.picture === "asset:p")).toBe(false);
    expect(
      removedCard.appearance?.kind === "card" &&
        removedCard.appearance.front.icons.includes("picture-symbol"),
    ).toBe(false);
  });

  it("adds and removes symbols by name across several cards", () => {
    let project = duplicatePiece(createDefaultProject(), "card");
    const copyId = project.componentDefinitions.at(-1)!.id;
    const copy = project.componentDefinitions.find((piece) => piece.id === copyId)!;
    if (copy.appearance?.kind !== "card") throw new Error("Missing card appearance");
    project = updatePiece(project, copyId, {
      icons: [
        {
          id: "custom-heart",
          name: "Heart",
          effectTemplateId: null,
          actionId: null,
          parameters: {},
        },
      ],
      appearance: {
        ...copy.appearance,
        front: { ...copy.appearance.front, icons: ["custom-heart"] },
      },
    });
    const ids = ["card", copyId];
    const added = addCardSymbol(project, ids, "Heart", "front");
    expect(
      added.componentDefinitions
        .filter((piece) => ids.includes(piece.id))
        .every((piece) => {
          const icon = piece.icons.find((candidate) => candidate.name === "Heart");
          return (
            icon !== undefined &&
            piece.appearance?.kind === "card" &&
            piece.appearance.front.icons.includes(icon.id)
          );
        }),
    ).toBe(true);
    const removed = removeCardSymbol(added, ids, "Heart");
    expect(
      removed.componentDefinitions
        .filter((piece) => ids.includes(piece.id))
        .every((piece) => {
          return (
            piece.icons.every((icon) => icon.name !== "Heart") &&
            piece.appearance?.kind === "card" &&
            piece.appearance.front.icons.every((id) => id !== "custom-heart")
          );
        }),
    ).toBe(true);
  });
});
