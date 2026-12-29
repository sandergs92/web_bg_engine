import { initializeGame } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { deleteSelection } from "../src/design/tree/actions.js";
import { placeOnTable } from "../src/design/edits/table.js";
import { addZone } from "../src/design/edits/zones.js";
import {
  allPlacementTargets,
  emptyZoneShape,
  nextZone,
  pieceCoversZone,
  pieceForDrag,
  placeForZone,
  targetAtPoint,
} from "../src/design/table/placement.js";
import type { PlacementTarget } from "../src/design/table/placement.js";
import { layoutTable } from "../src/table/layout.js";
import type { Scene, SceneCellItem, SceneZoneItem } from "../src/table/types.js";

function zone(id: string, x: number, y: number, width: number, height: number): SceneZoneItem {
  const box = { x, y, width, height };
  return {
    kind: "zone",
    id: `zone:${id}`,
    zoneId: id,
    polygon: [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ],
    box,
    tray: false,
    hidden: false,
    count: 0,
  };
}

function cell(
  zoneId: string,
  row: number,
  column: number,
  box: SceneCellItem["box"],
): SceneCellItem {
  return {
    kind: "cell",
    id: `cell:${zoneId}:${row}:${column}`,
    zoneId,
    cell: { row, column },
    box,
  };
}

function scene(items: Scene["items"]): Scene {
  return {
    items,
    camera: { scale: 1, x: 0, y: 0 },
    fit: { scale: 1, x: 0, y: 0 },
    tray: null,
  };
}

