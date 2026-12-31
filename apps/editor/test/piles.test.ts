import { apply, initializeGame, viewFor } from "@web-bg/engine";
import type { GameState, Project, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { createPilesProject } from "./fixtures/otherPlacesProject.js";
import { readChoices } from "../src/play/choices.js";
import { clauseParagraphs, clauseText, drawCard } from "../src/table/draw/card.js";
import { layoutTable, visiblePieceIds } from "../src/table/layout.js";
import type { TableLayout } from "../src/table/layout.js";
import { buildScene, hitTest } from "../src/table/scene.js";
import { drawScene } from "../src/table/draw/index.js";
import { planMotion } from "../src/table/motion.js";
import { resolvePieceKey } from "../src/table/pieceKeys.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import { sceneTooltipText } from "../src/table/stage/tooltipText.js";
import { tablePalette } from "../src/theme/palette.js";
import { fakeContext } from "./fakeContext.js";

function game(project: Project, count: number): GameState {
  const seats: Seat[] = createDefaultSeats(count);
  return structuredClone(initializeGame(project, project.layouts[0]!.id, seats, 42).state);
}

function layoutFor(state: GameState, viewer = "s1"): TableLayout {
  return layoutTable(state, { viewer, view: viewFor(state, viewer), play: true });
}

function sceneFor(state: GameState, layout: TableLayout): Scene {
  const view = viewFor(state, "s1");
  return buildScene({
    state,
    layout,
    view,
    viewer: "s1",
    values: view.derivedValues ?? {},
    size: { width: 1440, height: 900 },
    insets: { top: 20, right: 20, bottom: 20, left: 20 },
    camera: null,
    measure: (text) => text.length * 7,
  });
}

function piece(scene: Scene, id: string): Extract<SceneItem, { kind: "piece" }> {
  const item = scene.items.find(
    (candidate) => candidate.kind === "piece" && candidate.piece.componentId === id,
  );
  if (item?.kind !== "piece") throw new Error(`Missing piece ${id}`);
  return item;
}

describe("equal piles", () => {
  it("groups rows by first kind and keeps hidden backs separate", () => {
    const state = game(createPilesProject(2), 2);
    const layout = layoutFor(state);
    const own = layout.zones.find((zone) => zone.zoneId === "town::s1")!;
    const tops = own.pieces.filter((piece) => piece.pileTop === true);
    expect(tops.map((piece) => piece.pile?.count)).toEqual([3, 3, 3, 3]);
    expect(tops.map((piece) => piece.pile?.members.length)).toEqual([3, 3, 3, 3]);
    expect(own.pieces).toHaveLength(12);

    const other = layout.zones.find((zone) => zone.zoneId === "town::s2")!;
    const hidden = other.pieces.filter(
      (piece) => piece.componentId === null && piece.pileTop === true,
    );
    expect(hidden.map((piece) => piece.pile?.count)).toEqual([2]);
    expect(hidden[0]?.pile?.members).toHaveLength(2);
    expect(
      hidden[0]?.pile?.members.map((key) => resolvePieceKey(state, key)),
    ).toEqual(["hidden-same-1", "hidden-same-0"]);
    expect(JSON.stringify(other)).not.toContain("hidden-same");
    expect(JSON.stringify(other)).not.toContain("hidden-different");
    expect(JSON.stringify(other)).not.toContain("Other secret");
  });

  it("uses the same piles in pools and the hand tray", () => {
    const project = createPilesProject(2);
    const town = project.zoneDefinitions.find((zone) => zone.id === "town")!;
    town.type = "pool";
    const state = game(project, 2);
    const pool = layoutFor(state).zones.find((zone) => zone.zoneId === "town::s1")!;
    expect(
      pool.pieces.filter((piece) => piece.pileTop === true).map((piece) => piece.pile?.count),
    ).toEqual([3, 3, 3, 3]);

    const hand = layoutFor(state).zones.find((zone) => zone.zoneId === "hand::s1")!;
    expect(hand.tray).toBe(true);
    expect(
      hand.pieces.filter((piece) => piece.pileTop === true).map((piece) => piece.pile?.count),
    ).toEqual([2, 2]);
    const handScene = sceneFor(state, layoutFor(state));
    const wheat = handScene.items.filter(
      (item) =>
        item.kind === "piece" &&
        item.piece.zoneId === "hand::s1" &&
        item.piece.pile?.key.includes("wheat"),
    );
    const top = wheat.find((item) => item.kind === "piece" && item.piece.pileTop === true);
    const below = wheat.find((item) => item.kind === "piece" && item.piece.pileTop === false);
    if (top?.kind !== "piece" || below?.kind !== "piece") {
      throw new Error("Missing hand pile");
    }
    expect(below.box).toEqual(top.box);
  });

  it("keeps equal piles in polygon groups", () => {
    const project = createPilesProject(2);
    const town = project.zoneDefinitions.find((zone) => zone.id === "town")!;
    town.type = "pool";
    town.shape = {
      kind: "polygon",
      points: [
        { x: 40, y: 10 },
        { x: 300, y: 10 },
        { x: 300, y: 170 },
        { x: 40, y: 170 },
      ],
    };
    const pool = layoutFor(game(project, 2)).zones.find((zone) => zone.zoneId === "town::s1")!;
    expect(pool.pieces.filter((piece) => piece.pileTop === true).map((piece) => piece.pile?.count))
      .toEqual([3, 3, 3, 3]);
  });

  it("animates a piece leaving a pile", () => {
    const state = game(createPilesProject(2), 2);
    const before = sceneFor(state, layoutFor(state));
    const result = apply(state, {
      id: "move-ranch",
      type: "component.move",
      actor: "s1",
      payload: {
        componentId: "ranch-1-2",
        toZoneId: "showcase",
        position: null,
        cell: null,
      },
    });
    expect(result.events.some((event) => event.type === "move.applied")).toBe(true);
    const after = sceneFor(result.state, layoutFor(result.state));
    const motion = planMotion(before, after, 0);
    expect(motion?.items.some((item) => item.item.piece.componentId === "ranch-1-2")).toBe(true);
  });

  it("draws the pile count and the chosen count", () => {
    const state = game(createPilesProject(2), 2);
    const scene = sceneFor(state, layoutFor(state));
    const canvas = fakeContext(1440, 900);
    drawScene(
      canvas.context,
      scene,
      state,
      {
        selected: null,
        hovered: null,
        focused: null,
        legalPieces: new Set(),
        legalTargets: [],
        choiceOptions: new Map([
          ["wheat-1-0", { label: "Keep", checked: true }],
          ["wheat-1-1", { label: "Keep", checked: true }],
          ["wheat-1-2", { label: "Keep", checked: false }],
        ]),
      },
      tablePalette("light"),
    );
    expect(canvas.texts.some((text) => text.text === "2 of 3")).toBe(true);
  });

  it("offers every member of a pile to select prompts", () => {
    const state = game(createPilesProject(2), 2);
    const layout = layoutFor(state);
    const choices = readChoices(state, "s1", {
      pieces: visiblePieceIds(state, layout),
      zones: new Set(layout.zones.filter((zone) => !zone.hidden).map((zone) => zone.zoneId)),
    });
    const selection = choices.selections.find((choice) =>
      choice.move.id.startsWith("choose-wheat"),
    );
    expect(selection?.select.of).toEqual(["wheat-1-0", "wheat-1-1", "wheat-1-2"]);
    expect([...visiblePieceIds(state, layout)]).toEqual(
      expect.arrayContaining(["wheat-1-0", "wheat-1-1", "wheat-1-2"]),
    );
  });
});

describe("looks and clause text", () => {
  it("turns footprints and marks faded states without hiding their identity", () => {
    const state = game(createPilesProject(2), 2);
    const layout = layoutFor(state);
    const own = layout.zones.find((zone) => zone.zoneId === "town::s1")!;
    const ranch = own.pieces.find((piece) => piece.pile?.key.includes("ranch"))!;
    const bakery = own.pieces.find((piece) => piece.pile?.key.includes("bakery"))!;
    expect(ranch.look).toBe("turned");
    expect(ranch.stateName).toBe("Turned");
    expect(ranch.box.width).toBeGreaterThan(ranch.box.height);
    expect(bakery.look).toBe("faded");
    expect(bakery.stateName).toBe("Faded");
    expect(bakery.componentId).not.toBeNull();
    const scene = sceneFor(state, layout);
    const turned = scene.items.find(
      (item) =>
        item.kind === "piece" &&
        item.piece.pileTop === true &&
        item.piece.pile?.key.includes("ranch"),
    );
    if (turned?.kind !== "piece") throw new Error("Missing turned pile");
    const hit = hitTest(scene, {
      x: turned.box.x + turned.box.width / 2,
      y: turned.box.y + turned.box.height / 2,
    });
    expect(hit?.kind).toBe("piece");
    if (hit?.kind === "piece") expect(hit.piece.pileTop).toBe(true);
  });

  it("uses clause paragraphs only when the face has no text of its own", () => {
    const project = createPilesProject(2);
    const wheat = project.componentDefinitions.find((definition) => definition.id === "wheat")!;
    const ranch = project.componentDefinitions.find((definition) => definition.id === "ranch")!;
    const own = project.componentDefinitions.find((definition) => definition.id === "own-text")!;
    const plain = project.componentDefinitions.find((definition) => definition.id === "plain")!;
    expect(clauseParagraphs(wheat, project)).toEqual([
      "When anyone rolls 1, get 1 coin from the bank.",
    ]);
    expect(clauseParagraphs(ranch, project)).toEqual([
      "First paragraph from the rules.",
      "Second paragraph from the rules.",
    ]);
    expect(clauseText(own, project)).toContain("This clause must not replace");
    expect(clauseText(plain, project)).toBe("");

    const canvas = fakeContext(800, 600);
    drawCard(canvas.context, {
      definition: own,
      attributes: {},
      project,
      side: "front",
      box: { x: 0, y: 0, width: 200, height: 280 },
      palette: tablePalette("light"),
    });
    const drawnText = canvas.texts.map((text) => text.text).join(" ");
    expect(drawnText).toContain("Own face text");
    expect(drawnText).toContain("wins.");
    expect(canvas.texts.some((text) => text.text.includes("This clause must not replace"))).toBe(
      false,
    );

    const small = fakeContext(100, 100);
    drawCard(small.context, {
      definition: wheat,
      attributes: {},
      project,
      side: "front",
      box: { x: 0, y: 0, width: 50, height: 70 },
      palette: tablePalette("light"),
    });
    expect(small.texts.some((text) => text.text.includes("When anyone rolls"))).toBe(false);
  });

  it("puts clause text, state and visible values in card tooltips", () => {
    const state = game(createPilesProject(2), 2);
    const layout = layoutFor(state);
    const scene = sceneFor(state, layout);
    const view = viewFor(state, "s1");
    const names = {
      piece: (id: string) =>
        state.project.componentDefinitions.find((definition) => definition.id === id)?.name ??
        "Piece",
      zone: () => "Town",
    };
    const wheat = piece(scene, "wheat-1-0");
    const wheatText = sceneTooltipText(
      state,
      layout,
      new Set(),
      wheat,
      names,
      scene,
      undefined,
      view,
    );
    expect(wheatText).toContain("When anyone rolls 1");
    const ranch = piece(scene, "ranch-1-0");
    const ranchText = sceneTooltipText(
      state,
      layout,
      new Set(),
      ranch,
      names,
      scene,
      undefined,
      view,
    );
    expect(ranchText).toContain("First paragraph from the rules.");
    expect(ranchText).toContain("Second paragraph from the rules.");
    expect(ranchText).toContain("Turned");
    const bakery = piece(scene, "bakery-1-0");
    const bakeryText = sceneTooltipText(
      state,
      layout,
      new Set(),
      bakery,
      names,
      scene,
      undefined,
      view,
    );
    expect(bakeryText).toContain("Cost: 2");
    expect(bakeryText).toContain("Faded");
  });
});
