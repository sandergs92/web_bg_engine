import type { Point } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { boxInsidePolygon } from "../src/table/geometry.js";
import { placeRegion } from "../src/table/regions.js";
import type { RegionPile } from "../src/table/regions.js";

const square: Point[] = [
  { x: 0, y: 0 },
  { x: 400, y: 0 },
  { x: 400, y: 400 },
  { x: 0, y: 400 },
];

const name = { width: 80, height: 18 };
const limits = { largest: 1.6, smallestHeight: 18 };

function piles(count: number, disc = false): RegionPile[] {
  return Array.from({ length: count }, (_, index) => ({
    width: index === count - 1 && disc ? 40 : 20,
    height: index === count - 1 && disc ? 40 : 20,
    single: index === count - 1 && disc,
  }));
}

function overlaps(
  first: { x: number; y: number; width: number; height: number },
  second: typeof first,
): boolean {
  return (
    first.x < second.x + second.width &&
    second.x < first.x + first.width &&
    first.y < second.y + second.height &&
    second.y < first.y + first.height
  );
}

describe("placeRegion", () => {
  it("places a square name and equally sized, separated piles", () => {
    const result = placeRegion(square, name, piles(4), limits);
    expect(result.name).not.toBeNull();
    expect(result.name!.y + result.name!.height).toBeLessThanOrEqual(400 / 3);
    expect(result.boxes).toHaveLength(4);
    expect(new Set(result.boxes.map((box) => box.width)).size).toBe(1);
    expect(new Set(result.boxes.map((box) => box.height)).size).toBe(1);
    for (const box of result.boxes) {
      expect(boxInsidePolygon(box, square)).toBe(true);
      expect(box.y).toBeGreaterThanOrEqual(result.name!.y + result.name!.height);
    }
    for (let first = 0; first < result.boxes.length; first += 1) {
      for (let second = first + 1; second < result.boxes.length; second += 1) {
        expect(overlaps(result.boxes[first]!, result.boxes[second]!)).toBe(false);
      }
    }
    const ordered = [...result.boxes].sort((a, b) => a.x - b.x);
    for (let index = 1; index < ordered.length; index += 1) {
      const gap = ordered[index]!.x - ordered[index - 1]!.x - ordered[index - 1]!.width;
      expect(gap).toBeCloseTo(ordered[index - 1]!.width / 4, 5);
    }
  });

  it("handles concave L and U shapes without losing finite geometry", () => {
    const lShape: Point[] = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 200 },
      { x: 200, y: 200 },
      { x: 200, y: 400 },
      { x: 0, y: 400 },
    ];
    const uShape: Point[] = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 400 },
      { x: 300, y: 400 },
      { x: 300, y: 100 },
      { x: 100, y: 100 },
      { x: 100, y: 400 },
      { x: 0, y: 400 },
    ];
    for (const polygon of [lShape, uShape]) {
      const result = placeRegion(polygon, name, piles(3), limits);
      expect(result.name).not.toBeNull();
      if (result.name !== null) expect(boxInsidePolygon(result.name, polygon)).toBe(true);
      expect(result.boxes).toHaveLength(3);
      for (const box of result.boxes) {
        expect(Number.isFinite(box.x)).toBe(true);
        expect(Number.isFinite(box.y)).toBe(true);
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
      }
    }
  });

  it("keeps a thin strip and a triangle finite and visible", () => {
    const strip: Point[] = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 1 },
      { x: 0, y: 1 },
    ];
    const triangle: Point[] = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 200, y: 400 },
    ];
    for (const polygon of [strip, triangle]) {
      const result = placeRegion(polygon, name, piles(2), limits);
      expect(result.boxes).toHaveLength(2);
      for (const box of result.boxes) {
        expect(Number.isFinite(box.x + box.y + box.width + box.height)).toBe(true);
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
      }
    }
  });

  it("tries one to six piles with and without a disc deterministically", () => {
    for (let count = 1; count <= 6; count += 1) {
      for (const disc of [false, true]) {
        const input = piles(count, disc);
        const first = placeRegion(square, name, input, limits);
        const second = placeRegion(square, name, input, limits);
        expect(second).toEqual(first);
        expect(first.boxes).toHaveLength(count);
        if (!disc) {
          expect(new Set(first.boxes.map((box) => box.width)).size).toBe(1);
          expect(new Set(first.boxes.map((box) => box.height)).size).toBe(1);
        }
        for (const box of first.boxes) expect(boxInsidePolygon(box, square)).toBe(true);
        for (let firstIndex = 0; firstIndex < first.boxes.length; firstIndex += 1) {
          for (
            let secondIndex = firstIndex + 1;
            secondIndex < first.boxes.length;
            secondIndex += 1
          ) {
            expect(overlaps(first.boxes[firstIndex]!, first.boxes[secondIndex]!)).toBe(false);
          }
        }
      }
    }
  });

  it("avoids supplied boxes and reuses an identical placement", () => {
    const obstacle = { x: 150, y: 150, width: 100, height: 100 };
    const first = placeRegion(square, name, piles(4), limits, [obstacle]);
    for (const box of first.boxes) expect(overlaps(box, obstacle)).toBe(false);
    if (first.name !== null) expect(overlaps(first.name, obstacle)).toBe(false);
    expect(placeRegion(square, name, piles(4), limits, [obstacle])).toBe(first);
  });

  it("freezes a kept answer so caller writes cannot corrupt the next placement", () => {
    const input = piles(4);
    const first = placeRegion(square, name, input, limits);
    const expected = structuredClone(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.boxes)).toBe(true);
    expect(Object.isFrozen(first.boxes[0])).toBe(true);
    expect(first.name !== null && Object.isFrozen(first.name)).toBe(true);
    expect(() => {
      (first.boxes[0] as unknown as { x: number }).x = 999;
    }).toThrow();
    expect(() => {
      (first as unknown as { name: null }).name = null;
    }).toThrow();
    expect(placeRegion(square, name, input, limits)).toEqual(expected);
  });

  it("keeps the thin U six-pile search below four milliseconds without a kept answer", () => {
    const thinU: Point[] = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 400 },
      { x: 390, y: 400 },
      { x: 390, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 400 },
      { x: 0, y: 400 },
    ];
    const input = piles(6);
    const count = 40;
    const start = performance.now();
    for (let index = 0; index < count; index += 1) {
      const shifted = thinU.map((point) => ({ x: point.x + index * 0.000001, y: point.y }));
      placeRegion(shifted, name, input, limits);
    }
    const average = (performance.now() - start) / count;
    expect(average).toBeLessThan(4);
  });

  it("performs one thousand placements quickly", () => {
    const input = piles(6, true);
    const start = performance.now();
    for (let index = 0; index < 1000; index += 1) {
      placeRegion(square, name, input, limits);
    }
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
