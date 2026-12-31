import { initializeGame, viewFor } from "@web-bg/engine";
import type { ComponentInstance, GameState, Project, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { createPilesProject } from "./fixtures/otherPlacesProject.js";
import { setProjectField } from "../src/design/edits/project.js";
import { setOtherPlacesEnabled } from "../src/design/edits/otherPlaces.js";
import { layoutTable, visiblePieceIds } from "../src/table/layout.js";
import { nextPilePiece } from "../src/table/types.js";
import { buildScene } from "../src/table/scene.js";
import type { Scene } from "../src/table/scene.js";
import { resolvePieceKey } from "../src/table/pieceKeys.js";

function game(project: Project, count = 2): GameState {
  const seats: Seat[] = createDefaultSeats(count);
  return structuredClone(initializeGame(project, project.layouts[0]!.id, seats, 42).state);
}

function layoutFor(state: GameState, viewer = "s1", full = false) {
  return layoutTable(state, { viewer, view: full ? null : viewFor(state, viewer), play: true });
}

function sceneFor(state: GameState, layout: ReturnType<typeof layoutFor>, viewer = "s1"): Scene {
  const view = viewFor(state, viewer);
  return buildScene({
    state,
    layout,
    view,
    viewer,
    values: view.derivedValues ?? {},
    size: { width: 1440, height: 900 },
    insets: { top: 20, right: 20, bottom: 20, left: 20 },
    camera: null,
    measure: (text) => text.length * 7,
  });
}

function add(
  state: GameState,
  id: string,
  definitionId: string,
  zoneId: string,
  cell: ComponentInstance["cell"] = null,
  stateId: string | null = null,
): void {
  const component: ComponentInstance = {
    id,
    definitionId,
    zoneId,
    position: state.components.length,
    cell,
    state: stateId,
    owner: null,
    attributes: [],
    childZoneIds: [],
  };
  state.components.push(component);
  const zone = state.zones.find((candidate) => candidate.id === zoneId);
  if (zone === undefined) throw new Error(`Missing zone ${zoneId}`);
  zone.componentIds.push(id);
}

function gridProject(): GameState {
  const project = createDefaultProject();
  const grid = project.zoneDefinitions.find((zone) => zone.id === "grid")!;
  grid.type = "grid";
  grid.grid = { rows: 1, columns: 1 };
  grid.visibility = "public";
  const card = project.componentDefinitions.find((definition) => definition.id === "card")!;
  card.states = [{ id: "back", name: "Back", side: "back" }];
  const state = game(project);
  const zone = state.zones.find((candidate) => candidate.id === "grid")!;
  zone.componentIds = [];
  state.components = state.components.filter((component) => component.zoneId !== "grid");
  return state;
}

describe("choosing face-down pieces", () => {
  it("retains lower offered grid members and chooses the topmost offered one", () => {
    const state = gridProject();
    const cell = { row: 0, column: 0 };
    add(state, "lower", "token", "grid", cell);
    add(state, "hidden-lower", "card", "grid", cell, "back");
    add(state, "hidden-top", "card", "grid", cell, "back");
    const layout = layoutFor(state);
    const grid = layout.zones.find((zone) => zone.zoneId === "grid")!;
    const top = grid.pieces.find((piece) => piece.pileTop === true);
    expect(top?.pile?.members).toHaveLength(3);
    expect([...visiblePieceIds(state, layout)]).toEqual(
      expect.arrayContaining(["lower", "hidden-lower", "hidden-top"]),
    );
    const scene = sceneFor(state, layout);
    const topItem = scene.items.find(
      (item) => item.kind === "piece" && item.piece.pileTop === true,
    );
    if (topItem?.kind !== "piece") throw new Error("Missing grid pile top");
    const options = new Map(
      topItem.piece.pile!.members.map((key) => [
        resolvePieceKey(state, key)!,
        { label: "Keep", checked: false },
      ]),
    );
    options.delete("hidden-top");
    const chosen = nextPilePiece(topItem, options, (key) => resolvePieceKey(state, key));
    expect(chosen).not.toBeNull();
    expect(resolvePieceKey(state, chosen!)).toBe("hidden-lower");
  });

  it("keeps only public back visuals and groups identical visuals", () => {
    const project = createPilesProject(2);
    const first = project.componentDefinitions.find((piece) => piece.id === "secret-card")!;
    const second = project.componentDefinitions.find((piece) => piece.id === "secret-other")!;
    if (first.appearance?.kind !== "card" || second.appearance?.kind !== "card") {
      throw new Error("Missing card backs");
    }
    first.appearance.back.title = "Same back";
    second.appearance.back.title = "Same back";
    first.appearance.back.text = "first private text";
    second.appearance.back.text = "second private text";
    first.appearance.back.icons = ["icon-sword"];
    second.appearance.back.icons = ["icon-sword"];
    first.appearance.back.fields = { rank: 1 };
    second.appearance.back.fields = { rank: 2 };
    const state = game(project);
    const layout = layoutFor(state, "s2");
    const hidden = layout.zones
      .find((zone) => zone.zoneId === "town::s2")!
      .pieces.filter((piece) => piece.componentId === null);
    const pile = hidden.find((piece) => piece.pile?.count === 3);
    expect(pile).toBeDefined();
    for (const piece of hidden) {
      expect(piece.back?.text).toBe("");
      expect(piece.back?.icons).toEqual([]);
      expect(piece.back?.fields).toEqual({});
      expect(piece.back?.layoutId).toBe("");
    }
    expect(JSON.stringify(layout)).not.toContain("private text");
    expect(JSON.stringify(layout)).not.toContain("icon-sword");
    expect(JSON.stringify(layout)).not.toContain("icon-crown");
  });

  it("hides zones hosted on a face-down host in redacted view", () => {
    const project = createDefaultProject();
    const pool = project.zoneDefinitions.find((zone) => zone.id === "pool")!;
    pool.visibility = "public";
    const board = project.componentDefinitions.find((piece) => piece.id === "board")!;
    board.states = [{ id: "back", name: "Back", side: "back" }];
    const town = {
      id: "town",
      name: "Town",
      type: "row" as const,
      shape: { kind: "rectangle" as const, x: 10, y: 10, width: 100, height: 60 },
      host: { kind: "component" as const, componentId: "board" },
      perSeat: true,
      roleGranted: null,
      visibility: "public" as const,
      owner: null,
      adjacency: [],
      otherPlaces: [{ x: 120, y: 10, width: 100, height: 60 }],
    };
    project.zoneDefinitions.push(town);
    const boardInstance = project.layouts[0]!.components.find((piece) => piece.id === "board")!;
    boardInstance.state = "back";
    boardInstance.childZoneIds = [...boardInstance.childZoneIds, "town"];
    project.layouts[0]!.zones.push({
      id: "town",
      definitionId: "town",
      seatId: null,
      componentIds: [],
    });
    const state = game(project);
    expect(layoutFor(state).zones.some((zone) => zone.zoneId === "town::s2")).toBe(false);
    expect(layoutFor(state, "s1", true).zones.some((zone) => zone.zoneId === "town::s2")).toBe(
      true,
    );
  });

  it("adds missing ghosts on growth and retains but does not draw extras on shrink", () => {
    let project = createDefaultProject();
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
    project = setOtherPlacesEnabled(project, "town", true, 2);
    project = setProjectField(project, { playersMaximum: 4 });
    expect(project.zoneDefinitions.find((zone) => zone.id === "town")?.otherPlaces).toHaveLength(3);
    project = setProjectField(project, { playersMaximum: 2 });
    expect(project.zoneDefinitions.find((zone) => zone.id === "town")?.otherPlaces).toHaveLength(3);
    const state = game(project, 2);
    const layout = layoutTable(state, {
      viewer: null,
      view: null,
      play: false,
      seat: "s1",
      includeTable: true,
    });
    expect(layout.zones.filter((zone) => zone.ghost !== undefined)).toHaveLength(1);
  });
});
