import { initializeGame, viewFor } from "@web-bg/engine";
import type { GameState, Project, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { createOtherPlacesProject } from "./fixtures/otherPlacesProject.js";
import { readChoices } from "../src/play/choices.js";
import { layoutTable } from "../src/table/layout.js";
import { drawScene } from "../src/table/draw/index.js";
import { tablePalette } from "../src/theme/palette.js";
import { fakeContext } from "./fakeContext.js";
import type { TableLayout } from "../src/table/layout.js";
import { buildScene, hitTest } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import { sceneTooltipText } from "../src/table/stage/tooltipText.js";

function game(project: Project, count: number): GameState {
  const seats: Seat[] = createDefaultSeats(count);
  return structuredClone(initializeGame(project, project.layouts[0]!.id, seats, 42).state);
}

function layoutFor(state: GameState, viewer = "s1"): TableLayout {
  return layoutTable(state, { viewer, view: viewFor(state, viewer), play: true });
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

describe("other player places", () => {
  it("fills places cyclically from the viewer and shows Design ghosts", () => {
    const state = game(createOtherPlacesProject(4), 4);
    const first = layoutFor(state);
    const towns = first.zones.filter((zone) => zone.definition.id === "town");
    expect(towns.map((zone) => zone.zoneId)).toEqual([
      "town::s1",
      "town::s2",
      "town::s3",
      "town::s4",
    ]);
    expect(towns[0]?.box).toEqual({ x: 40, y: 70, width: 240, height: 110 });
    expect(towns.slice(1).map((zone) => zone.box)).toEqual([
      { x: 40, y: 230, width: 240, height: 110 },
      { x: 330, y: 230, width: 240, height: 110 },
      { x: 620, y: 230, width: 240, height: 110 },
    ]);
    expect(towns.slice(1).map((zone) => zone.player?.badge)).toEqual(["2", "3", "4"]);
    expect(towns[1]?.label).toBe("Player 2's Town");

    const second = layoutFor(state, "s2");
    const secondTowns = second.zones.filter((zone) => zone.definition.id === "town");
    expect(secondTowns.map((zone) => zone.zoneId)).toEqual([
      "town::s2",
      "town::s3",
      "town::s4",
      "town::s1",
    ]);
    expect(secondTowns[0]?.box).toEqual({ x: 40, y: 70, width: 240, height: 110 });
    expect(secondTowns[1]?.box).toEqual({ x: 40, y: 230, width: 240, height: 110 });
    expect(secondTowns[2]?.box).toEqual({ x: 330, y: 230, width: 240, height: 110 });
    expect(secondTowns[3]?.box).toEqual({ x: 620, y: 230, width: 240, height: 110 });

    const design = layoutTable(state, {
      viewer: null,
      view: null,
      play: false,
      seat: "s1",
    });
    expect(design.zones.find((zone) => zone.zoneId === "town::s2")?.ghost?.index).toBe(0);
  });

  it("scales the whole copy without changing its arrangement", () => {
    const project = createOtherPlacesProject(2);
    const town = project.zoneDefinitions.find((zone) => zone.id === "town")!;
    town.otherPlaces![0] = { x: 0, y: 200, width: 120, height: 55 };
    const state = game(project, 2);
    const own = layoutFor(state, "s2").zones.find((zone) => zone.zoneId === "town::s2")!;
    const copy = layoutFor(state).zones.find((zone) => zone.zoneId === "town::s2")!;
    expect(copy.box.width).toBe(120);
    expect(copy.box.height).toBe(55);
    const ownPiece = own.pieces[0]!;
    const copyPiece = copy.pieces[0]!;
    expect(copyPiece.box.x - copy.box.x).toBeCloseTo((ownPiece.box.x - own.box.x) * 0.5);
    expect(copyPiece.box.width).toBeCloseTo(ownPiece.box.width * 0.5);

    town.otherPlaces![0] = { x: 0, y: 200, width: 480, height: 220 };
    const larger = game(project, 2);
    const enlarged = layoutFor(larger).zones.find((zone) => zone.zoneId === "town::s2")!;
    expect(enlarged.box.width).toBe(480);
    expect(enlarged.box.height).toBe(220);
    expect(enlarged.pieces[0]?.box.width).toBeCloseTo(ownPiece.box.width * 2);
  });

  it("keeps a face-down card nameless in another player's copy", () => {
    const state = game(createOtherPlacesProject(2), 2);
    const layout = layoutFor(state);
    const copy = layout.zones.find((zone) => zone.zoneId === "town::s2");
    const hidden = copy?.pieces.find((piece) => piece.componentId === null);
    expect(hidden?.face).toBe("back");
    expect(hidden?.cell).toBeNull();
    expect(hidden?.back?.title).toBe("Card back");
    expect(JSON.stringify(layout)).not.toContain("town-secret-2");
    expect(JSON.stringify(layout)).not.toContain("Secret card");
    const own = layoutFor(state, "s2").zones.find((zone) => zone.zoneId === "town::s2");
    expect(JSON.stringify(own)).not.toContain("town-secret-2");
    expect(JSON.stringify(own)).not.toContain("Secret card");

    const scene = sceneFor(state, layout);
    expect(JSON.stringify(scene)).not.toContain("town-secret-2");
    expect(JSON.stringify(scene)).not.toContain("Secret card");
    const hiddenItem = scene.items.find(
      (item) =>
        item.kind === "piece" &&
        item.piece.zoneId === "town::s2" &&
        item.piece.componentId === null,
    );
    expect(hiddenItem).toBeDefined();
    if (hiddenItem?.kind !== "piece") throw new Error("Missing hidden copy piece");
    expect(
      sceneTooltipText(
        state,
        layout,
        new Set(),
        hiddenItem,
        {
          piece: () => "should not be read",
          zone: () => "Town",
        },
        scene,
      ),
    ).toBe("Face-down card");
  });

  it("puts per-player pins and cell counts on the copies and grid", () => {
    const state = game(createOtherPlacesProject(3), 3);
    const layout = layoutFor(state);
    const view = viewFor(state, "s1");
    const values = {
      ...view.derivedValues,
      "town-value::s1": 1,
      "town-value::s2": 2,
      "town-value::s3": 3,
    };
    const scene = buildScene({
      state,
      layout,
      view,
      viewer: "s1",
      values,
      size: { width: 1440, height: 900 },
      insets: { top: 20, right: 20, bottom: 20, left: 20 },
      camera: null,
      measure: (text) => text.length * 7,
    });
    const pins = scene.items.filter(
      (item): item is Extract<SceneItem, { kind: "pin" }> =>
        item.kind === "pin" && item.valueId === "town-value",
    );
    expect(pins.map((pin) => pin.text)).toEqual(["1", "2", "3"]);
    expect(new Set(pins.map((pin) => pin.id)).size).toBe(3);

    const market = layout.zones.find((zone) => zone.zoneId === "market");
    expect(market?.cells.find((cell) => cell.cell.row === 0 && cell.cell.column === 0)?.count).toBe(
      2,
    );
    const inCell = market?.pieces.filter(
      (piece) => piece.cell?.row === 0 && piece.cell.column === 0,
    );
    expect(inCell?.map((piece) => piece.componentId)).toEqual(["market-a", "market-b"]);
    const top = inCell?.at(-1);
    if (top === undefined) throw new Error("Missing top cell piece");
    expect(top.pile?.count).toBe(2);
    const topScreen = scene.items.find(
      (item) => item.kind === "piece" && item.piece.key === top.key,
    );
    if (topScreen?.kind !== "piece") throw new Error("Missing top screen piece");
    expect(topScreen.piece.pileTop).toBe(true);
    expect(hitTest(scene, { x: topScreen.box.x + 1, y: topScreen.box.y + 1 })?.kind).not.toBe("count");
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
      },
      tablePalette("light"),
    );
    expect(canvas.texts.some((text) => text.text === "2")).toBe(true);
  });

  it("offers visible pieces and places in another player's copy as choices", () => {
    const state = game(createOtherPlacesProject(2), 2);
    const layout = layoutFor(state);
    const shown = {
      pieces: new Set(
        layout.zones.flatMap((zone) =>
          zone.pieces.flatMap((piece) =>
            piece.componentId === null || zone.hidden ? [] : [piece.componentId],
          ),
        ),
      ),
      zones: new Set(layout.zones.filter((zone) => !zone.hidden).map((zone) => zone.zoneId)),
    };
    const choices = readChoices(state, "s1", shown);
    expect(choices.sources.has("town-open-2")).toBe(true);
    expect(choices.sources.get("town-open-1")?.some((target) => target.zoneId === "town::s2")).toBe(
      true,
    );
    expect(choices.sources.has("town-secret-2")).toBe(false);
  });
});
