import { describe, expect, it } from "vitest";

import {
  addAttribute,
  addPiece,
  deleteAttribute,
  deletePiece,
  duplicatePiece,
  moveAttribute,
  renameAttribute,
  setAttributeAudience,
  setAttributeType,
  setAttributeValue,
  updatePiece,
} from "../src/design/edits/pieces.js";
import { createDefaultProject } from "../src/project.js";

describe("piece and sheet-column edits", () => {
  it("adds, updates, duplicates, and deletes piece definitions and placements", () => {
    const project = createDefaultProject();
    const added = addPiece(project, "token", "Counter");
    expect(added.componentDefinitions.at(-1)).toMatchObject({
      id: "counter",
      type: "token",
      name: "Counter",
    });
    const updated = updatePiece(added, "counter", { name: "Marker" });
    expect(updated.componentDefinitions.find((piece) => piece.id === "counter")?.name).toBe(
      "Marker",
    );
    const duplicated = duplicatePiece(updated, "counter");
    expect(duplicated.componentDefinitions.some((piece) => piece.name === "Marker copy")).toBe(
      true,
    );
    const deleted = deletePiece(duplicated, "card");
    expect(deleted.componentDefinitions.some((piece) => piece.id === "card")).toBe(false);
    expect(deleted.layouts[0]?.components.some((piece) => piece.definitionId === "card")).toBe(
      false,
    );
    const withoutBoard = deletePiece(project, "board");
    expect(withoutBoard.zoneDefinitions.some((zone) => zone.id === "board-pool")).toBe(false);
    expect(
      withoutBoard.layouts[0]?.components.some((piece) => piece.definitionId === "token"),
    ).toBe(false);
  });

  it("edits an attribute column across every piece of one kind", () => {
    let project = addPiece(createDefaultProject(), "card", "Second card");
    expect(
      project.componentDefinitions
        .find((piece) => piece.id === "second-card")
        ?.attributes.map((attribute) => attribute.id),
    ).toEqual(
      project.componentDefinitions
        .find((piece) => piece.id === "card")
        ?.attributes.map((attribute) => attribute.id),
    );
    project = addAttribute(project, "card", "Suit", "string");
    const id = project.componentDefinitions
      .find((piece) => piece.id === "second-card")!
      .attributes.at(-1)!.id;
    expect(
      project.componentDefinitions
        .filter((piece) => piece.type === "card")
        .every((piece) => piece.attributes.some((attribute) => attribute.id === id)),
    ).toBe(true);
    project = renameAttribute(project, "card", id, "Suite");
    project = setAttributeAudience(project, "card", id, "helper");
    project = setAttributeType(project, "card", id, "number");
    expect(
      project.componentDefinitions
        .find((piece) => piece.id === "card")
        ?.attributes.find((attribute) => attribute.id === id),
    ).toMatchObject({
      name: "Suite",
      type: "number",
      audience: "helper",
    });
    project = moveAttribute(project, "card", id, "left");
    expect(
      project.componentDefinitions.find((piece) => piece.id === "card")?.attributes.at(-2)?.id,
    ).toBe(id);
    const layoutsBeforeValue = project.layouts;
    project = setAttributeValue(project, "card", id, 7);
    expect(project.layouts).toBe(layoutsBeforeValue);
    expect(
      project.componentDefinitions
        .find((piece) => piece.id === "card")
        ?.attributes.find((attribute) => attribute.id === id)?.defaultValue,
    ).toBe(7);
    project = deleteAttribute(project, "card", id);
    expect(
      project.componentDefinitions
        .find((piece) => piece.id === "card")
        ?.attributes.some((attribute) => attribute.id === id),
    ).toBe(false);
  });

  it("preserves card faces for another kind while cards still use the column", () => {
    let project = addAttribute(createDefaultProject(), "token", "Shared", "string");
    const shared = project.componentDefinitions
      .find((piece) => piece.type === "token")!
      .attributes.find((attribute) => attribute.id === "shared")!;
    project = {
      ...project,
      componentDefinitions: project.componentDefinitions.map((piece) =>
        piece.type === "card"
          ? { ...piece, attributes: [...piece.attributes, structuredClone(shared)] }
          : piece,
      ),
      cardLayouts: project.cardLayouts!.map((face) => ({
        ...face,
        valueStyles: { shared: { x: { text: "X" } } },
      })),
    };
    const faces = project.cardLayouts;
    const withoutTokenColumn = deleteAttribute(project, "token", "shared");
    expect(withoutTokenColumn.cardLayouts).toBe(faces);
    expect(
      withoutTokenColumn.componentDefinitions
        .find((piece) => piece.id === "card")
        ?.attributes.some((attribute) => attribute.id === "shared"),
    ).toBe(true);
    const withoutCardColumn = deleteAttribute(withoutTokenColumn, "card", "shared");
    expect(withoutCardColumn.cardLayouts?.[0]?.valueStyles).not.toHaveProperty("shared");
  });
});
