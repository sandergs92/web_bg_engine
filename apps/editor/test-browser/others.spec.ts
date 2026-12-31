import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Box } from "../src/table/layout.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import { createOtherPlacesProject } from "../test/fixtures/otherPlacesProject.js";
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

async function importOthers(page: Page, count: number): Promise<void> {
  await page.waitForFunction(() => typeof window.__openTestProject === "function");
  await page.evaluate(async (project) => {
    await window.__openTestProject!(project);
  }, createOtherPlacesProject(count));
  const discard = page.getByRole("dialog", { name: "Discard your changes?" });
  if (await discard.isVisible()) {
    await discard.getByRole("button", { name: "Discard and open", exact: true }).click();
  }
  await expect(
    page.getByRole("button", { name: "Project: Other places fixture", exact: true }),
  ).toBeVisible();
  await dismissNewProject(page);
}

async function loadOthers(page: Page, count: number): Promise<void> {
  await loadEditor(page, { fixture: false });
  await importOthers(page, count);
  await expect(
    page.getByRole("button", { name: "Project: Other places fixture", exact: true }),
  ).toBeVisible();
  await dismissNewProject(page);
  await openPlay(page);
  await dismissNewProject(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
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

async function drawnScene(page: Page): Promise<Scene> {
  return page.evaluate(() => {
    const getScene = window.__tableDrawnScene;
    if (getScene === undefined) throw new Error("The drawn scene is unavailable.");
    return getScene();
  });
}

function itemWithPiece(scene: Scene, id: string): Extract<SceneItem, { kind: "piece" }> {
  const item = scene.items.find(
    (candidate) => candidate.kind === "piece" && candidate.piece.componentId === id,
  );
  if (item?.kind !== "piece") throw new Error(`Missing visible piece ${id}.`);
  return item;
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

test("captures other places for 2, 3 and 4 players, both sizes, themes and a new view", async ({
  page,
}) => {
  for (const count of [2, 3, 4]) {
    await loadOthers(page, count);
    for (const width of [1440, 1024] as const) {
      for (const scheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
        await setTheme(page, scheme);
        const fit = page.getByRole("button", { name: "Fit", exact: true });
        if ((await fit.count()) > 0) await fit.click();
        await page.waitForTimeout(100);
        await page.screenshot({
          path: `/tmp/others-${count}-${width}-${scheme}.png`,
          fullPage: true,
        });
        await expectNoDocumentScrolling(page);
      }
    }
    if (count === 3) {
      await page.getByRole("button", { name: "Player 2", exact: true }).click();
      for (const width of [1440, 1024] as const) {
        for (const scheme of ["light", "dark"] as const) {
          await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
          await setTheme(page, scheme);
          await page.waitForTimeout(100);
          await page.screenshot({
            path: `/tmp/others-view-${width}-${scheme}.png`,
            fullPage: true,
          });
        }
      }
    }
  }
  const scene = await currentScene(page);
  const html = await page.content();
  expect(JSON.stringify(scene)).not.toContain("town-secret-2");
  expect(JSON.stringify(scene)).not.toContain("Secret card");
  expect(html).not.toContain("town-secret-2");
  expect(html).not.toContain("Secret card");
});

test("other copies have keyboard choices and anonymous back tooltips", async ({ page }) => {
  await loadOthers(page, 2);
  const scene = await currentScene(page);
  const hidden = scene.items.find(
    (item) =>
      item.kind === "piece" && item.piece.zoneId === "town::s2" && item.piece.componentId === null,
  );
  if (hidden?.kind !== "piece") throw new Error("Missing hidden copy piece");
  const geometry = await canvasGeometry(page);
  const point = clientPoint(geometry, {
    x: hidden.box.x + hidden.box.width / 2,
    y: hidden.box.y + hidden.box.height / 2,
  });
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(500);
  await expect(page.getByRole("tooltip")).toHaveText("Face-down card");
  expect(await page.content()).not.toContain("Secret card");

  const visible = itemWithPiece(scene, "town-open-2");
  const visiblePoint = clientPoint(geometry, {
    x: visible.box.x + visible.box.width / 2,
    y: visible.box.y + visible.box.height / 2,
  });
  await page.mouse.move(visiblePoint.x, visiblePoint.y);
  await expect(page.getByRole("tooltip")).toContainText("Open card");

  const source = itemWithPiece(scene, "town-open-1");
  const sourceProxy = await proxyIndex(page, source.box);
  expect(sourceProxy).toBeGreaterThanOrEqual(0);
  const proxies = page.locator('[data-table-proxy="true"]');
  await proxies.nth(sourceProxy).focus();
  await page.keyboard.press("Enter");
  const target = scene.items.find((item) => item.kind === "zone" && item.zoneId === "town::s2");
  if (target?.kind !== "zone") throw new Error("Missing other player's target");
  const targetProxy = await proxyIndex(page, target.box);
  expect(targetProxy).toBeGreaterThanOrEqual(0);
  await expect(proxies.nth(targetProxy)).toHaveAttribute("aria-label", /Player 2's Town/);
  await proxies.nth(targetProxy).focus();
  await page.keyboard.press("Enter");
});

test("changing the viewer replaces copy positions without piece motion", async ({ page }) => {
  await loadOthers(page, 3);
  const before = itemWithPiece(await currentScene(page), "town-open-3");
  expect(before.piece.zoneId).toBe("town::s3");
  await page.getByRole("button", { name: "Player 2", exact: true }).click();
  await expect
    .poll(async () => {
      const final = itemWithPiece(await currentScene(page), "town-open-3");
      const drawn = itemWithPiece(await drawnScene(page), "town-open-3");
      return JSON.stringify(final.box) === JSON.stringify(drawn.box);
    })
    .toBe(true);
  const final = itemWithPiece(await currentScene(page), "town-open-3");
  expect(final.piece.zoneId).toBe("town::s3");
  expect(final.box).not.toEqual(before.box);
  expect(JSON.stringify(await currentScene(page))).not.toContain("town-secret-2");
  expect(await page.content()).not.toContain("Secret card");
});
