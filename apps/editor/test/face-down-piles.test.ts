import { initializeGame, viewFor } from "@web-bg/engine";
import type { ComponentInstance, GameState, Project, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject } from "./fixtures/defaultProject.js";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { createPilesProject } from "./fixtures/otherPlacesProject.js";
import { layoutTable, visiblePieceIds } from "../src/table/layout.js";
import { readChoices } from "../src/play/choices.js";
import { describeItem } from "../src/play/resolve.js";
import type { TableLayout } from "../src/table/layout.js";
import { nextPilePiece } from "../src/table/types.js";
import { buildScene, hitTest } from "../src/table/scene.js";
import type { Scene } from "../src/table/scene.js";
import { resolvePieceKey } from "../src/table/pieceKeys.js";
import { sceneTooltipText } from "../src/table/stage/tooltipText.js";

function game(project: Project, count = 2): GameState {
  const seats: Seat[] = createDefaultSeats(count);
  return structuredClone(initializeGame(project, project.layouts[0]!.id, seats, 42).state);
}

function layoutFor(state: GameState, viewer = "s1", full = false): TableLayout {
  return layoutTable(state, {
    viewer,
    view: full ? null : viewFor(state, viewer),
    play: true,
  });
}

function sceneFor(state: GameState, layout: TableLayout, viewer = "s1"): Scene {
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

describe("face-down pieces, piles and copies", () => {
  it("keeps open-zone backs anonymous, choosable, and back-keyed", () => {
    const project = createPilesProject(2);
    const town = project.zoneDefinitions.find((zone) => zone.id === "town")!;
    delete town.otherPlaces;
    project.coreActions[0]!.moves.push({
      type: "component.move",
      payload: {
        componentId: { kind: "literal", value: "hidden-same-0" },
        toZoneId: { kind: "literal", value: "showcase" },
        position: { kind: "literal", value: null },
        cell: { kind: "literal", value: null },
      },
    });
    const state = game(project);
    const layout = layoutFor(state, "s2");
    const hidden = layout.zones
      .find((zone) => zone.zoneId === "town::s2")!
      .pieces.filter((piece) => piece.componentId === null);
    expect(hidden.length).toBeGreaterThan(0);
    for (const piece of hidden) {
      expect(piece.choosable).toBe(true);
      expect(piece.back).not.toBeNull();
      expect(piece.key.startsWith("\u0000back:")).toBe(true);
    }
    const pile = hidden.find((piece) => piece.pile?.count === 2);
    expect(pile?.pile?.key.startsWith("back:")).toBe(true);
    expect(pile?.pile?.key).not.toContain("secret-card");
    expect(pile?.pile?.key).not.toContain("secret-other");
    expect([...visiblePieceIds(state, layout)]).toEqual(
      expect.arrayContaining(["hidden-same-0", "hidden-same-1"]),
    );
    const scene = sceneFor(state, layout, "s2");
    const hiddenItem = scene.items.find(
      (item) => item.kind === "piece" && item.piece.componentId === null,
    );
    if (hiddenItem?.kind !== "piece") throw new Error("Missing anonymous back");
    expect(
      sceneTooltipText(state, layout, new Set(), hiddenItem, {
        piece: () => "must not be read",
        zone: () => "Town",
      }),
    ).toBe("Face-down card");
    const choices = readChoices(state, "s2", {
      pieces: visiblePieceIds(state, layout),
      zones: new Set(layout.zones.filter((zone) => !zone.hidden).map((zone) => zone.zoneId)),
    });
    expect(choices.sources.has("hidden-same-0")).toBe(true);
    expect(
      describeItem(
        hiddenItem,
        choices,
        null,
        { piece: () => "Face-down card", zone: () => "Town" },
        undefined,
        undefined,
        (key) => resolvePieceKey(state, key),
      ),
    ).toBe("Pick up Face-down card");

    const full = layoutFor(state, "s2", true);
    const fullHidden = full.zones
      .find((zone) => zone.zoneId === "town::s2")!
      .pieces.filter((piece) => piece.pile?.count === 2);
    expect(fullHidden.some((piece) => piece.componentId === "hidden-same-1")).toBe(true);
    expect(fullHidden.some((piece) => piece.pile?.key.includes("secret-card"))).toBe(true);
  });

  function gridGame(rows: number, columns: number): GameState {
    const project = createDefaultProject();
    const grid = project.zoneDefinitions.find((zone) => zone.id === "grid")!;
    grid.type = "grid";
    grid.grid = { rows, columns };
    grid.visibility = "public";
    const card = project.componentDefinitions.find((definition) => definition.id === "card")!;
    card.states = [{ id: "back", name: "Back", side: "back" }];
    const state = game(project);
    const zone = state.zones.find((candidate) => candidate.id === "grid")!;
    zone.componentIds = [];
    state.components = state.components.filter((component) => component.zoneId !== "grid");
    return state;
  }

  it("lets the order of the zone decide which piece of a cell lies on top", () => {
    const cell = { row: 0, column: 0 };
    for (const faceDownOnTop of [true, false]) {
      const state = gridGame(1, 1);
      if (!faceDownOnTop) add(state, "hidden", "card", "grid", cell, "back");
      add(state, "open", "token", "grid", cell);
      if (faceDownOnTop) add(state, "hidden", "card", "grid", cell, "back");
      const layout = layoutFor(state);
      const laidOut = layout.zones.find((candidate) => candidate.zoneId === "grid")!;
      expect(laidOut.pieces).toHaveLength(2);
      expect(laidOut.cells[0]?.count).toBe(2);
      const scene = sceneFor(state, layout);
      const top = scene.items.find(
        (item) => item.kind === "piece" && item.piece.zoneId === "grid" && item.piece.pileTop === true,
      );
      if (top?.kind !== "piece") throw new Error("Missing the top piece");
      const hit = hitTest(scene, {
        x: top.box.x + top.box.width / 2,
        y: top.box.y + top.box.height / 2,
      });
      if (hit?.kind !== "piece") throw new Error("Missing a hit");
      expect(hit.piece.componentId).toBe(faceDownOnTop ? null : "open");
      expect(hit.piece.face).toBe(faceDownOnTop ? "back" : "front");
    }
  });

  it("keeps face-down cards of an open grid in their cells without telling what they are", () => {
    const state = gridGame(2, 2);
    const cells = [0, 1].flatMap((row) => [0, 1].map((column) => ({ row, column })));
    cells.forEach((cell, index) => add(state, `secret-${index}`, "card", "grid", cell, "back"));
    const layout = layoutFor(state);
    const laidOut = layout.zones.find((candidate) => candidate.zoneId === "grid")!;
    expect(laidOut.pieces.map((piece) => piece.cell)).toEqual(cells);
    expect(new Set(laidOut.pieces.map((piece) => `${piece.box.x},${piece.box.y}`)).size).toBe(4);
    for (const piece of laidOut.pieces) {
      expect(piece.componentId).toBeNull();
      expect(piece.face).toBe("back");
    }
    expect(JSON.stringify(layout)).not.toContain("secret-");
  });

  it("does not draw another player's hosted copy when its host is hidden", () => {
    const project = createDefaultProject();
    const pool = project.zoneDefinitions.find((zone) => zone.id === "pool")!;
    pool.visibility = "hidden-from-all";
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
    const board = project.layouts[0]!.components.find((component) => component.id === "board");
    if (board !== undefined) board.childZoneIds = [...board.childZoneIds, "town"];
    project.layouts[0]!.zones.push({
      id: "town",
      definitionId: "town",
      seatId: null,
      componentIds: [],
    });
    const state = game(project);
    const redacted = layoutFor(state);
    expect(redacted.zones.some((zone) => zone.zoneId === "town::s2")).toBe(false);
    const full = layoutFor(state, "s1", true);
    expect(full.zones.some((zone) => zone.zoneId === "town::s2")).toBe(true);
  });

  it("takes the last zone-order piece first when choosing a pile", () => {
    const state = game(createPilesProject(2));
    const layout = layoutFor(state);
    const scene = sceneFor(state, layout);
    const wheat = scene.items.find(
      (item) =>
        item.kind === "piece" &&
        item.piece.pileTop === true &&
        item.piece.pile?.key.includes("wheat"),
    );
    if (wheat?.kind !== "piece") throw new Error("Missing wheat pile");
    const options = new Map(
      wheat.piece.pile!.members.map((key) => [
        resolvePieceKey(state, key)!,
        { label: "Keep", checked: false },
      ]),
    );
    const chosen: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const id = nextPilePiece(wheat, options, (key) => resolvePieceKey(state, key));
      expect(id).not.toBeNull();
      chosen.push(id!);
      options.set(id!, { label: "Keep", checked: true });
    }
    expect(chosen).toEqual(["wheat-1-2", "wheat-1-1", "wheat-1-0"]);
  });
});
