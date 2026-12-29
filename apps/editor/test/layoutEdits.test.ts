import { initializeGame } from "@web-bg/engine";
import type { ComponentInstance, LayoutDefinition, Project, ZoneInstance } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { nextComponentInstanceId, updateLayout } from "../src/layoutEdits.js";

function clone<T>(value: T): T {
  return structuredClone(value);
}

function layout(project: Project, id = "layout-default"): LayoutDefinition {
  const value = project.layouts.find((candidate) => candidate.id === id);
  if (value === undefined) throw new Error(`Missing layout ${id}`);
  return value;
}

function component(value: LayoutDefinition, id: string): ComponentInstance {
  const found = value.components.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`Missing component ${id}`);
  return found;
}

function zone(value: LayoutDefinition, id: string): ZoneInstance {
  const found = value.zones.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`Missing zone ${id}`);
  return found;
}

function reject(project: Project, candidate: LayoutDefinition, id = "layout-default"): void {
  const before = clone(project);
  const candidateBefore = clone(candidate);
  expect(() => updateLayout(project, id, candidate, createDefaultSeats())).toThrow();
  expect(project).toEqual(before);
  expect(candidate).toEqual(candidateBefore);
}

function addSecondLayout(project: Project): void {
  const second = clone(layout(project));
  second.id = "layout-second";
  project.layouts.push(second);
}

