import { initializeGame } from "@web-bg/engine";
import type { CardRegionDefinition } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import { startAutomaticRegions } from "../src/design/edits/cardFaces.js";
import {
  fitRegion,
  moveRegion,
  nextRegionAt,
  resizeRegion,
} from "../src/design/cardFace/geometry.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

const card = { width: 63.5, height: 88 };

function region(patch: Partial<CardRegionDefinition> = {}): CardRegionDefinition {
  return {
    id: "region",
    kind: "text",
    x: 2,
    y: 2,
    width: 20,
    height: 8,
    fieldAttributeId: null,
    ...patch,
  };
}

describe("card face region geometry", () => {
  it("clamps without rounding when snapping is off and rounds only while dragging", () => {
    const result = moveRegion(region(), [], card, { x: 0.26, y: -3 }, 1, false);
    expect(result.region).toMatchObject({ x: 2.26, y: 0, width: 20, height: 8 });
    const dragged = moveRegion(
      region(),
      [],
      { width: 1000, height: 1000 },
      { x: 10.26, y: 0 },
      1,
      true,
    );
    expect(dragged.region.x).toBe(12.5);
    const shifted = moveRegion(region({ x: 3.25 }), [], card, { x: 0.5, y: 0 }, 1, false);
    expect(shifted.region.x).toBe(3.75);
    const outside = moveRegion(region({ x: 60, width: 3 }), [], card, { x: 20, y: 0 }, 1, false);
    expect(outside.region.x + outside.region.width).toBeLessThanOrEqual(card.width);
  });

  it("uses alignment guides and preserves the opposite resize edge", () => {
    const aligned = moveRegion(
      region({ width: 10, height: 10 }),
      [region({ id: "other", x: 20, y: 20, width: 10, height: 10 })],
      card,
      { x: 7.8, y: 0 },
      1,
    );
    expect(aligned.region.x).toBe(10);
    expect(aligned.guides.vertical).toEqual([20]);

    const resized = resizeRegion(
      region({ x: 60, y: 80, width: 3, height: 8 }),
      [],
      card,
      "right",
      { x: 20, y: 0 },
      1,
      false,
    );
    expect(resized.region).toMatchObject({ x: 60, y: 80, width: 3.5, height: 8 });
    expect(resized.region.x + resized.region.width).toBe(card.width);
  });

  it("does not round typed geometry or move the opposite resize edge", () => {
    const original = region({ x: 3.25, y: 4.25, width: 10, height: 8 });
    const right = resizeRegion(original, [], card, "right", { x: 1.25, y: 0 }, 1, false);
    expect(right.region.x).toBe(3.25);
    expect(right.region.width).toBe(11.25);
    const left = resizeRegion(original, [], card, "left", { x: -1.25, y: 0 }, 1, false);
    expect(left.region.x + left.region.width).toBe(13.25);
  });

  it("keeps every resize handle inside and on the half-millimetre grid", () => {
    const handles = [
      "top-left",
      "top",
      "top-right",
      "right",
      "bottom-right",
      "bottom",
      "bottom-left",
      "left",
    ] as const;
    for (const handle of handles) {
      const result = resizeRegion(
        region({ x: 60, y: 80, width: 3, height: 8 }),
        [],
        card,
        handle,
        { x: 20, y: 20 },
        1,
        false,
      ).region;
      expect(result.x).toBeGreaterThanOrEqual(0);
      expect(result.y).toBeGreaterThanOrEqual(0);
      expect(result.x + result.width).toBeLessThanOrEqual(card.width);
      expect(result.y + result.height).toBeLessThanOrEqual(card.height);
      for (const value of [result.x, result.y, result.width, result.height]) {
        expect(value * 2).toBe(Math.round(value * 2));
      }
    }
  });

  it("fits new regions and picks overlapping regions from top to bottom", () => {
    const fitted = fitRegion(region({ x: -4, y: 90, width: 100, height: 2 }), card);
    expect(fitted.x).toBe(0);
    expect(fitted.y + fitted.height).toBeLessThanOrEqual(card.height);
    const top = region({ id: "top", x: 2, y: 2, width: 20, height: 20 });
    const bottom = region({ id: "bottom", x: 2, y: 2, width: 20, height: 20 });
    const point = { x: 5, y: 5 };
    expect(nextRegionAt(point, [bottom, top])?.id).toBe("top");
    expect(nextRegionAt(point, [bottom, top], "top")?.id).toBe("bottom");
  });
});

describe("automatic card face conversion", () => {
  it("turns the drawing-only regions into valid real regions", () => {
    const project = createDefaultProject();
    const face = project.cardLayouts?.find((candidate) => candidate.id === "card-layout-standard");
    if (face === undefined) throw new Error("Missing face");
    face.regions = [];
    const piece = project.componentDefinitions.find((candidate) => candidate.id === "card");
    if (piece?.appearance?.kind !== "card") throw new Error("Missing card");
    piece.appearance.front.fields = {};

    const started = startAutomaticRegions(project, face.id, "front");
    const startedFace = started.cardLayouts?.find((candidate) => candidate.id === face.id);
    expect(startedFace?.regions.length).toBeGreaterThan(0);
    expect(startedFace && "automatic" in startedFace).toBe(false);
    expect(
      startedFace?.regions.every(
        (item) =>
          item.x >= 0 &&
          item.y >= 0 &&
          item.x + item.width <= card.width &&
          item.y + item.height <= card.height,
      ),
    ).toBe(true);
    expect(() =>
      initializeGame(started, "layout-default", createDefaultSeats(), 42, { setup: false }),
    ).not.toThrow();
  });
});
