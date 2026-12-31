import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Box } from "../src/table/layout.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import { createPilesProject } from "../test/fixtures/otherPlacesProject.js";
import {
  canvasGeometry,
  clientPoint,
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
} from "./helpers.js";
import { setTheme } from "./design-acceptance-helpers.js";

test.setTimeout(300_000);

async function dismissNewProject(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "New project" });
  if ((await dialog.count()) === 0) return;
  await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  await expect(dialog).toHaveCount(0);
}

async function loadPiles(page: Page, count: number): Promise<void> {
  await loadEditor(page, { fixture: false });
  await page.waitForFunction(() => typeof window.__openTestProject === "function");
  await page.evaluate(async (project) => {
    await window.__openTestProject!(project);
  }, createPilesProject(count));
  const discard = page.getByRole("dialog", { name: "Discard your changes?" });
  if (await discard.isVisible()) {
    await discard.getByRole("button", { name: "Discard and open", exact: true }).click();
  }
  await expect(
    page.getByRole("button", { name: "Project: Piles fixture", exact: true }),
  ).toBeVisible();
  await dismissNewProject(page);
  await openPlay(page);
  await dismissNewProject(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__tableScene?.()
            .items.some((item) => item.kind === "zone" && item.zoneId === "town::s2") ?? false,
      ),
    )
    .toBe(true);
}

async function currentScene(page: Page): Promise<Scene> {
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    return getScene();
  });
}

async function clickProxy(page: Page, proxy: ReturnType<Page["locator"]>): Promise<void> {
  const box = await proxy.boundingBox();
  if (box === null) throw new Error("Missing table proxy");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function proxyIndex(page: Page, box: Box): Promise<number> {
  return page.locator('[data-table-proxy="true"]').evaluateAll((elements, expected) => {
    return elements.findIndex((element) => {
      const candidate = element as HTMLButtonElement;
      return (
        Math.abs(Number.parseFloat(candidate.style.left) - expected.x) < 1 &&
        Math.abs(Number.parseFloat(candidate.style.top) - expected.y) < 1 &&
        Math.abs(Number.parseFloat(candidate.style.width) - expected.width) < 1 &&
        Math.abs(Number.parseFloat(candidate.style.height) - expected.height) < 1
      );
    });
  }, box);
}

function pileTop(scene: Scene, key: string): Extract<SceneItem, { kind: "piece" }> {
  const item = scene.items.find(
    (candidate) =>
      candidate.kind === "piece" &&
      candidate.piece.pileTop === true &&
      candidate.piece.pile?.key.includes(key),
  );
  if (item?.kind !== "piece") throw new Error(`Missing ${key} pile`);
  return item;
}

test("captures piles and clause text at both sizes and themes", async ({ page }) => {
  for (const count of [2, 4]) {
    await loadPiles(page, count);
    for (const width of [1440, 1024] as const) {
      for (const scheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
        await setTheme(page, scheme);
        const fit = page.getByRole("button", { name: "Fit", exact: true });
        if ((await fit.count()) > 0) await fit.click();
        await page.waitForTimeout(100);
        await page.screenshot({
          path: `/tmp/piles-${count}-${width}-${scheme}.png`,
          fullPage: true,
        });
        await expectNoDocumentScrolling(page);
      }
    }
  }
  await loadPiles(page, 2);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: /^Player 2/ }).click();
  for (const width of [1440, 1024] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      await setTheme(page, scheme);
      await page.waitForTimeout(100);
      await page.screenshot({
        path: `/tmp/piles-view-${width}-${scheme}.png`,
        fullPage: true,
      });
    }
  }
});

test("pile choices work by mouse and keyboard with anonymous back tooltips", async ({ page }) => {
  await loadPiles(page, 2);
  const scene = await currentScene(page);
  const wheat = pileTop(scene, "wheat");
  const index = await proxyIndex(page, wheat.box);
  expect(index).toBeGreaterThanOrEqual(0);
  const proxy = page.locator('[data-table-proxy="true"]').nth(index);
  await expect(proxy).toHaveAttribute("aria-label", /Wheat, 3 pieces/);
  await expect(proxy).toHaveAttribute("aria-label", /1 of 3 chosen/);
  await clickProxy(page, proxy);
  await expect(proxy).toHaveAttribute("aria-label", /2 of 3 chosen/);
  await proxy.focus();
  await page.keyboard.press("Enter");
  await expect(proxy).toHaveAttribute("aria-label", /3 of 3 chosen/);
  await page.screenshot({ path: "/tmp/piles-selection.png", fullPage: true });

  const html = await page.content();
  expect(html).not.toContain("hidden-same");
  expect(html).not.toContain("hidden-different");
  expect(html).not.toContain("Other secret");
  expect(JSON.stringify(scene)).not.toContain("hidden-same");
  expect(JSON.stringify(scene)).not.toContain("hidden-different");
  const hidden = scene.items.find(
    (item) =>
      item.kind === "piece" &&
      item.piece.componentId === null &&
      item.piece.pileTop === true &&
      item.piece.pile?.count === 2,
  );
  if (hidden?.kind !== "piece") throw new Error("Missing hidden back pile");
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const geometry = await canvasGeometry(page);
  const point = clientPoint(geometry, {
    x: hidden.box.x + hidden.box.width / 2,
    y: hidden.box.y + hidden.box.height / 2,
  });
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(500);
  await expect(page.getByRole("tooltip")).toHaveText("Face-down card");
});