describe("layout edits", () => {
  it("chooses the smallest deterministic instance ID across every layout", () => {
    const project = createDefaultProject();
    expect(nextComponentInstanceId(project, "card")).toBe("card-instance-1");
    addSecondLayout(project);
    const second = layout(project, "layout-second");
    second.components.push({ ...clone(component(second, "card")), id: "card-instance-1" });
    second.components.push({ ...clone(component(second, "card")), id: "card-instance-3" });
    expect(nextComponentInstanceId(project, "card")).toBe("card-instance-2");
    expect(nextComponentInstanceId(project, "card")).toBe("card-instance-2");
    expect(nextComponentInstanceId(project, "token")).toBe("token-instance-1");
  });

  it("replaces and initializes a full layout with valid edits and detached inputs", () => {
    const project = createDefaultProject();
    project.componentDefinitions.find((item) => item.id === "die")!.states.push({ id: "ready", name: "Ready" });
    const input = clone(layout(project));
    input.name = "Café 東京";
    const board = component(input, "board");
    board.zoneId = "stack";
    board.position = 2;
    zone(input, "pool").componentIds = zone(input, "pool").componentIds.filter((id) => id !== "board");
    zone(input, "stack").componentIds.push("board");
    const card = component(input, "card");
    card.owner = "s2";
    card.position = 1;
    card.attributes = [{ id: "rank", definitionId: "rank", name: "Rank", type: "number", value: 7 }];
    const die = component(input, "die");
    die.cell = { row: 2, column: 3 };
    die.state = "ready";
    const tokenSpace = clone(zone(input, "board-pool"));
    tokenSpace.id = "token-space";
    tokenSpace.componentIds = ["token"];
    input.zones.push(tokenSpace);
    zone(input, "board-pool").componentIds = [];
    component(input, "token").zoneId = "token-space";
    board.childZoneIds.push("token-space");
    const seats = createDefaultSeats();
    const projectBefore = clone(project);
    const seatsBefore = clone(seats);

    const updated = updateLayout(project, input.id, input, seats);
    expect(project).toEqual(projectBefore);
    expect(seats).toEqual(seatsBefore);
    expect(updated.layouts[0]).toEqual(input);
    expect(updated.layouts[0]).not.toBe(input);
    expect(updated.layouts[0]!.components[0]!.childZoneIds).not.toBe(input.components[0]!.childZoneIds);
    const { state } = initializeGame(updated, "layout-default", seats, 0);
    expect(state.components.find((item) => item.id === "board")?.zoneId).toBe("stack");
    expect(state.components.find((item) => item.id === "card")?.zoneId).toBe("hand::s2");
    expect(state.components.find((item) => item.id === "card")?.attributes.find((item) => item.id === "rank")?.value).toBe(7);
    expect(state.components.find((item) => item.id === "die")?.cell).toEqual({ row: 2, column: 3 });
    expect(state.components.find((item) => item.id === "die")?.state).toBe("ready");
    expect(state.zones.find((item) => item.id === "token-space")?.componentIds).toEqual(["token"]);

    input.name = "changed";
    input.components[0]!.childZoneIds.push("changed");
    expect(updated.layouts[0]!.name).toBe("Café 東京");
    expect(updated.layouts[0]!.components[0]!.childZoneIds).not.toContain("changed");
  });

  it("adds and removes instances when zone membership changes atomically", () => {
    const project = createDefaultProject();
    const input = clone(layout(project));
    const id = nextComponentInstanceId(project, "token");
    const added = clone(component(input, "token"));
    added.id = id;
    added.zoneId = "pool";
    added.position = 1;
    input.components.push(added);
    zone(input, "pool").componentIds.push(id);
    const updated = updateLayout(project, input.id, input, createDefaultSeats());
    expect(updated.layouts[0]!.components.some((item) => item.id === id)).toBe(true);
    expect(() => initializeGame(updated, "layout-default", createDefaultSeats(), 0)).not.toThrow();

    const removed = clone(layout(updated));
    removed.components = removed.components.filter((item) => item.id !== "token");
    zone(removed, "board-pool").componentIds = zone(removed, "board-pool").componentIds.filter((item) => item !== "token");
    const withoutToken = updateLayout(updated, removed.id, removed, createDefaultSeats());
    expect(withoutToken.layouts[0]!.components.some((item) => item.id === "token")).toBe(false);
    expect(() => initializeGame(withoutToken, "layout-default", createDefaultSeats(), 0)).not.toThrow();
  });

  it("requires one immutable target and array-shaped layout data", () => {
    const project = createDefaultProject();
    const input = clone(layout(project));
    expect(() => updateLayout(project, "missing", input, createDefaultSeats())).toThrow();
    reject(project, { ...input, id: "other" });
    for (const key of ["zones", "components", "setupScript"] as const) {
      const malformed = clone(input);
      Object.assign(malformed, { [key]: null });
      reject(project, malformed);
    }
    const duplicate = createDefaultProject();
    duplicate.layouts.push(clone(layout(duplicate)));
    const before = clone(duplicate);
    expect(() => updateLayout(duplicate, "layout-default", clone(layout(duplicate)), createDefaultSeats())).toThrow();
    expect(duplicate).toEqual(before);
  });

  it("lets the engine reject invalid placements and quantities without mutation", () => {
    const project = createDefaultProject();
    const cases: LayoutDefinition[] = [];
    const duplicate = clone(layout(project));
    zone(duplicate, "stack").componentIds.push("board");
    cases.push(duplicate);
    const missingZone = clone(layout(project));
    component(missingZone, "card").zoneId = "missing";
    cases.push(missingZone);
    const ambiguous = clone(layout(project));
    component(ambiguous, "card").owner = null;
    cases.push(ambiguous);
    const unknownOwner = clone(layout(project));
    component(unknownOwner, "card").owner = "missing";
    cases.push(unknownOwner);
    const unknownState = clone(layout(project));
    component(unknownState, "die").state = "missing";
    cases.push(unknownState);
    const unknownAttribute = clone(layout(project));
    component(unknownAttribute, "card").attributes = [{ id: "missing", definitionId: "missing", name: "Missing", type: "number", value: 1 }];
    cases.push(unknownAttribute);
    const brokenChild = clone(layout(project));
    component(brokenChild, "board").childZoneIds.push("pool");
    cases.push(brokenChild);
    const invalidCell = clone(layout(project));
    component(invalidCell, "die").cell = { row: -1, column: 0 };
    cases.push(invalidCell);
    for (const candidate of cases) reject(project, candidate);

    const quantity = createDefaultProject();
    quantity.componentDefinitions.find((item) => item.id === "token")!.quantity = 0;
    reject(quantity, clone(layout(quantity)));
  });

  it("validates only the selected layout, even when another layout is broken", () => {
    const project = createDefaultProject();
    addSecondLayout(project);
    component(layout(project, "layout-second"), "card").owner = "unknown";
    const valid = clone(layout(project));
    valid.name = "Valid selected layout";
    expect(() => updateLayout(project, valid.id, valid, createDefaultSeats())).not.toThrow();
    const invalid = clone(valid);
    component(invalid, "card").owner = null;
    reject(project, invalid);
  });
});
