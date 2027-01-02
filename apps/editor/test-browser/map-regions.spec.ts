import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Scene } from "../src/table/scene.js";
import { createOpenPilesMapProject } from "../test/fixtures/openPilesMapProject.js";
import { boxInsidePolygon } from "../src/table/geometry.js";
import { pileBadgeBox } from "../src/table/draw/index.js";
import { setTheme } from "./design-acceptance-helpers.js";
import {
  canvasGeometry,
  expectNoDocumentScrolling,
  importProject,
  loadEditor,
  openDesign,
  openPlay,
} from "./helpers.js";

test.setTimeout(300_000);
test.use({ reducedMotion: "reduce" });

async function dismissNewProject(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "New project" });
  if ((await dialog.count()) === 0) return;
  await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  await expect(dialog).toHaveCount(0);
}

async function loadOpenPilesMap(page: Page, count: number, play: boolean): Promise<void> {
  await loadEditor(page, { fixture: false });
  await importProject(page, createOpenPilesMapProject(count), { hook: true });
  await dismissNewProject(page);
  if (play) await openPlay(page);
  else await openDesign(page);
  await dismissNewProject(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__tableScene?.()
            .items.some((item) => item.kind === "zone" && item.zoneId === "area-1") ?? false,
      ),
    )
    .toBe(true);
}

async function expectCanvasStable(page: Page): Promise<void> {
  let previous: string | null = null;
  await expect
    .poll(async () => {
      const current = await page.evaluate(() => {
        const canvas = document.querySelector("canvas");
        return canvas === null ? null : canvas.toDataURL();
      });
      const stable = current !== null && current === previous;
      previous = current;
      return stable;
    })
    .toBe(true);
}

async function currentScene(page: Page): Promise<Scene> {
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    return getScene();
  });
}

test("captures the map regions in Design and Play at both sizes and themes", async ({ page }) => {
  for (const count of [2, 4]) {
    for (const mode of ["design", "play"] as const) {
      // Design folds its list of items on a narrow screen.
      await page.setViewportSize({ width: 1440, height: 900 });
      await loadOpenPilesMap(page, count, mode === "play");
      for (const width of [1440, 1024] as const) {
        for (const scheme of ["light", "dark"] as const) {
          await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
          await setTheme(page, scheme);
          const fit = page.getByRole("button", { name: "Fit", exact: true });
          if ((await fit.count()) > 0) await fit.click();
          await canvasGeometry(page);
          await expectCanvasStable(page);
          await expectNoDocumentScrolling(page);
          await page.screenshot({
            path: `/tmp/king-${mode}-${count}-${width}-${scheme}.png`,
            fullPage: true,
          });
        }
      }
    }
  }
});

test("drawn map boxes stay inside their regions with bounded badges", async ({ page }) => {
  await loadOpenPilesMap(page, 2, true);
  for (const width of [1440, 1024] as const) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
    const fit = page.getByRole("button", { name: "Fit", exact: true });
    if ((await fit.count()) > 0) await fit.click();
    await expectCanvasStable(page);
    const scene = await currentScene(page);
    const minimum = width === 1440 ? 22 : 18;
    for (const zone of scene.items.filter(
      (item) => item.kind === "zone" && item.zoneId.startsWith("area-"),
    )) {
      if (zone.kind !== "zone") continue;
      const label = scene.items.find(
        (item) => item.kind === "label" && item.zoneId === zone.zoneId && item.mapLabel === true,
      );
      expect(label?.kind).toBe("label");
      if (label?.kind === "label") expect(boxInsidePolygon(label.box, zone.polygon)).toBe(true);
      for (const piece of scene.items.filter(
        (item) =>
          item.kind === "piece" && item.piece.zoneId === zone.zoneId && item.motionOnly !== true,
      )) {
        if (piece.kind !== "piece") continue;
        expect(boxInsidePolygon(piece.box, zone.polygon)).toBe(true);
        expect(
          piece.box.height + 0.001,
          `${zone.zoneId}/${piece.piece.key}`,
        ).toBeGreaterThanOrEqual(minimum);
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
