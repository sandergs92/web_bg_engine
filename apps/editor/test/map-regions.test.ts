import { initializeGame, viewFor } from "@web-bg/engine";
import type { GameState, Point, Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { createOpenPilesMapProject } from "./fixtures/openPilesMapProject.js";
import { boxInsidePolygon, centroid } from "../src/table/geometry.js";
import { layoutTable } from "../src/table/layout.js";
import { buildScene, mapFootprint } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import { makeAnnotations } from "../src/table/labels.js";
import type { ScreenZone } from "../src/table/types.js";
import {
  drawScene,
  pileBadgeBox,
  pileBadgeOverhang,
  pileBadgeSize,
} from "../src/table/draw/index.js";
import { tablePalette } from "../src/theme/palette.js";
import { fakeContext } from "./fakeContext.js";

function game(project: Project, count: number): GameState {
  return structuredClone(
    initializeGame(project, project.layouts[0]!.id, createDefaultSeats(count), 42).state,
  );
}

function sceneFor(state: GameState, width: number, height: number): Scene {
  const view = viewFor(state, "s1");
  return buildScene({
    state,
    layout: layoutTable(state, { viewer: "s1", view, play: true }),
    view,
    viewer: "s1",
    values: {},
    size: { width, height },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    camera: null,
    measure: (text, size, bold) => text.length * size * (bold ? 0.6 : 0.55),
  });
}

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function edgesTouch(a: Point, b: Point, c: Point, d: Point): boolean {
  if (Math.abs(cross(a, b, c)) > 0.001 || Math.abs(cross(a, b, d)) > 0.001) return false;
  const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  const first = horizontal ? [a.x, b.x] : [a.y, b.y];
  const second = horizontal ? [c.x, d.x] : [c.y, d.y];
  return (
    Math.max(Math.min(...first), Math.min(...second)) <
    Math.min(Math.max(...first), Math.max(...second)) - 0.001
  );
}

function polygonsTouch(first: readonly Point[], second: readonly Point[]): boolean {
  return first.some((point, index) => {
    const next = first[(index + 1) % first.length]!;
    return second.some((other, otherIndex) => {
      const otherNext = second[(otherIndex + 1) % second.length]!;
      return edgesTouch(point, next, other, otherNext);
    });
  });
}

describe("map regions", () => {
  it("has eight irregular touching shapes in three rows of different sizes", () => {
    const project = createOpenPilesMapProject(2);
    const state = game(project, 2);
    const layout = layoutTable(state, { viewer: null, view: null, play: false });
    const regions = layout.zones.filter((zone) => zone.definition.shape.kind === "polygon");
    expect(regions).toHaveLength(8);
    expect(regions.every((zone) => zone.polygon.length >= 5 && zone.polygon.length <= 9)).toBe(
      true,
    );
    expect(
      new Set(regions.map((zone) => Math.round(zone.box.width * zone.box.height))).size,
    ).toBeGreaterThan(1);
    const allPoints = regions.flatMap((zone) => zone.polygon);
    const xs = allPoints.map((point) => point.x);
    const ys = allPoints.map((point) => point.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(450);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(550);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(520);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(600);
    for (const region of regions) {
      const neighbours = regions.filter(
        (other) => other.zoneId !== region.zoneId && polygonsTouch(region.polygon, other.polygon),
      );
      expect(neighbours.length).toBeGreaterThanOrEqual(2);
    }
    const top = regions.filter((zone) => [2, 3, 4].includes(Number(zone.zoneId.split("-")[1])));
    const middle = regions.filter((zone) => [5, 6, 7].includes(Number(zone.zoneId.split("-")[1])));
    const bottom = regions.filter((zone) => [1, 8].includes(Number(zone.zoneId.split("-")[1])));
    expect(top).toHaveLength(3);
    expect(middle).toHaveLength(3);
    expect(bottom).toHaveLength(2);
  });

  it("keeps drawn figures and names inside their polygons at both sizes", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    for (const { width, height, minimum } of [
      { width: 1440, height: 900, minimum: 22 },
      { width: 900, height: 768, minimum: 18 },
    ]) {
      const scene = sceneFor(state, width, height);
      for (const zone of scene.items.filter(
        (item): item is Extract<SceneItem, { kind: "zone" }> =>
          item.kind === "zone" && item.zoneId.startsWith("area-"),
      )) {
        const label = scene.items.find(
          (item) => item.kind === "label" && item.zoneId === zone.zoneId && item.mapLabel === true,
        );
        expect(label?.kind).toBe("label");
        if (label?.kind === "label") expect(boxInsidePolygon(label.box, zone.polygon)).toBe(true);
        for (const piece of scene.items.filter(
          (item): item is Extract<SceneItem, { kind: "piece" }> =>
            item.kind === "piece" && item.piece.zoneId === zone.zoneId && item.motionOnly !== true,
        )) {
          expect(boxInsidePolygon(piece.box, zone.polygon)).toBe(true);
          expect(piece.box.height + 0.001).toBeGreaterThanOrEqual(minimum);
          if (piece.piece.mapPile === true) {
            const badge = pileBadgeBox(piece.box, 24, 18, true, 2);
            const overlapWidth = Math.max(
              0,
              Math.min(piece.box.x + piece.box.width, badge.x + badge.width) -
                Math.max(piece.box.x, badge.x),
            );
            const overlapHeight = Math.max(
              0,
              Math.min(piece.box.y + piece.box.height, badge.y + badge.height) -
                Math.max(piece.box.y, badge.y),
            );
            expect(overlapWidth * overlapHeight).toBeLessThanOrEqual(
              piece.box.width * piece.box.height * 0.25 + 0.001,
            );
            expect(badge.x + badge.width).toBeGreaterThan(piece.box.x + piece.box.width);
            expect(badge.y + badge.height).toBeGreaterThan(piece.box.y + piece.box.height);
          }
        }
      }
    }
  });

  it("contains pile plates and lower pieces in the region footprint", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    for (const { width, height } of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
    ]) {
      const scene = sceneFor(state, width, height);
      for (const zone of scene.items.filter(
        (item): item is Extract<SceneItem, { kind: "zone" }> =>
          item.kind === "zone" && item.zoneId.startsWith("area-"),
      )) {
        const tops = scene.items.filter(
          (item) =>
            item.kind === "piece" &&
            item.piece.zoneId === zone.zoneId &&
            item.piece.mapPile === true &&
            item.piece.pileTop === true,
        );
        for (const top of tops) {
          if (top.kind !== "piece" || top.piece.pile === undefined) continue;
          const members = scene.items.filter(
            (item) =>
              item.kind === "piece" &&
              item.piece.zoneId === zone.zoneId &&
              item.piece.pile?.key === top.piece.pile?.key,
          );
          const boxes = members.flatMap((item) => (item.kind === "piece" ? [item.box] : []));
          const plate = Math.min(6, top.box.width * 0.12);
          const count = top.piece.pile.count;
          const size = pileBadgeSize(
            String(count),
            (text, fontSize, bold) => text.length * fontSize * (bold ? 0.6 : 0.55),
          );
          const badge = pileBadgeBox(top.box, size.width, size.height, true, 2);
          const right = Math.max(
            top.box.x + top.box.width + plate,
            badge.x + badge.width,
            ...boxes.map((box) => box.x + box.width),
          );
          const bottom = Math.max(
            top.box.y + top.box.height + plate,
            badge.y + badge.height,
            ...boxes.map((box) => box.y + box.height),
          );
          const footprint = {
            x: top.box.x,
            y: top.box.y,
            width: right - top.box.x,
            height: bottom - top.box.y,
          };
          expect(boxInsidePolygon(footprint, zone.polygon)).toBe(true);
        }
      }
    }
  });

  it("reserves small-figure badge overhang in the map footprint", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    const measure = (text: string, size: number, bold: boolean): number =>
      text.length * size * (bold ? 0.6 : 0.55);
    for (const height of [18, 22]) {
      for (const count of [2, 10]) {
        const box = { x: 0, y: 0, width: height, height };
        const top: ScreenZone["pieces"][number] = {
          layout: {
            key: "pile",
            componentId: null,
            zoneId: "area-1",
            box,
            face: "front",
            cell: null,
            back: null,
            mapPile: true,
            pileTop: true,
            pile: { key: "pile", count, members: [] },
          },
          box,
          tray: false,
        };
        const footprint = mapFootprint({ key: "pile", pieces: [top], top }, state, 1, measure);
        const size = pileBadgeSize(String(count), measure);
        const overhang = pileBadgeOverhang(box, size.width, size.height, true, 2);
        expect(footprint.extraRight).toBeGreaterThanOrEqual(overhang.right);
        expect(footprint.extraBottom).toBeGreaterThanOrEqual(overhang.bottom);
        expect(footprint.pile.width).toBeCloseTo(height + Math.max(6, overhang.right), 5);
        expect(footprint.pile.height).toBeCloseTo(height + Math.max(6, overhang.bottom), 5);
      }
    }
  });

  it("keeps names above regions with two or more figures", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    const scene = sceneFor(state, 1440, 900);
    for (const zone of scene.items.filter(
      (item) => item.kind === "zone" && item.zoneId.startsWith("area-"),
    )) {
      if (zone.kind !== "zone") continue;
      const label = scene.items.find(
        (item) => item.kind === "label" && item.zoneId === zone.zoneId && item.mapLabel === true,
      );
      const pieces = scene.items.filter(
        (item) =>
          item.kind === "piece" && item.piece.zoneId === zone.zoneId && item.motionOnly !== true,
      );
      if (label?.kind !== "label" || pieces.length < 2) continue;
      const firstFigureY = Math.min(
        ...pieces.map((piece) => (piece.kind === "piece" ? piece.box.y : Number.POSITIVE_INFINITY)),
      );
      expect(label.box.y + label.box.height).toBeLessThanOrEqual(firstFigureY);
    }
  });

  it("moves lower pile members with their top box", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    const scene = sceneFor(state, 1440, 900);
    const tops = scene.items.filter(
      (item) =>
        item.kind === "piece" &&
        item.piece.zoneId === "area-1" &&
        item.piece.pileTop === true &&
        item.piece.pile !== undefined,
    );
    expect(tops.length).toBe(3);
    for (const top of tops) {
      if (top.kind !== "piece" || top.piece.pile === undefined) continue;
      const lower = scene.items.filter(
        (item) =>
          item.kind === "piece" &&
          item.piece.zoneId === "area-1" &&
          item.piece.pile?.key === top.piece.pile?.key &&
          item.piece.pileTop === false,
      );
      expect(lower.length).toBeGreaterThan(0);
      for (const piece of lower) {
        if (piece.kind !== "piece") continue;
        expect(piece.box.x).toBeGreaterThan(top.box.x);
        expect(piece.box.y).toBeGreaterThan(top.box.y);
        expect(piece.box.width).toBe(top.box.width);
        expect(piece.box.height).toBe(top.box.height);
      }
    }
  });

  it("centres pile groups in at most two rows, with singles below", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    const scene = sceneFor(state, 1440, 900);
    for (const zone of scene.items.filter(
      (item) => item.kind === "zone" && item.zoneId.startsWith("area-"),
    )) {
      if (zone.kind !== "zone") continue;
      const pieces = scene.items.filter(
        (item) =>
          item.kind === "piece" && item.piece.zoneId === zone.zoneId && item.motionOnly !== true,
      );
      if (pieces.length < 2) continue;
      const rowsFor = (items: typeof pieces): Map<number, typeof pieces> => {
        const rows = new Map<number, typeof pieces>();
        for (const piece of items) {
          if (piece.kind !== "piece") continue;
          const key = Math.round(piece.box.y);
          rows.set(key, [...(rows.get(key) ?? []), piece]);
        }
        return rows;
      };
      const pilePieces = pieces.filter(
        (piece) => piece.kind === "piece" && piece.piece.mapSingle !== true,
      );
      const singlePieces = pieces.filter(
        (piece) => piece.kind === "piece" && piece.piece.mapSingle === true,
      );
      const pileRows = [...rowsFor(pilePieces).entries()].sort((a, b) => a[0] - b[0]);
      const singleRows = [...rowsFor(singlePieces).entries()].sort((a, b) => a[0] - b[0]);
      expect(pileRows.length).toBeLessThanOrEqual(2);
      expect(singleRows.length).toBeLessThanOrEqual(1);
      if (pileRows.length === 2) {
        expect(pileRows[0]![1].length).toBeGreaterThanOrEqual(pileRows[1]![1].length);
      }
      if (pileRows.length > 0 && singleRows.length > 0) {
        expect(singleRows[0]![0]).toBeGreaterThanOrEqual(pileRows.at(-1)![0]);
      }
      for (const [, row] of rowsFor(pieces)) {
        const sorted = [...row].sort((a, b) =>
          a.kind === "piece" && b.kind === "piece" ? a.box.x - b.box.x : 0,
        );
        for (let index = 1; index < sorted.length; index += 1) {
          const previous = sorted[index - 1]!;
          const current = sorted[index]!;
          if (previous.kind !== "piece" || current.kind !== "piece") continue;
          const gap = current.box.x - (previous.box.x + previous.box.width);
          expect(gap).toBeGreaterThanOrEqual(-previous.box.width / 3 - 0.001);
        }
      }
      const centre = centroid(zone.polygon);
      const averageX =
        pieces.reduce(
          (sum, piece) => sum + (piece.kind === "piece" ? piece.box.x + piece.box.width / 2 : 0),
          0,
        ) / pieces.length;
      expect(Math.abs(averageX - centre.x)).toBeLessThan(zone.box.width * 0.35);
    }
  });

  it("keeps figures clear of a card zone inside a region", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    const scene = sceneFor(state, 1024, 768);
    const pubZone = scene.items.find((item) => item.kind === "zone" && item.zoneId === "pub");
    if (pubZone?.kind !== "zone") throw new Error("Missing Pub zone");
    const figures = scene.items.filter(
      (item) =>
        item.kind === "piece" &&
        item.piece.zoneId === "area-3" &&
        item.piece.key.startsWith("area-3-"),
    );
    expect(figures.length).toBeGreaterThan(0);
    for (const figure of figures) {
      if (figure.kind !== "piece") continue;
      const box = figure.box;
      const obstacle = pubZone.box;
      const overlap =
        box.x < obstacle.x + obstacle.width &&
        obstacle.x < box.x + box.width &&
        box.y < obstacle.y + obstacle.height &&
        obstacle.y < box.y + box.height;
      expect(overlap).toBe(false);
    }
  });

  it("shortens other-player labels from full to compact to an ellipsis", () => {
    const state = game(createOpenPilesMapProject(4), 4);
    const view = viewFor(state, "s1");
    const layout = layoutTable(state, { viewer: "s1", view, play: true });
    const layoutZone = layout.zones.find((zone) => zone.zoneId === "discard::s2");
    if (layoutZone === undefined) throw new Error("Missing the other player's discard");
    const zone: ScreenZone = {
      layout: layoutZone,
      box: { ...layoutZone.box },
      polygon: layoutZone.polygon,
      cells: [],
      pieces: [],
      tray: false,
    };
    const labelAt = (width: number) => {
      zone.box = { ...zone.box, width };
      const annotation = makeAnnotations([zone], (text, size) => text.length * size).find(
        (candidate) => candidate.zoneId === zone.layout.zoneId && candidate.item.kind === "label",
      );
      return annotation?.item.kind === "label" ? annotation.item : null;
    };
    expect(labelAt(500)?.text).toBe("Player 2's Discard");
    expect(labelAt(120)?.text).toBe("Discard");
    expect(labelAt(35)?.text).toContain("…");
    expect(labelAt(35)?.text).not.toMatch(/P\\d/);
  });

  it("uses semibold map names and only region-coloured halos", () => {
    const state = game(createOpenPilesMapProject(2), 2);
    const scene = sceneFor(state, 1440, 900);
    const palette = tablePalette("light");
    const fake = fakeContext(1440, 900);
    drawScene(
      fake.context,
      scene,
      state,
      { selected: null, hovered: null, focused: null, legalPieces: new Set(), legalTargets: [] },
      palette,
    );
    expect(
      fake.writes.some((write) => write.name === "font" && String(write.value).startsWith("600 ")),
    ).toBe(true);
    const haloLabels = new Set(
      scene.items
        .filter((item) => item.kind === "label" && item.mapLabel === true && item.halo === true)
        .map((item) => (item.kind === "label" ? item.text : "")),
    );
    for (const call of fake.calls.filter((call) => call.name === "strokeText")) {
      expect(haloLabels.has(String(call.args[0]))).toBe(true);
    }
    if (haloLabels.size > 0) {
      expect(
        fake.writes.some((write) => write.name === "strokeStyle" && write.value === palette.zone),
      ).toBe(true);
    } else {
      expect(fake.calls.some((call) => call.name === "strokeText")).toBe(false);
    }
  });
});
