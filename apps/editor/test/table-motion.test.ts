import { apply, initializeGame, viewFor } from "@web-bg/engine";
import type { GameState, Seat, SeatId } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { offeredMoves } from "../src/playMoves.js";
import { samples } from "../src/samples/index.js";
import { layoutTable } from "../src/table/layout.js";
import type { Box } from "../src/table/layout.js";
import { buildScene } from "../src/table/scene.js";
import { planMotion, sceneAt } from "../src/table/motion.js";
import type { Camera } from "../src/table/camera.js";
import type { Scene, ScenePieceItem, SceneZoneItem } from "../src/table/types.js";

const camera: Camera = { scale: 1, x: 0, y: 0 };

function box(x: number, y: number, width = 20, height = 30): Box {
  return { x, y, width, height };
}

function zone(id: string, hidden = false, count = 0): SceneZoneItem {
  return {
    kind: "zone",
    id: `zone:${id}`,
    zoneId: id,
    polygon: [box(0, 0), box(200, 0), box(200, 200), box(0, 200)].map((point) => ({
      x: point.x,
      y: point.y,
    })),
    box: box(0, 0, 200, 200),
    tray: false,
    hidden,
    count,
  };
}

function piece(
  id: string,
  zoneId: string,
  at: Box,
  options: { hidden?: boolean; face?: "front" | "back"; tray?: boolean } = {},
): ScenePieceItem {
  const hidden = options.hidden ?? false;
  return {
    kind: "piece",
    id: `piece:${id}`,
    box: at,
    tray: options.tray ?? false,
    piece: {
      key: id,
      componentId: hidden ? null : id,
      zoneId,
      box: at,
      face: options.face ?? "front",
      cell: null,
      back: null,
    },
  };
}

function scene(items: ScenePieceItem[] | (ScenePieceItem | SceneZoneItem)[], at = camera): Scene {
  return { items, camera: at, fit: at, tray: null };
}

