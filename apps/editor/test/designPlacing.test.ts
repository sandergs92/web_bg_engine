import { describe, expect, it } from "vitest";

import { movePlaced, placePiece, removePlaced } from "../src/design/edits/placing.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

describe("starting-piece placement edits", () => {
  it("uses a free definition ID first, then copy IDs without changing existing pieces", () => {
    const layout = createDefaultProject().layouts[0]!;
    const first = placePiece(layout, "new-token", "stack");
    const second = placePiece(first, "new-token", "stack");
    const third = placePiece(second, "new-token", "stack");
    expect(first.components.at(-1)?.id).toBe("new-token");
    expect(second.components.at(-1)?.id).toBe("new-token-copy");
    expect(third.components.at(-1)?.id).toBe("new-token-copy-2");
    expect(third.components.slice(-3).map((piece) => piece.id)).toEqual([
      "new-token",
      "new-token-copy",
      "new-token-copy-2",
    ]);
  });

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
