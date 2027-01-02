import { initializeGame, validatePresentation } from "@web-bg/engine";
import type { Project, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { applyShapeChanges, moveOtherPlace, resizeOtherPlace } from "../src/design/table/draft.js";
import { layoutTable } from "../src/table/layout.js";
import { setOtherPlacesEnabled, updateOtherPlace } from "../src/design/edits/otherPlaces.js";
import { setZoneKind, setZoneTopVisible, setZoneVisibility } from "../src/design/edits/zones.js";
import { setPieceStateLook } from "../src/design/edits/pieces.js";
import { presentationSnapshot, stripPresentation } from "./helpers.js";

function game(project: Project): ReturnType<typeof initializeGame>["state"] {
  const seats: Seat[] = createDefaultSeats(3);
  return structuredClone(initializeGame(project, project.layouts[0]!.id, seats, 42).state);
}

function withTown(project: Project): Project {
  const town = {
    id: "town",
    name: "Town",
    type: "row" as const,
    shape: { kind: "rectangle" as const, x: 40, y: 100, width: 200, height: 80 },
    host: { kind: "table" as const },
    perSeat: true,
    roleGranted: null,
    visibility: "public" as const,
    owner: null,
    adjacency: [],
  };
  project.zoneDefinitions.push(town);
  project.layouts[0]!.zones.push({
    id: "town",
    definitionId: "town",
    seatId: null,
    componentIds: [],
  });
  return project;
}

describe("other players' zones, piles and looks in Design", () => {
  it("creates, moves, resizes and validates ghost rectangles", () => {
    let project = withTown(createDefaultProject());
    project = setOtherPlacesEnabled(project, "town", true, 3);
    const town = project.zoneDefinitions.find((zone) => zone.id === "town")!;
    expect(town.otherPlaces).toHaveLength(2);
    expect(town.otherPlaces?.[0]?.width).toBe(100);
    expect(town.otherPlaces?.[0]?.height).toBe(40);
    expect(town.otherPlaces?.[0]?.y).toBe(56);

    const state = game(project);
    const layout = layoutTable(state, {
      viewer: null,
      view: null,
      play: false,
      seat: "s1",
      includeTable: true,
    });
    const ghost = layout.zones.find((zone) => zone.zoneId === "town::s2")!;
    expect(ghost.ghost?.index).toBe(0);
    expect(ghost.label).toBe("Next player");
    const moved = moveOtherPlace(
      project,
      layout,
      ghost,
      { x: 10, y: 5 },
      {
        step: { width: 1, height: 1 },
        scale: 1,
        snap: false,
      },
    );
    project = applyShapeChanges(project, moved.changes);
    expect(project.zoneDefinitions.find((zone) => zone.id === "town")?.otherPlaces?.[0]?.x).toBe(
      50,
    );
    expect(project.zoneDefinitions.find((zone) => zone.id === "town")?.shape).toEqual(town.shape);

    const resized = resizeOtherPlace(
      project,
      layout,
      ghost,
      "right",
      { x: 20, y: 0 },
      {
        step: { width: 1, height: 1 },
        scale: 1,
        snap: false,
      },
    );
    project = applyShapeChanges(project, resized.changes);
    expect(
      project.zoneDefinitions.find((zone) => zone.id === "town")?.otherPlaces?.[0]?.width,
    ).toBe(120);
    project = updateOtherPlace(project, "town", 0, { x: 45 });
    expect(project.zoneDefinitions.find((zone) => zone.id === "town")?.otherPlaces?.[0]?.x).toBe(
      45,
    );
    expect(() => updateOtherPlace(project, "town", 0, { x: -1 })).toThrow(/outside the table/);
  });

  it("strips and snapshots the new presentation fields", () => {
    let project = withTown(createDefaultProject());
    project = setOtherPlacesEnabled(project, "town", true, 3);
    const town = project.zoneDefinitions.find((zone) => zone.id === "town")!;
    town.stackEqual = true;
    const card = project.componentDefinitions.find((definition) => definition.id === "card")!;
    card.states = [{ id: "faded", name: "Faded", side: "front", look: "faded" }];
    const stripped = stripPresentation(project);
    expect(
      stripped.zoneDefinitions.find((zone) => zone.id === "town")?.otherPlaces,
    ).toBeUndefined();
    expect(stripped.zoneDefinitions.find((zone) => zone.id === "town")?.stackEqual).toBeUndefined();
    expect(
      stripped.componentDefinitions.find((piece) => piece.id === "card")?.states[0]?.look,
    ).toBeUndefined();
    const snapshot = presentationSnapshot(project) as {
      zones: Array<{ id: string; otherPlaces?: unknown; stackEqual?: unknown }>;
      components: Array<{ id: string; states: Array<{ look?: unknown }> }>;
    };
    expect(snapshot.zones.find((zone) => zone.id === "town")?.otherPlaces).toHaveLength(2);
    expect(snapshot.zones.find((zone) => zone.id === "town")?.stackEqual).toBe(true);
    expect(snapshot.components.find((piece) => piece.id === "card")?.states[0]?.look).toBe("faded");
  });

  it("strips an open top when a pile becomes public or changes kind", () => {
    expect(() => setZoneTopVisible(createDefaultProject(), "stack", true)).toThrow(/already sees/);
    let project = setZoneVisibility(createDefaultProject(), "stack", "owner-only");
    project = setZoneTopVisible(project, "stack", true);
    expect(project.zoneDefinitions.find((zone) => zone.id === "stack")?.topVisible).toBe(true);
    project = setZoneVisibility(project, "stack", "public");
    expect(project.zoneDefinitions.find((zone) => zone.id === "stack")?.topVisible).toBeUndefined();
    project = setZoneVisibility(project, "stack", "owner-only");
    project = setZoneTopVisible(project, "stack", true);
    project = setZoneKind(project, "stack", "pool", createDefaultSeats(2));
    expect(project.zoneDefinitions.find((zone) => zone.id === "stack")?.topVisible).toBeUndefined();
  });

  it("edits state looks without changing the project validation contract", () => {
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((definition) => definition.id === "card")!;
    card.states = [{ id: "turned", name: "Turned", side: "front", look: "turned" }];
    const next = setPieceStateLook(project, ["card"], "Turned", "faded");
    expect(
      next.componentDefinitions.find((definition) => definition.id === "card")?.states[0]?.look,
    ).toBe("faded");
    expect(() => validatePresentation(next)).not.toThrow();
  });
});
