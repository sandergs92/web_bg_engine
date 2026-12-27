import { describe, expect, it } from "vitest";

import {
  addZone,
  deleteZone,
  duplicateZone,
  setBorders,
  setZoneGrid,
  setZoneShape,
  updateZone,
} from "../src/design/edits/zones.js";
import { moveComponentInLayout } from "../src/layoutDraft.js";
import { createDefaultProject } from "../src/project.js";

const rectangle = { kind: "rectangle", x: 0, y: 0, width: 50, height: 50 } as const;

describe("zone edits", () => {
  it("adds and updates a zone in every layout", () => {
    const project = createDefaultProject();
    project.layouts.push(structuredClone(project.layouts[0]!));
    project.layouts[1]!.id = "second";
    const next = addZone(project, "pool", "Draw pile", rectangle);
    expect(next.zoneDefinitions.at(-1)?.id).toBe("draw-pile");
    const second = addZone(next, "pool", "Draw pile", rectangle);
    expect(second.zoneDefinitions.at(-1)?.id).toBe("draw-pile-2");
    expect(
      next.layouts.every((layout) =>
        layout.zones.some((zone) => zone.definitionId === "draw-pile"),
      ),
    ).toBe(true);
    const updated = updateZone(next, "draw-pile", { name: "Draw pile" });
    expect(updated.zoneDefinitions.find((zone) => zone.id === "draw-pile")?.name).toBe("Draw pile");
  });

  it("changes grids and shapes and validates free shapes", () => {
    const project = createDefaultProject();
    const withGridZone = addZone(project, "grid", "Cells", rectangle);
    expect(withGridZone.zoneDefinitions.at(-1)?.grid).toEqual({ rows: 3, columns: 3 });
    const grid = setZoneGrid(project, "grid", { rows: 2, columns: 3 });
    expect(grid.zoneDefinitions.find((zone) => zone.id === "grid")?.grid).toEqual({
      rows: 2,
      columns: 3,
    });
    expect(() =>
      setZoneShape(project, "grid", {
        kind: "polygon",
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      }),
    ).toThrow(/three points/);
  });

  it("duplicates and deletes zones while removing their placed pieces", () => {
    const project = createDefaultProject();
    const duplicate = duplicateZone(project, "pool");
    expect(duplicate.zoneDefinitions.some((zone) => zone.id === "pool-copy")).toBe(true);
    expect(
      duplicate.layouts.every((layout) =>
        layout.zones.some((zone) => zone.definitionId === "pool-copy"),
      ),
    ).toBe(true);
    const deleted = deleteZone(duplicate, "pool");
    expect(deleted.zoneDefinitions.some((zone) => zone.id === "pool")).toBe(false);
    expect(
      deleted.layouts.every((layout) =>
        layout.components.every((piece) => piece.definitionId !== "board"),
      ),
    ).toBe(true);
  });

  it("does not remove same-named copies from other layouts", () => {
    const project = createDefaultProject();
    const second = moveComponentInLayout(structuredClone(project.layouts[0]!), "board", "stack");
    project.layouts.push({ ...second, id: "second-layout" });
    const deleted = deleteZone(project, "pool");
    expect(deleted.layouts[0]?.components.some((piece) => piece.id === "board")).toBe(false);
    expect(deleted.layouts[1]?.components.some((piece) => piece.id === "board")).toBe(true);
  });

  it("sets ordinary borders and retains derived links", () => {
    const project = createDefaultProject();
    const next = setBorders(project, "pool", ["stack", "hand"]);
    const zone = next.zoneDefinitions.find((candidate) => candidate.id === "pool")!;
    expect(zone.adjacency.filter((link) => link.kind === "zone")).toHaveLength(2);
    expect(zone.adjacency.some((link) => link.kind === "derived")).toBe(false);
    expect(
      next.zoneDefinitions.find((candidate) => candidate.id === "stack")?.adjacency,
    ).toContainEqual(expect.objectContaining({ targetZoneId: "pool" }));
    const removed = setBorders(next, "pool", ["stack"]);
    expect(
      removed.zoneDefinitions.find((candidate) => candidate.id === "hand")?.adjacency,
    ).not.toContainEqual(expect.objectContaining({ targetZoneId: "pool" }));
  });
});