describe("Design piece placement", () => {
  it("picks the innermost zone and the cell under the pointer, ignoring pieces", () => {
    const parent = zone("parent", 0, 0, 200, 200);
    const child = zone("child", 50, 50, 50, 50);
    const gridCell = cell("child", 0, 0, { x: 50, y: 50, width: 20, height: 20 });
    const table = scene([parent, child, gridCell]);
    expect(targetAtPoint(table, { x: 60, y: 60 })).toMatchObject({
      zoneId: "child",
      cell: { row: 0, column: 0 },
    });
    expect(targetAtPoint(table, { x: 80, y: 80 })).toMatchObject({ zoneId: "child", cell: null });
    expect(targetAtPoint(table, { x: 10, y: 10 })).toMatchObject({ zoneId: "parent", cell: null });
    expect(targetAtPoint(table, { x: 250, y: 250 })).toBeNull();
  });

  it("uses the shown player only for per-player zones", () => {
    const project = createDefaultProject();
    const layout = project.layouts[0];
    if (layout === undefined) throw new Error("Missing layout");
    const state = initializeGame(project, layout.id, createDefaultSeats(), 42, {
      setup: false,
    }).state;
    const table = layoutTable(state, { viewer: null, view: null, play: false });
    const hand = table.zones.find((zone) => zone.definition.perSeat);
    const pool = table.zones.find((zone) => zone.definition.id === "pool");
    if (hand === undefined || pool === undefined) throw new Error("Missing zones");
    const handTarget: PlacementTarget = {
      zoneId: hand.zoneId,
      cell: null,
      item: zone(hand.zoneId, hand.box.x, hand.box.y, hand.box.width, hand.box.height),
    };
    const poolTarget: PlacementTarget = {
      zoneId: pool.zoneId,
      cell: null,
      item: zone(pool.zoneId, pool.box.x, pool.box.y, pool.box.width, pool.box.height),
    };
    expect(placeForZone(table, handTarget, "s2", project, layout.id)).toMatchObject({
      zoneId: "hand",
      player: "s2",
    });
    expect(placeForZone(table, poolTarget, "s2", project, layout.id)).not.toHaveProperty("player");
    expect(allPlacementTargets(table).length).toBeGreaterThanOrEqual(table.zones.length);
  });

  it("uses the pointer piece in ordinary zones and the top piece only in piles", () => {
    let project = createDefaultProject();
    const layoutId = project.layouts[0]!.id;
    project = placeOnTable(project, layoutId, "token", { zoneId: "pool" });
    project = placeOnTable(project, layoutId, "token", { zoneId: "stack" });
    project = placeOnTable(project, layoutId, "token", { zoneId: "stack" });
    const state = initializeGame(project, layoutId, createDefaultSeats(), 42, { setup: false }).state;
    const table = layoutTable(state, { viewer: null, view: null, play: false });
    const tableScene = scene(
      table.zones.flatMap((zone) =>
        zone.pieces.map((piece) => ({
          kind: "piece" as const,
          id: `piece:${piece.key}`,
          piece,
          box: piece.box,
          tray: false,
        })),
      ),
    );
    const ordinary = tableScene.items.find(
      (item) => item.kind === "piece" && item.piece.componentId === "token-copy" && item.piece.zoneId === "pool",
    );
    const pileId = project.layouts[0]!.components.filter((piece) => piece.zoneId === "stack").at(-1)!.id;
    const pile = tableScene.items.find(
      (item) => item.kind === "piece" && item.piece.componentId === pileId && item.piece.zoneId === "stack",
    );
    const board = tableScene.items.find(
      (item) => item.kind === "piece" && item.piece.componentId === "board",
    );
    if (ordinary?.kind !== "piece" || pile?.kind !== "piece" || board?.kind !== "piece") {
      throw new Error("Missing drag fixtures");
    }
    const ordinaryDrag = pieceForDrag(tableScene, table, ordinary);
    const pileDrag = pieceForDrag(tableScene, table, pile);
    if (ordinaryDrag === null || pileDrag === null) throw new Error("Missing drag result");
    expect(ordinaryDrag.piece.componentId).toBe("token-copy");
    expect(pileDrag.piece.componentId).toBe(pileId);
    expect(pieceCoversZone(state, table, ordinary)).toBe(false);
    expect(pieceCoversZone(state, table, board)).toBe(true);
  });

  it("detaches hosted zones before deleting their host piece", () => {
    const project = createDefaultProject();
    const layout = project.layouts[0];
    if (layout === undefined) throw new Error("Missing layout");
    const seats = createDefaultSeats();
    const state = initializeGame(project, layout.id, seats, 42, { setup: false }).state;
    const before = layoutTable(state, { viewer: null, view: null, play: false }).zones.find(
      (zone) => zone.definition.id === "board-pool",
    );
    if (before === undefined) throw new Error("Missing board-pool");
    const next = deleteSelection(project, { kind: "placed", id: "board" }, layout.id, seats);
    expect(next.layouts[0]?.components.some((piece) => piece.id === "board")).toBe(false);
    const nextState = initializeGame(next, layout.id, seats, 42, { setup: false }).state;
    const after = layoutTable(nextState, { viewer: null, view: null, play: false }).zones.find(
      (zone) => zone.definition.id === "board-pool",
    );
    expect(after?.definition.host).toEqual({ kind: "table" });
    expect(after?.box.x).toBeCloseTo(before.box.x, 4);
    expect(after?.box.y).toBeCloseTo(before.box.y, 4);
  });

  it("fits the whole project table in Design without changing Play's fit", () => {
    let project = createDefaultProject();
    project.zoneDefinitions = [];
    project.layouts = project.layouts.map((layout) => ({ ...layout, zones: [], components: [] }));
    const layoutId = project.layouts[0]!.id;
    project = addZone(project, "pool", "Tiny", {
      kind: "rectangle",
      x: 250,
      y: 150,
      width: 100,
      height: 100,
    });
    const zoneId = project.zoneDefinitions.at(-1)!.id;
    project = placeOnTable(project, layoutId, "token", { zoneId });
    const state = initializeGame(project, layoutId, createDefaultSeats(), 42, { setup: false }).state;
    const design = layoutTable(state, { viewer: null, view: null, play: false, includeTable: true });
    expect(design.content).toEqual({ x: 0, y: 0, width: 600, height: 400 });
    const play = layoutTable(state, { viewer: null, view: null, play: false });
    expect(play.content.width).toBeLessThan(600);
  });

  it("creates a fitting whole-millimetre zone and finds the next zone", () => {
    const project = createDefaultProject();
    const definition = project.componentDefinitions.find((piece) => piece.id === "card");
    if (definition === undefined) throw new Error("Missing card");
    expect(emptyZoneShape(definition, { x: 10.4, y: 20.6 })).toEqual({
      kind: "rectangle",
      x: -21,
      y: -23,
      width: 63.5,
      height: 88,
    });
    const layout = project.layouts[0];
    if (layout === undefined) throw new Error("Missing layout");
    const state = initializeGame(project, layout.id, createDefaultSeats(), 42, {
      setup: false,
    }).state;
    const table = layoutTable(state, { viewer: null, view: null, play: false });
    const first = table.zones[0];
    if (first === undefined) throw new Error("Missing first zone");
    expect(nextZone(table, first.zoneId)?.zoneId).toBe(table.zones[1]?.zoneId);
    expect(nextZone(table, table.zones.at(-1)!.zoneId)).toBeNull();
  });
});
