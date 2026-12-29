import { initializeGame } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import {
  duplicateSelection,
  pieceDisplayName,
  selectionName,
  zoneDisplayName,
} from "../src/design/tree/actions.js";
import { validSelection } from "../src/design/selection.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

describe("Design tree actions", () => {
  it("selects the new zone and card face after duplication", () => {
    const project = createDefaultProject();
    const zone = duplicateSelection(project, { kind: "zone", id: "pool" }, "layout-default");
    expect(validSelection(zone.project, zone.selection)).toEqual(zone.selection);
    expect(zone.project.zoneDefinitions).toHaveLength(project.zoneDefinitions.length + 1);

    const face = duplicateSelection(
      project,
      { kind: "cardFace", id: "card-layout-standard" },
      "layout-default",
    );
    expect(validSelection(face.project, face.selection)).toEqual(face.selection);
    const copied = face.project.cardLayouts?.at(-1);
    expect(copied?.regions).toHaveLength(project.cardLayouts?.[0]?.regions.length ?? 0);
    expect(new Set(copied?.regions.map((region) => region.id)).size).toBe(copied?.regions.length);
  });

  it("keeps typed names even when they equal stable IDs", () => {
    const base = createDefaultProject();
    const project = {
      ...base,
      componentDefinitions: [
        {
          ...base.componentDefinitions.find((piece) => piece.type === "token")!,
          id: "gold",
          name: "gold",
        },
      ],
      zoneDefinitions: [{ ...base.zoneDefinitions[0]!, id: "gold", name: "gold" }],
      layouts: [{ ...base.layouts[0]!, id: "gold", name: "gold" }],
      cardLayouts: [{ ...base.cardLayouts![0]!, id: "gold", name: "gold" }],
    };
    expect(pieceDisplayName(project, "gold")).toBe("gold");
    expect(zoneDisplayName(project, "gold")).toBe("gold");
    expect(selectionName(project, { kind: "layout", id: "gold" })).toBe("gold");
    expect(selectionName(project, { kind: "cardFace", id: "gold" })).toBe("gold");
  });

  it("uses numbered fallbacks only for empty names", () => {
    const base = createDefaultProject();
    const token = base.componentDefinitions.find((piece) => piece.type === "token")!;
    const project = {
      ...base,
      componentDefinitions: [
        { ...token, id: "first", name: "" },
        { ...token, id: "second", name: "   " },
      ],
    };
    expect(pieceDisplayName(project, "first")).toBe("Token 1");
    expect(pieceDisplayName(project, "second")).toBe("Token 2");
  });

  it("duplicates a placed piece without changing the source project", () => {
    const project = createDefaultProject();
    const before = structuredClone(project);
    const result = duplicateSelection(project, { kind: "placed", id: "token" }, "layout-default");
    expect(project).toEqual(before);
    expect(validSelection(result.project, result.selection)).toEqual(result.selection);
    expect(
      initializeGame(result.project, "layout-default", createDefaultSeats(), 42).state.components
        .length,
    ).toBeGreaterThan(
      initializeGame(project, "layout-default", createDefaultSeats(), 42).state.components.length,
    );
  });
});
