import { describe, expect, it } from "vitest";
import type { ZoneDefinition } from "@web-bg/engine";

import { arrangeCopy } from "../src/table/arrange.js";
import type { Member } from "../src/table/arrange.js";
import type { Box } from "../src/table/layout.js";

function definition(stackEqual = false): ZoneDefinition {
  return {
    id: "town",
    name: "Town",
    type: "row",
    shape: { kind: "rectangle", x: 0, y: 0, width: 300, height: 50 },
    host: { kind: "table" },
    perSeat: true,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
    stackEqual,
  };
}

function member(id: string, definitionId = id, state: string | null = null): Member {
  return {
    source: {
      id,
      definitionId,
      zoneId: "town",
      position: 0,
      cell: null,
      state,
      owner: null,
      attributes: [],
      childZoneIds: [],
    },
    size: { width: 63.5, height: 88 },
    revealed: true,
    placeKnown: true,
    key: id,
    cell: null,
    face: "front",
    back: null,
    look: "normal",
    choosable: true,
  };
}

function place(width: number, height: number): Box {
  return { x: 10, y: 20, width, height };
}

function expectInside(pieces: ReturnType<typeof arrangeCopy>, box: Box): void {
  for (const piece of pieces) {
    expect(piece.box.x).toBeGreaterThanOrEqual(box.x - 0.001);
    expect(piece.box.y).toBeGreaterThanOrEqual(box.y - 0.001);
    expect(piece.box.x + piece.box.width).toBeLessThanOrEqual(box.x + box.width + 0.001);
    expect(piece.box.y + piece.box.height).toBeLessThanOrEqual(box.y + box.height + 0.001);
  }
}

describe("arrangeCopy", () => {
  it("wraps pieces into lines at the largest fitting size", () => {
    const box = place(150, 50);
    const pieces = arrangeCopy(
      definition(),
      box,
      Array.from({ length: 15 }, (_, index) => member(`card-${index}`)),
      1,
    );
    expect(pieces).toHaveLength(15);
    expectInside(pieces, box);
    expect(new Set(pieces.map((piece) => Math.round(piece.box.y))).size).toBeGreaterThan(1);
    for (const piece of pieces) expect(piece.box.width).toBeLessThanOrEqual(63.5);
  });

  it("keeps every wrapped line inside its place", () => {
    for (const width of [50, 100, 150, 300]) {
      for (const height of [30, 50, 100]) {
        for (let count = 1; count <= 20; count += 1) {
          const box = place(width, height);
          const pieces = arrangeCopy(
            definition(),
            box,
            Array.from({ length: count }, (_, index) => member(`card-${index}`)),
            1,
          );
          expectInside(pieces, box);
        }
      }
    }
  });

  it("never makes a copy larger than the own zone", () => {
    const pieces = arrangeCopy(definition(), place(300, 50), [member("one"), member("two")], 0.5);
    for (const piece of pieces) expect(piece.box.width).toBeLessThanOrEqual(31.75);
  });

  it("uses a size step and one line for four cards in a wide place", () => {
    const cards = Array.from({ length: 4 }, (_, index) => ({
      ...member(`card-${index}`),
      size: { width: 90, height: 126 },
    }));
    const pieces = arrangeCopy(definition(), place(270, 100), cards, 1);
    expect(new Set(pieces.map((piece) => Math.round(piece.box.y))).size).toBe(1);
    expect(Math.min(...pieces.map((piece) => piece.scale))).toBeGreaterThan(0.5);
    const left = Math.min(...pieces.map((piece) => piece.box.x));
    const right = Math.max(...pieces.map((piece) => piece.box.x + piece.box.width));
    expect(right - left).toBeGreaterThan(200);
    expectInside(pieces, place(270, 100));
  });

  it("keeps equal piles together and in their original order", () => {
    const pieces = arrangeCopy(
      definition(true),
      place(300, 50),
      [member("a1", "a", "building"), member("a2", "a", "building"), member("b1", "b")],
      1,
    );
    expect(pieces.map((piece) => piece.member.source.id)).toEqual(["a1", "a2", "b1"]);
    expect(pieces.filter((piece) => piece.pile !== undefined)).toHaveLength(2);
    expect(pieces[0]?.pile?.count).toBe(2);
    expect(pieces[0]?.pileTop).toBe(false);
    expect(pieces[1]?.pileTop).toBe(true);
  });
});
