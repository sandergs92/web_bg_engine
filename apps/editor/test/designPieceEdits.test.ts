import type { Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import {
  addAttribute,
  addPiece,
  convertAttributeType,
  deleteAttribute,
  deletePiece,
  duplicatePiece,
  givePieceStateToAll,
  moveAttribute,
  removePieceState,
  renameAttribute,
  renamePieceState,
  setAttributeAudience,
  setAttributeType,
  setAttributeValue,
  setPieceStateSide,
  updatePiece,
} from "../src/design/edits/pieces.js";
import { updateCardAppearance } from "../src/design/edits/cardFaces.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";
import { createWorkspaceState } from "../src/workspaceState.js";

describe("piece and sheet-column edits", () => {
  it("lets the title printed on a card follow its name until it gets one of its own", () => {
    const project = createWorkspaceState("regicide").project;
    const id = project.componentDefinitions[0]!.id;
    const title = (next: Project) => {
      const appearance = next.componentDefinitions[0]!.appearance;
      return appearance?.kind === "card" ? appearance.front.title : undefined;
    };
    const renamed = updatePiece(project, id, { name: "Two of Clubs" });
    expect(title(renamed)).toBe("Two of Clubs");
    const own = updateCardAppearance(renamed, id, (appearance) => ({
      ...appearance,
      front: { ...appearance.front, title: "II" },
    }));
    expect(title(updatePiece(own, id, { name: "Deuce" }))).toBe("II");
  });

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

  it("converts whole columns and reports values that cannot be read", () => {
    let project = addPiece(createDefaultProject(), "card", "Second card");
    project = addAttribute(project, "card", "Score", "string");
    const id = project.componentDefinitions
      .find((piece) => piece.id === "card")!
      .attributes.find((attribute) => attribute.name === "Score")!.id;
    project = setAttributeValue(project, "card", id, "7");
    project = setAttributeValue(project, "second-card", id, "yes");
    const changed = convertAttributeType(project, "card", id, "number");
    expect(changed.skipped).toBe(1);
    expect(
      changed.project.componentDefinitions
        .find((piece) => piece.id === "card")
        ?.attributes.find((attribute) => attribute.id === id)?.defaultValue,
    ).toBe(7);
    expect(
      changed.project.componentDefinitions
        .find((piece) => piece.id === "second-card")
        ?.attributes.find((attribute) => attribute.id === id)?.defaultValue,
    ).toBe(0);
    const text = convertAttributeType(changed.project, "card", id, "string");
    expect(text.skipped).toBe(0);
    expect(
      text.project.componentDefinitions
        .find((piece) => piece.id === "second-card")
        ?.attributes.find((attribute) => attribute.id === id)?.defaultValue,
    ).toBe("0");

    let flags = addAttribute(createDefaultProject(), "card", "Flag", "string");
    const flagId = flags.componentDefinitions
      .find((piece) => piece.id === "card")!
      .attributes.find((attribute) => attribute.name === "Flag")!.id;
    flags = setAttributeValue(flags, "card", flagId, "yes");
    const boolean = convertAttributeType(flags, "card", flagId, "boolean");
    expect(boolean.skipped).toBe(0);
    expect(
      boolean.project.componentDefinitions
        .find((piece) => piece.id === "card")!
        .attributes.find((attribute) => attribute.id === flagId)?.defaultValue,
    ).toBe(true);
    const asText = convertAttributeType(boolean.project, "card", flagId, "string");
    expect(
      asText.project.componentDefinitions
        .find((piece) => piece.id === "card")!
        .attributes.find((attribute) => attribute.id === flagId)?.defaultValue,
    ).toBe("yes");
  });

  it("converts values printed on card faces with the column", () => {
    let project = addAttribute(createDefaultProject(), "card", "Score", "string");
    const id = project.componentDefinitions
      .find((piece) => piece.id === "card")!
      .attributes.find((attribute) => attribute.name === "Score")!.id;
    project = updateCardAppearance(project, "card", (appearance) => ({
      ...appearance,
      front: {
        ...appearance.front,
        fields: { ...appearance.front.fields, [id]: "7" },
      },
    }));
    const changed = convertAttributeType(project, "card", id, "number");
    expect(changed.skipped).toBe(0);
    const appearance = changed.project.componentDefinitions.find(
      (piece) => piece.id === "card",
    )?.appearance;
    expect(appearance?.kind === "card" ? appearance.front.fields[id] : undefined).toBe(7);
  });

  it("converts valueStyles keys and counts keys that cannot be converted", () => {
    let project = addAttribute(createDefaultProject(), "card", "Flag", "string");
    const id = project.componentDefinitions
      .find((piece) => piece.id === "card")!
      .attributes.find((attribute) => attribute.name === "Flag")!.id;
    project = {
      ...project,
      cardLayouts: project.cardLayouts!.map((layout) => ({
        ...layout,
        valueStyles: {
          ...layout.valueStyles,
          [id]: {
            yes: { text: "yes" },
            true: { text: "true" },
            bad: { text: "bad" },
          },
        },
      })),
    };
    const changed = convertAttributeType(project, "card", id, "boolean");
    expect(changed.skipped).toBe(1);
    const styles = changed.project.cardLayouts?.[0]?.valueStyles?.[id];
    expect(Object.keys(styles ?? {})).toEqual(["true"]);
    expect(styles?.true).toEqual({ text: "true" });
  });

  it("converts values held by placed pieces as well as definitions", () => {
    const project = createDefaultProject();
    const withOverride = {
      ...project,
      layouts: project.layouts.map((layout) => ({
        ...layout,
        components: layout.components.map((component) =>
          component.definitionId === "card"
            ? {
                ...component,
                attributes: [
                  {
                    id: "override",
                    definitionId: "rank",
                    name: "Rank",
                    type: "number" as const,
                    value: 7,
                  },
                ],
              }
            : component,
        ),
      })),
    };
    const changed = convertAttributeType(withOverride, "card", "rank", "string");
    const instance = changed.project.layouts[0]?.components.find(
      (component) => component.definitionId === "card",
    );
    expect(instance?.attributes[0]).toMatchObject({ type: "string", value: "7" });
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

  it("joins states by name across several pieces", () => {
    let project = duplicatePiece(createDefaultProject(), "token");
    project = updatePiece(project, "token", {
      states: [
        { id: "shared", name: "Shared", side: "front" },
        { id: "first-only", name: "First only", side: "front" },
      ],
    });
    const copyId = project.componentDefinitions.at(-1)!.id;
    project = updatePiece(project, copyId, {
      states: [
        { id: "shared", name: "Shared", side: "back" },
        { id: "second-only", name: "Second only", side: "front" },
      ],
    });
    const ids = ["token", copyId];
    const renamed = renamePieceState(project, ids, "First only", "Renamed");
    expect(
      renamed.componentDefinitions
        .find((piece) => piece.id === "token")
        ?.states.map((state) => state.name),
    ).toContain("Renamed");
    expect(
      renamed.componentDefinitions
        .find((piece) => piece.id === copyId)
        ?.states.some((state) => state.name === "First only"),
    ).toBe(false);
    const sided = setPieceStateSide(project, ids, "Shared", "back");
    expect(
      sided.componentDefinitions
        .filter((piece) => ids.includes(piece.id))
        .every((piece) => piece.states.find((state) => state.name === "Shared")?.side === "back"),
    ).toBe(true);
    const removed = removePieceState(project, ids, "Shared");
    expect(
      removed.componentDefinitions
        .filter((piece) => ids.includes(piece.id))
        .every((piece) => piece.states.every((state) => state.name !== "Shared")),
    ).toBe(true);
    const given = givePieceStateToAll(project, ids, "Given only", "back");
    expect(
      given.componentDefinitions
        .filter((piece) => ids.includes(piece.id))
        .every((piece) =>
          piece.states.some((state) => state.name === "Given only" && state.side === "back"),
        ),
    ).toBe(true);
  });
});