describe("table motion", () => {
  it("travels between zones for 260 ms with an ease-out and an overlay", () => {
    const before = scene([zone("a"), zone("b"), piece("p", "a", box(0, 0))]);
    const after = scene([zone("a"), zone("b"), piece("p", "b", box(100, 50, 40, 60))]);
    const motion = planMotion(before, after, 1000);
    expect(motion?.items).toHaveLength(1);
    expect(motion?.items[0]).toMatchObject({
      from: box(0, 0),
      to: box(100, 50, 40, 60),
      delay: 0,
      turn: false,
      overlay: true,
    });
    expect(motion?.end).toBe(1260);
    const middle = sceneAt(after, motion!, 1130);
    expect(middle.moving[0]?.box).toEqual(box(87.5, 43.75, 37.5, 56.25));
    expect(middle.scene.items.some((item) => item.kind === "piece")).toBe(false);
    expect(sceneAt(after, motion!, 1260)).toEqual({ scene: after, moving: [] });
  });

  it("uses table millimetres for camera changes and ignores small or size-only changes", () => {
    const before = scene([piece("p", "a", box(10, 10))]);
    const movedCamera: Camera = { scale: 2, x: 100, y: 100 };
    const after = scene([piece("p", "a", box(120, 120, 40, 60))], movedCamera);
    expect(planMotion(before, after, 0)).toBeNull();
    const small = scene([piece("p", "a", box(13, 10))]);
    expect(planMotion(before, small, 0)).toBeNull();
    const resized = scene([piece("p", "a", box(0, 0, 40, 50))]);
    expect(planMotion(before, resized, 0)).toBeNull();
    const trayBefore = scene([piece("p", "a", box(10, 10), { tray: true })]);
    const trayAfter = scene([piece("p", "a", box(20, 10), { tray: true })], movedCamera);
    expect(planMotion(trayBefore, trayAfter, 0)).not.toBeNull();
  });

  it("turns a card through a zero-width midpoint and changes its face", () => {
    const before = scene([zone("a"), zone("b"), piece("p", "a", box(0, 0))]);
    const after = scene([zone("a"), zone("b"), piece("p", "b", box(100, 0), { face: "back" })]);
    const motion = planMotion(before, after, 0)!;
    expect(motion.items[0]?.turn).toBe(true);
    expect(sceneAt(after, motion, 65).moving[0]?.item.piece.face).toBe("front");
    expect(sceneAt(after, motion, 130).moving[0]?.box.width).toBe(0);
    expect(sceneAt(after, motion, 195).moving[0]?.item.piece.face).toBe("back");
  });

  it("returns the final scene immediately when reduced motion is requested", () => {
    const before = scene([zone("a"), zone("b"), piece("p", "a", box(0, 0))]);
    const after = scene([zone("a"), zone("b"), piece("p", "b", box(100, 0))]);
    const motion = planMotion(before, after, 0)!;
    expect(sceneAt(after, motion, 0, true)).toEqual({ scene: after, moving: [] });
  });

  it("staggers scene order by 40 ms and caps the whole plan at 600 ms", () => {
    const beforePieces = Array.from({ length: 20 }, (_, index) =>
      piece(`p${index}`, "a", box(index * 30, 0)),
    );
    const afterPieces = beforePieces.map((item, index) => ({
      ...item,
      box: box(index * 30, 100),
      piece: { ...item.piece, box: box(index * 30, 100) },
    }));
    const before = scene([zone("a"), ...beforePieces]);
    const after = scene([zone("a"), ...afterPieces]);
    const motion = planMotion(before, after, 500)!;
    expect(motion.items[0]?.delay).toBe(0);
    expect(motion.items[1]?.delay).toBeLessThan(40);
    expect(motion.end - motion.start).toBe(600);
    const during = sceneAt(after, motion, 800);
    expect(during.scene.items.some((item) => item.kind === "piece" && item.id === "piece:p0")).toBe(
      true,
    );
    expect(during.moving.some((piece) => piece.item.id === "piece:p0")).toBe(false);
    const threeBefore = scene([zone("a"), ...beforePieces.slice(0, 3)]);
    const threeAfter = scene([zone("a"), ...afterPieces.slice(0, 3)]);
    expect(planMotion(threeBefore, threeAfter, 0)?.items.map((item) => item.delay)).toEqual([
      0, 40, 80,
    ]);
  });

  it("starts a visible draw from the one hidden pile as a back and turns it over", () => {
    const hiddenA = piece("back-a", "deck", box(0, 0), { hidden: true });
    const hiddenB = piece("back-b", "deck", box(2, 2), { hidden: true });
    const before = scene([zone("deck", true, 2), hiddenA, hiddenB]);
    const after = scene([
      zone("deck", true, 1),
      hiddenA,
      zone("hand"),
      piece("drawn", "hand", box(100, 100)),
    ]);
    const motion = planMotion(before, after, 0)!;
    const draw = motion.items.find((item) => item.item.piece.componentId === "drawn");
    expect(draw?.turn).toBe(true);
    expect(draw?.from).toEqual(hiddenB.box);
    expect(draw?.fromItem?.piece.componentId).toBeNull();
    expect(draw?.toItem?.piece.componentId).toBe("drawn");
    expect(sceneAt(after, motion, 65).moving[0]?.item.piece.componentId).toBeNull();
  });

  it("fades an unclear origin for 160 ms and never animates hidden-to-hidden backs", () => {
    const before = scene([
      zone("deck", true, 1),
      zone("other", true, 1),
      piece("a", "deck", box(0, 0), { hidden: true }),
      piece("b", "other", box(20, 0), { hidden: true }),
    ]);
    const after = scene([
      zone("deck", true, 0),
      zone("other", true, 0),
      zone("hand"),
      piece("drawn", "hand", box(100, 100)),
    ]);
    const fade = planMotion(before, after, 0)!;
    expect(fade.items[0]?.fade).toBe("in");
    expect(fade.end).toBe(160);
    expect(sceneAt(after, fade, 80).moving[0]?.item.opacity).toBe(0.875);
    const hiddenBefore = scene([
      zone("deck", true, 1),
      zone("hand", true, 0),
      piece("same", "deck", box(0, 0), { hidden: true }),
    ]);
    const hiddenAfter = scene([
      zone("deck", true, 0),
      zone("hand", true, 1),
      piece("same", "hand", box(100, 100), { hidden: true }),
    ]);
    expect(planMotion(hiddenBefore, hiddenAfter, 0)).toBeNull();
  });

  it("turns a visible piece into the top back of one hidden destination", () => {
    const before = scene([zone("hand"), piece("p", "hand", box(0, 0))]);
    const after = scene([
      zone("hand"),
      zone("deck", true, 1),
      piece("back", "deck", box(100, 100), { hidden: true }),
    ]);
    const motion = planMotion(before, after, 0)!;
    expect(motion.items[0]).toMatchObject({ turn: true, overlay: true });
    expect(motion.items[0]?.toItem?.piece.componentId).toBeNull();
    expect(motion.items[0]?.to).toEqual(box(100, 100));
  });

  it("plans a Regicide draw for its viewer without exposing it to the other seat", () => {
    const sample = samples.find((candidate) => candidate.id === "regicide");
    if (sample === undefined) throw new Error("Missing Regicide");
    const seats: Seat[] = ["s1", "s2"].map((id) => ({
      id,
      kind: "human",
      displayName: id,
      attributes: [],
    }));
    const initial = initializeGame(sample.load(), "regicide-layout", seats, 42).state;
    const sceneFor = (state: GameState, viewer: SeatId) => {
      const view = viewFor(state, viewer);
      const layout = layoutTable(state, { viewer, view, play: true });
      return buildScene({
        state,
        layout,
        view,
        viewer,
        values: view.derivedValues ?? {},
        size: { width: 1200, height: 800 },
        insets: { top: 12, right: 12, bottom: 12, left: 12 },
        camera: null,
        measure: (text, size) => text.length * size * 0.55,
      });
    };
    const initialLayout = layoutTable(initial, {
      viewer: "s1",
      view: viewFor(initial, "s1"),
      play: true,
    });
    const diamond = initialLayout.zones
      .flatMap((zone) => zone.pieces)
      .find(
        (piece) =>
          piece.zoneId === "hand::s1" && piece.componentId?.startsWith("diamonds-") === true,
      );
    const move = offeredMoves(initial, "s1").find(
      (candidate) =>
        candidate.type === "component.move" &&
        candidate.payload.componentId === diamond?.componentId,
    );
    if (move === undefined) throw new Error("Missing a Diamonds play");
    const after = apply(initial, move).state;
    const beforeView = viewFor(initial, "s1");
    const afterView = viewFor(after, "s1");
    const beforeIds = new Set(
      layoutTable(initial, { viewer: "s1", view: beforeView, play: true })
        .zones.flatMap((zone) => zone.pieces)
        .flatMap((piece) => (piece.componentId === null ? [] : [piece.componentId])),
    );
    const drawn = layoutTable(after, { viewer: "s1", view: afterView, play: true })
      .zones.flatMap((zone) => zone.pieces)
      .find(
        (piece) =>
          piece.zoneId === "hand::s1" &&
          piece.componentId !== null &&
          !beforeIds.has(piece.componentId),
      );
    if (drawn?.componentId == null) throw new Error("Missing the drawn card");
    const ownMotion = planMotion(sceneFor(initial, "s1"), sceneFor(after, "s1"), 0);
    const ownDraw = ownMotion?.items.find(
      (item) => item.toItem?.piece.componentId === drawn.componentId,
    );
    expect(ownDraw?.turn).toBe(true);
    expect(ownDraw?.fromItem?.piece.componentId).toBeNull();
    const otherMotion = planMotion(sceneFor(initial, "s2"), sceneFor(after, "s2"), 0);
    expect(
      otherMotion?.items.some(
        (item) =>
          item.toItem?.piece.zoneId === "hand::s1" || item.fromItem?.piece.zoneId === "hand::s1",
      ),
    ).toBe(false);
    expect(JSON.stringify(otherMotion ?? null)).not.toContain(drawn.componentId);
  });
});
