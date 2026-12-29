import { initializeGame } from "@web-bg/engine";
import type { LayoutDefinition } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDroppedInstance, moveDroppedComponent } from "../src/designDnd.js";
import { updateLayout } from "../src/layoutEdits.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

const clone = <T,>(value: T): T => structuredClone(value);
const component = (layout: LayoutDefinition, id: string) =>
  layout.components.find((item) => item.id === id)!;
const zone = (layout: LayoutDefinition, id: string) =>
  layout.zones.find((item) => item.id === id)!;

describe("design drop model", () => {
  it("creates detached definition drops with deterministic placement and owner defaults", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const projectBefore = clone(project);
    const seatsBefore = clone(seats);
    const dropped = createDroppedInstance(project, "layout-default", "token", "grid", seats);
    expect(dropped.instance).toMatchObject({
      id: "token-instance-1", definitionId: "token", zoneId: "grid", position: 1,
      cell: { row: 1, column: 0 }, state: null, owner: null, attributes: [], childZoneIds: [],
    });
    expect(zone(dropped.layout, "grid").componentIds).toEqual(["die", "token-instance-1"]);
    expect(dropped.layout).not.toBe(project.layouts[0]);
    expect(component(dropped.layout, "board").childZoneIds)
      .not.toBe(component(project.layouts[0]!, "board").childZoneIds);
    expect(component(dropped.layout, "token-instance-1")).not.toBe(dropped.instance);

    const pool = createDroppedInstance(project, "layout-default", "card", "pool", seats);
    expect(pool.instance).toMatchObject({ position: 1, cell: null, owner: null });
    const hand = createDroppedInstance(project, "layout-default", "token", "hand", seats);
    expect(hand.instance).toMatchObject({ position: 1, cell: null, owner: "s1" });
    expect(() => createDroppedInstance(project, "layout-default", "token", "hand", [])).toThrow(/seat/);
    expect(() => createDroppedInstance(project, "layout-default", "token", "pool", [])).not.toThrow();

    const updated = updateLayout(project, "layout-default", dropped.layout, seats);
    expect(() => initializeGame(updated, "layout-default", seats, 0)).not.toThrow();
    expect(project).toEqual(projectBefore);
    expect(seats).toEqual(seatsBefore);
  });

  it("uses IDs across layouts and moves existing components with append and owner rules", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const second = clone(project.layouts[0]!);
    second.id = "layout-second";
    component(second, "token").id = "token-instance-1";
    zone(second, "board-pool").componentIds = ["token-instance-1"];
    project.layouts.push(second);
    expect(createDroppedInstance(project, "layout-default", "token", "pool", seats).instance.id)
      .toBe("token-instance-2");

    const before = clone(project);
    const moved = moveDroppedComponent(project, "layout-default", "token", "pool", seats);
    expect(moved).not.toBe(project.layouts[0]);
    expect(component(moved, "token")).toMatchObject({ zoneId: "pool", position: 1, cell: null, owner: null });
    expect(zone(moved, "pool").componentIds).toEqual(["board", "token"]);
    expect(component(moveDroppedComponent(project, "layout-default", "card", "stack", []), "card").owner)
      .toBe("s1");
    const owned = moveDroppedComponent(project, "layout-default", "token", "hand", seats);
    expect(component(owned, "token")).toMatchObject({ position: 1, owner: "s1" });
    expect(() => moveDroppedComponent(project, "layout-default", "token", "hand", [])).toThrow(/seat/);

    const gridProject = createDefaultProject();
    const gridLayout = gridProject.layouts[0]!;
    const target = clone(zone(gridLayout, "grid"));
    target.id = "grid-2";
    target.componentIds = [];
    gridLayout.zones.push(target);
    const gridBefore = clone(gridProject);
    const gridMoved = moveDroppedComponent(gridProject, "layout-default", "die", "grid-2", seats);
    expect(component(gridMoved, "die")).toMatchObject({ zoneId: "grid-2", position: 0, cell: { row: 0, column: 0 } });
    expect(gridProject).toEqual(gridBefore);
    expect(project).toEqual(before);
  });

  it("rejects missing and ambiguous layout, definition, component, and zone targets", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    for (const run of [
      () => createDroppedInstance(project, "missing", "token", "pool", seats),
      () => createDroppedInstance(project, "layout-default", "missing", "pool", seats),
      () => createDroppedInstance(project, "layout-default", "token", "missing", seats),
      () => moveDroppedComponent(project, "layout-default", "missing", "pool", seats),
    ]) expect(run).toThrow();

    const duplicateLayout = clone(project);
    duplicateLayout.layouts.push(clone(duplicateLayout.layouts[0]!));
    expect(() => createDroppedInstance(duplicateLayout, "layout-default", "token", "pool", seats)).toThrow();
    const duplicateDefinition = clone(project);
    duplicateDefinition.componentDefinitions.push(clone(duplicateDefinition.componentDefinitions[1]!));
    expect(() => createDroppedInstance(duplicateDefinition, "layout-default", "card", "pool", seats)).toThrow();
    const duplicateComponent = clone(project);
    duplicateComponent.layouts[0]!.components.push(clone(component(duplicateComponent.layouts[0]!, "card")));
    expect(() => moveDroppedComponent(duplicateComponent, "layout-default", "card", "pool", seats)).toThrow();
    const duplicateZone = clone(project);
    duplicateZone.layouts[0]!.zones.push(clone(zone(duplicateZone.layouts[0]!, "pool")));
    expect(() => createDroppedInstance(duplicateZone, "layout-default", "token", "pool", seats)).toThrow();
    const duplicateZoneDefinition = clone(project);
    duplicateZoneDefinition.zoneDefinitions.push(clone(duplicateZoneDefinition.zoneDefinitions[0]!));
    expect(() => createDroppedInstance(duplicateZoneDefinition, "layout-default", "token", "pool", seats)).toThrow();
    const missingZoneDefinition = clone(project);
    missingZoneDefinition.zoneDefinitions = missingZoneDefinition.zoneDefinitions.filter((item) => item.id !== "pool");
    expect(() => createDroppedInstance(missingZoneDefinition, "layout-default", "token", "pool", seats)).toThrow();
  });

  it("rejects same-zone no-op moves without mutating the project", () => {
    const project = createDefaultProject();
    const before = clone(project);
    expect(() => moveDroppedComponent(project, "layout-default", "die", "grid", createDefaultSeats()))
      .toThrow(/already in zone/);
    expect(project).toEqual(before);
  });
});
