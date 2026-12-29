import { initializeGame } from "@web-bg/engine";
import type { ComponentInstance, LayoutDefinition } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import {
  addComponentToLayout,
  firstEmptyGridCell,
  moveComponentInLayout,
  removeComponentFromLayout,
  updateLayoutComponent,
} from "../src/layoutDraft.js";
import { updateLayout } from "../src/layoutEdits.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

function clone<T>(value: T): T {
  return structuredClone(value);
}

function base(): LayoutDefinition {
  return createDefaultProject().layouts[0]!;
}

function component(layout: LayoutDefinition, id: string): ComponentInstance {
  return layout.components.find((item) => item.id === id)!;
}

function zone(layout: LayoutDefinition, id: string) {
  return layout.zones.find((item) => item.id === id)!;
}

function memberships(layout: LayoutDefinition, id: string): string[] {
  return layout.zones.flatMap((item) =>
    item.componentIds.filter((member) => member === id).map(() => item.id),
  );
}

describe("layout draft helpers", () => {
  it("moves atomically, normalizes same-zone membership, and detaches inputs", () => {
    const input = base();
    const before = clone(input);
    const same = moveComponentInLayout(input, "card", "hand");
    expect(memberships(same, "card")).toEqual(["hand"]);
    expect(same.components).not.toBe(input.components);
    expect(same.zones[0]!.componentIds).not.toBe(input.zones[0]!.componentIds);
    expect(input).toEqual(before);

    const duplicate = clone(input);
    zone(duplicate, "hand").componentIds.push("card", "card");
    const normalized = moveComponentInLayout(duplicate, "card", "hand");
    expect(memberships(normalized, "card")).toEqual(["hand"]);
    expect(zone(duplicate, "hand").componentIds).toHaveLength(3);

    const moved = moveComponentInLayout(input, "token", "pool");
    expect(memberships(moved, "token")).toEqual(["pool"]);
    expect(component(moved, "token").zoneId).toBe("pool");
    expect(component(moved, "token").definitionId).toBe("token");
    component(moved, "board").childZoneIds.push("detached");
    expect(component(input, "board").childZoneIds).toEqual(["board-pool"]);
  });

  it("adds and removes both instance records without retaining input data", () => {
    const input = base();
    const instance = { ...clone(component(input, "token")), id: "token-extra", zoneId: "pool", position: 1 };
    const inputBefore = clone(input);
    const instanceBefore = clone(instance);
    const added = addComponentToLayout(input, instance);
    expect(component(added, "token-extra")).toEqual(instance);
    expect(component(added, "token-extra")).not.toBe(instance);
    expect(zone(added, "pool").componentIds).toEqual(["board", "token-extra"]);
    expect(input).toEqual(inputBefore);
    expect(instance).toEqual(instanceBefore);

    const removed = removeComponentFromLayout(added, "token-extra");
    expect(removed.components.some((item) => item.id === "token-extra")).toBe(false);
    expect(memberships(removed, "token-extra")).toEqual([]);
    expect(added.components.some((item) => item.id === "token-extra")).toBe(true);
  });

  it("patches nested values and identity safely, including atomic zone changes", () => {
    const input = base();
    const before = clone(input);
    const patch: Partial<Omit<ComponentInstance, "id" | "definitionId">> = {
      position: 3,
      cell: { row: 2, column: 4 },
      owner: "s2",
      state: "ready",
      attributes: [{ id: "rank", definitionId: "rank", name: "Rank", type: "number", value: 7 }],
      childZoneIds: ["board-pool"],
    };
    const patchBefore = clone(patch);
    const updated = updateLayoutComponent(input, "card", patch);
    const card = component(updated, "card");
    expect(card).toMatchObject({ id: "card", definitionId: "card", position: 3, owner: "s2", state: "ready" });
    expect(card.cell).not.toBe(patch.cell);
    expect(card.attributes).not.toBe(patch.attributes);
    expect(card.childZoneIds).not.toBe(patch.childZoneIds);
    expect(patch).toEqual(patchBefore);
    patch.cell!.row = 9;
    patch.attributes![0]!.value = 8;
    patch.childZoneIds!.push("changed");
    expect(card.cell).toEqual({ row: 2, column: 4 });
    expect(card.attributes[0]!.value).toBe(7);
    expect(card.childZoneIds).toEqual(["board-pool"]);
    expect(input).toEqual(before);
    expect(() => updateLayoutComponent(input, "card", { id: "other" } as never)).toThrow();
    expect(() => updateLayoutComponent(input, "card", { definitionId: "other" } as never)).toThrow();

    const moved = updateLayoutComponent(input, "token", { zoneId: "pool", position: 4 });
    expect(memberships(moved, "token")).toEqual(["pool"]);
    expect(component(moved, "token").position).toBe(4);

    const sameZone = clone(input);
    zone(sameZone, "hand").componentIds.push("card", "card");
    const normalizedPatch = updateLayoutComponent(sameZone, "card", { zoneId: "hand" });
    expect(memberships(normalizedPatch, "card")).toEqual(["hand"]);
    expect(zone(sameZone, "hand").componentIds).toHaveLength(3);
    const missingZone = clone(input);
    component(missingZone, "card").zoneId = "missing";
    expect(() => updateLayoutComponent(missingZone, "card", { zoneId: "missing" })).toThrow();
  });

  it("rejects missing or ambiguous targets and duplicate add IDs", () => {
    const input = base();
    expect(() => moveComponentInLayout(input, "missing", "stack")).toThrow();
    expect(() => moveComponentInLayout(input, "card", "missing")).toThrow();
    expect(() => removeComponentFromLayout(input, "missing")).toThrow();
    expect(() => updateLayoutComponent(input, "missing", {})).toThrow();
    expect(() => addComponentToLayout(input, { ...clone(component(input, "token")), id: "new-token", zoneId: "missing" })).toThrow();

    const duplicateComponent = clone(input);
    duplicateComponent.components.push(clone(component(duplicateComponent, "card")));
    expect(() => moveComponentInLayout(duplicateComponent, "card", "stack")).toThrow();
    expect(() => removeComponentFromLayout(duplicateComponent, "card")).toThrow();
    expect(() => updateLayoutComponent(duplicateComponent, "card", {})).toThrow();

    const duplicateZone = clone(input);
    duplicateZone.zones.push(clone(zone(duplicateZone, "stack")));
    expect(() => moveComponentInLayout(duplicateZone, "card", "pool")).toThrow();
    expect(() => addComponentToLayout(duplicateZone, { ...clone(component(input, "token")), id: "new-token", zoneId: "stack" })).toThrow();
    expect(() => addComponentToLayout(input, clone(component(input, "card")))).toThrow();
    const listed = clone(input);
    zone(listed, "pool").componentIds.push("new-token");
    expect(() => addComponentToLayout(listed, { ...clone(component(input, "token")), id: "new-token", zoneId: "pool" })).toThrow();
  });

  it("rejects preexisting inconsistent membership records", () => {
    const unknown = base();
    zone(unknown, "stack").componentIds.push("ghost");
    expect(() => addComponentToLayout(unknown, { ...clone(component(unknown, "token")), id: "new-token", zoneId: "pool" })).toThrow();

    const mismatch = base();
    zone(mismatch, "stack").componentIds.push("card");
    expect(() => updateLayoutComponent(mismatch, "card", { position: 1 })).toThrow();
    expect(() => moveComponentInLayout(mismatch, "die", "pool")).toThrow();
  });

  it("finds row-major grid cells with stable width and exclusion", () => {
    const input = base();
    expect(firstEmptyGridCell(input, "grid")).toEqual({ row: 1, column: 0 });
    expect(firstEmptyGridCell(input, "grid", "die")).toEqual({ row: 0, column: 0 });

    const second = clone(component(input, "die"));
    second.id = "die-2";
    second.cell = { row: 0, column: 1 };
    const third = clone(component(input, "die"));
    third.id = "die-3";
    third.cell = { row: 1, column: 0 };
    input.components.push(second, third);
    zone(input, "grid").componentIds.push("die-2", "die-3");
    expect(firstEmptyGridCell(input, "grid")).toEqual({ row: 1, column: 1 });
    expect(firstEmptyGridCell(input, "grid", "die-2")).toEqual({ row: 0, column: 1 });

    const empty = base();
    zone(empty, "grid").componentIds = [];
    component(empty, "die").zoneId = "stack";
    zone(empty, "stack").componentIds.push("die");
    expect(firstEmptyGridCell(empty, "grid")).toEqual({ row: 0, column: 0 });
    const before = clone(input);
    expect(() => firstEmptyGridCell(input, "missing")).toThrow();
    const duplicate = clone(input);
    duplicate.zones.push(clone(zone(duplicate, "grid")));
    expect(() => firstEmptyGridCell(duplicate, "grid")).toThrow();
    expect(input).toEqual(before);
  });

  it("integrates valid drafts with engine initialization and preserves rejected drafts", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const input = clone(project.layouts[0]!);
    const added = addComponentToLayout(input, {
      ...clone(component(input, "token")), id: "token-extra", zoneId: "pool", position: 1,
    });
    const moved = updateLayoutComponent(added, "token", { zoneId: "pool", position: 2 });
    const updated = updateLayout(project, input.id, moved, seats);
    const { state } = initializeGame(updated, input.id, seats, 0);
    expect(state.components.find((item) => item.id === "token-extra")?.zoneId).toBe("pool");
    expect(state.components.find((item) => item.id === "token")?.zoneId).toBe("pool");

    const draft = updateLayoutComponent(added, "card", { owner: null });
    const projectBefore = clone(project);
    const draftBefore = clone(draft);
    expect(() => updateLayout(project, draft.id, draft, seats)).toThrow();
    expect(project).toEqual(projectBefore);
    expect(draft).toEqual(draftBefore);
  });
});
