import { initializeGame } from "@web-bg/engine";
import type { GameState } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { createOpenPilesMapProject } from "./fixtures/openPilesMapProject.js";
import { fakeContext } from "./fakeContext.js";
import type { FakeContext } from "./fakeContext.js";
import {
  drawScene,
  pileBadgeBox,
  pileBadgeOverhang,
  pileBadgeSize,
} from "../src/table/draw/index.js";
import { tablePalette } from "../src/theme/palette.js";
import type { Scene, SceneItem } from "../src/table/types.js";

describe("pile badges", () => {
  it("puts card counts half outside the upper-right corner", () => {
    const box = { x: 20, y: 30, width: 100, height: 80 };
    const badge = pileBadgeBox(box, 24, 18, false, 2);
    expect(badge.x + badge.width / 2).toBe(box.x + box.width);
    expect(badge.y + badge.height / 2).toBe(box.y);
  });

  it("overhangs figure counts while limiting their coverage", () => {
    const box = { x: 20, y: 30, width: 100, height: 80 };
    const badge = pileBadgeBox(box, 24, 18, true, 2);
    expect(badge.x + badge.width).toBeGreaterThan(box.x + box.width);
    expect(badge.y + badge.height).toBeGreaterThan(box.y + box.height);
    const overlapWidth = Math.max(
      0,
      Math.min(box.x + box.width, badge.x + badge.width) - Math.max(box.x, badge.x),
    );
    const overlapHeight = Math.max(
      0,
      Math.min(box.y + box.height, badge.y + badge.height) - Math.max(box.y, badge.y),
    );
    expect(overlapWidth * overlapHeight).toBeLessThanOrEqual(box.width * box.height * 0.25);
  });

  it("uses the same readable size and overhang for drawing and footprints", () => {
    const measure = (text: string, size: number): number => text.length * size * 0.55;
    for (const height of [18, 22]) {
      for (const text of ["2", "10"]) {
        const box = { x: 0, y: 0, width: height, height };
        const size = pileBadgeSize(text, measure);
        const badge = pileBadgeBox(box, size.width, size.height, true, 2);
        const overhang = pileBadgeOverhang(box, size.width, size.height, true, 2);
        expect(size.fontSize).toBeGreaterThanOrEqual(12);
        expect(badge.x + badge.width).toBeGreaterThan(box.width);
        expect(badge.y + badge.height).toBeGreaterThan(box.height);
        expect(overhang.right).toBeGreaterThan(0);
        expect(overhang.bottom).toBeGreaterThan(0);
      }
    }
  });
});

function badgeState(): GameState {
  const project = createOpenPilesMapProject(2);
  return structuredClone(
    initializeGame(project, project.layouts[0]!.id, createDefaultSeats(2), 42).state,
  );
}

function drawBadge(height: number, count: number, card: boolean, region = true): FakeContext {
  const state = badgeState();
  const box = { x: 20, y: 30, width: height, height };
  const component = card
    ? state.components.find((candidate) =>
        state.project.componentDefinitions.some(
          (definition) => definition.id === candidate.definitionId && definition.type === "card",
        ),
      )
    : undefined;
  const item: SceneItem = {
    kind: "piece",
    id: "piece:badge",
    box,
    tray: false,
    piece: {
      key: "badge",
      componentId: component?.id ?? null,
      zoneId: "area-1",
      box,
      face: "front",
      cell: null,
      back: null,
      openTop: true,
      pileTop: true,
      ...(region ? { mapPile: true } : {}),
      pile: { key: "badge", count, members: [] },
    },
  };
  const scene: Scene = {
    items: [item],
    camera: { scale: 1, x: 0, y: 0 },
    fit: { scale: 1, x: 0, y: 0 },
    tray: null,
  };
  const fake = fakeContext(200, 200);
  drawScene(
    fake.context,
    scene,
    state,
    { selected: null, hovered: null, focused: null, legalPieces: new Set(), legalTargets: [] },
    tablePalette("light"),
  );
  return fake;
}

describe("pile badge text", () => {
  it("never draws a number badge below 12 px", () => {
    for (const card of [false, true]) {
      for (const height of [18, 22]) {
        for (const count of [2, 10]) {
          const fake = drawBadge(height, count, card);
          const fonts = fake.writes.filter((write) => write.name === "font");
          const font = String(fonts.at(-1)?.value ?? "");
          const size = Number(font.match(/([\d.]+)px/)?.[1]);
          expect(size, `${card ? "card" : "figure"} ${height}px ${count}`).toBeGreaterThanOrEqual(
            12,
          );
        }
      }
    }
  });
});

describe("place of a pile's number", () => {
  function numberHeight(card: boolean, region: boolean): number {
    const fake = drawBadge(40, 2, card, region);
    const text = fake.calls.filter((call) => call.name === "fillText").at(-1);
    return Number(text?.args[2]);
  }

  it("is at the lower right only for figures in a region", () => {
    expect(numberHeight(false, true)).toBeGreaterThan(50);
    expect(numberHeight(false, false)).toBe(30);
    expect(numberHeight(true, true)).toBe(30);
  });
});
