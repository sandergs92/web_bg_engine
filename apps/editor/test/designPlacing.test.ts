import { describe, expect, it } from "vitest";

import { movePlaced, placePiece, removePlaced } from "../src/design/edits/placing.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

describe("starting-piece placement edits", () => {
  it("places, moves, and removes a copy with atomic zone membership", () => {
    const project = createDefaultProject();
    const layout = project.layouts[0]!;
    const placed = placePiece(layout, "token", "stack", null, "s1");
    const instance = placed.components.at(-1)!;
    expect(instance).toMatchObject({
      definitionId: "token",
      zoneId: "stack",
      owner: "s1",
    });
    expect(placed.zones.find((zone) => zone.id === "stack")?.componentIds).toContain(instance.id);
    const moved = movePlaced(placed, instance.id, "pool");
    expect(moved.components.find((piece) => piece.id === instance.id)?.zoneId).toBe("pool");
    expect(moved.zones.find((zone) => zone.id === "stack")?.componentIds).not.toContain(
      instance.id,
    );
    const removed = removePlaced(moved, instance.id);
    expect(removed.components.some((piece) => piece.id === instance.id)).toBe(false);
  });
});
