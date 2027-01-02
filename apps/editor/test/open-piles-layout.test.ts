import { apply, initializeGame, viewFor } from "@web-bg/engine";
import type { GameState, Project, SeatId } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { createOpenPilesMapProject } from "./fixtures/openPilesMapProject.js";
import { layoutTable } from "../src/table/layout.js";
import { buildScene } from "../src/table/scene.js";
import { planMotion } from "../src/table/motion.js";

function game(project: Project, count: number): GameState {
  return structuredClone(
    initializeGame(project, project.layouts[0]!.id, createDefaultSeats(count), 42).state,
  );
}

function layoutFor(state: GameState, viewer: SeatId) {
  return layoutTable(state, { viewer, view: viewFor(state, viewer), play: true });
}

function sceneFor(state: GameState, viewer: SeatId) {
  const view = viewFor(state, viewer);
  return buildScene({
    state,
    layout: layoutTable(state, { viewer, view, play: true }),
    view,
    viewer,
    values: view.derivedValues ?? {},
    size: { width: 1440, height: 900 },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    camera: null,
    measure: (text, size, bold) => text.length * size * (bold ? 0.6 : 0.55),
  });
}

function discard(layout: ReturnType<typeof layoutFor>, seat: SeatId) {
  const zone = layout.zones.find((candidate) => candidate.zoneId === `discard::${seat}`);
  if (zone === undefined) throw new Error(`Missing discard ${seat}`);
  return zone;
}

describe("Open piles table proofs", () => {
  it("keeps lower open-top pieces out of every viewer's layout and shows copies", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    for (const viewer of ["s1", "s2"] as const) {
      const layout = layoutFor(state, viewer);
      const piles = layout.zones.filter((zone) => zone.definition.id === "discard");
      expect(piles).toHaveLength(2);
      for (const pile of piles) {
        expect(pile.count).toBe(3);
        expect(pile.pieces).toHaveLength(1);
        expect(pile.pieces[0]?.openTop).toBe(true);
        expect(pile.pieces[0]?.pileCount).toBe(3);
        expect(pile.pieces[0]?.face).toBe("front");
      }
      const json = JSON.stringify(layout);
      for (let seat = 1; seat <= 2; seat += 1) {
        expect(json).not.toContain(`lower-one-s${seat}`);
        expect(json).not.toContain(`lower-two-s${seat}`);
        expect(json).not.toContain(`Lower one Player ${seat}`);
        expect(json).not.toContain(`Lower two Player ${seat}`);
      }
      expect(discard(layout, viewer).pieces[0]?.componentId).toBe(`top-${viewer}`);
    }
  });

  it("keeps Design starting pieces visible while Play redacts lower cards", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    const design = layoutTable(state, { viewer: null, view: null, play: false });
    const designPile = design.zones.find((zone) => zone.zoneId === "discard::s1");
    expect(designPile?.pieces.map((piece) => piece.componentId)).toEqual([
      "lower-one-s1",
      "lower-two-s1",
      "top-s1",
    ]);
    const play = layoutFor(state, "s2");
    expect(discard(play, "s1").pieces.map((piece) => piece.componentId)).toEqual(["top-s1"]);
  });

  it("lays own and copied pools side by side without overlap", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    const layout = layoutFor(state, "s1");
    const own = layout.zones.find((zone) => zone.zoneId === "court::s1")?.pieces;
    const other = layout.zones.find((zone) => zone.zoneId === "court::s2")?.pieces;
    if (own === undefined || other === undefined || own.length !== 2 || other.length !== 2) {
      throw new Error("Missing court pieces");
    }
    const overlaps = (first: (typeof own)[number], second: (typeof own)[number]) =>
      first.box.x < second.box.x + second.box.width &&
      second.box.x < first.box.x + first.box.width &&
      first.box.y < second.box.y + second.box.height &&
      second.box.y < first.box.y + first.box.height;
    expect(overlaps(own[0]!, own[1]!)).toBe(false);
    expect(overlaps(other[0]!, other[1]!)).toBe(false);
    expect(own[0]!.box.width).toBeCloseTo(other[0]!.box.width, 5);
    expect(own[0]!.box.height).toBeCloseTo(other[0]!.box.height, 5);
  });

  it("reveals only the new top when cards move onto and off an open pile", () => {
    const onto = apply(game(createOpenPilesMapProject(2), 2), {
      id: "onto",
      type: "component.move",
      actor: "s2",
      payload: {
        componentId: "public-card",
        toZoneId: "discard::s2",
        position: null,
        cell: null,
      },
    });
    expect(onto.events.some((event) => event.type === "move.applied")).toBe(true);
    const ontoLayout = layoutFor(onto.state, "s2");
    expect(discard(ontoLayout, "s2").pieces.map((piece) => piece.componentId)).toEqual([
      "public-card",
    ]);
    expect(JSON.stringify(ontoLayout)).not.toContain("top-s2");

    const off = apply(game(createOpenPilesMapProject(2), 2), {
      id: "off",
      type: "component.move",
      actor: "s2",
      payload: {
        componentId: "top-s2",
        toZoneId: "area-1",
        position: null,
        cell: null,
      },
    });
    expect(off.events.some((event) => event.type === "move.applied")).toBe(true);
    const offLayout = layoutFor(off.state, "s2");
    expect(discard(offLayout, "s2").pieces.map((piece) => piece.componentId)).toEqual([
      "lower-two-s2",
    ]);
    expect(JSON.stringify(offLayout)).not.toContain("lower-one-s2");
  });

  it("does not animate a covered top as a visible front", () => {
    const beforeState = game(createOpenPilesMapProject(2), 2);
    const before = sceneFor(beforeState, "s2");
    const result = apply(beforeState, {
      id: "cover",
      type: "component.move",
      actor: "s2",
      payload: {
        componentId: "public-card",
        toZoneId: "discard::s2",
        position: null,
        cell: null,
      },
    });
    const motion = planMotion(before, sceneFor(result.state, "s2"), 0);
    expect(motion).not.toBeNull();
    const json = JSON.stringify(motion);
    expect(json).not.toContain("top-s2");
    expect(json).not.toContain("Top Player 2");
  });
});
