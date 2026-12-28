import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Point } from "@web-bg/engine";

import {
  canvasGeometry,
  clientPoint,
  designScene,
  designZonePoint,
  loadEditor,
} from "./helpers.js";

async function properties(page: Page) {
  return page.getByRole("complementary", { name: "Properties" });
}

async function selectTree(page: Page, name: string, shift = false): Promise<void> {
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name, exact: true })
    .click({ modifiers: shift ? ["Shift"] : [] });
}

async function tenMillimetreGrid(page: Page): Promise<void> {
  await selectTree(page, "Project");
  await (await properties(page)).getByText("Size", { exact: true }).click();
}

async function sceneZone(page: Page, id: string) {
  const scene = await designScene(page);
  const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === id);
  if (zone?.kind !== "zone") throw new Error(`Missing zone ${id}.`);
  return { scene, zone };
}

async function dragPoint(page: Page, from: Point, delta: Point, release = true): Promise<void> {
  const geometry = await canvasGeometry(page);
  const start = clientPoint(geometry, from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + delta.x, start.y + delta.y, { steps: 8 });
  if (release) await page.mouse.up();
}

async function beginDrag(page: Page): Promise<void> {
  await loadEditor(page);
  await tenMillimetreGrid(page);
  await selectTree(page, "stack");
  const point = await designZonePoint(page, "stack");
  await dragPoint(page, point, { x: 30, y: 20 }, false);
}

async function expectNoDraft(page: Page): Promise<void> {
  await expect(page.locator("[data-size-badge]")).toHaveCount(0);
  await expect
    .poll(async () => {
      const width = (await properties(page)).getByRole("textbox", { name: "Width", exact: true });
      return width.inputValue();
    })
    .toBe("100");
}

test("moves a selected host and its hosted child by one screen step", async ({ page }) => {
  await loadEditor(page);
  await tenMillimetreGrid(page);
  await selectTree(page, "pool");
  await selectTree(page, "board-pool", true);
  const beforePool = await sceneZone(page, "pool");
  const beforeChild = await sceneZone(page, "board-pool");
  await page.getByRole("img", { name: "Game table" }).focus();
  await page.keyboard.press("ArrowRight");
  const afterPool = await sceneZone(page, "pool");
  const afterChild = await sceneZone(page, "board-pool");
  const poolDelta = afterPool.zone.box.x - beforePool.zone.box.x;
  const childDelta = afterChild.zone.box.x - beforeChild.zone.box.x;
  expect(poolDelta).not.toBe(0);
  expect(childDelta).toBeCloseTo(poolDelta, 1);
});

test("invalidates a drag when the project changes", async ({ page }) => {
  await beginDrag(page);
  await (
    await properties(page)
  )
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("External");
  await page.mouse.up();
  await expectNoDraft(page);
});

test("invalidates a drag when the shown player changes", async ({ page }) => {
  await beginDrag(page);
  const select = page.getByRole("combobox", { name: "Zones shown", exact: true });
  await select.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: "Player 2's zones", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.mouse.up();
  await expectNoDraft(page);
});

test("invalidates a drag when the table layout changes", async ({ page }) => {
  await beginDrag(page);
  const add = page.getByRole("button", { name: "Add table layout", exact: true });
  await add.focus();
  await page.keyboard.press("Enter");
  const empty = page.getByRole("menuitem", { name: "Empty layout", exact: true });
  await empty.focus();
  await page.keyboard.press("Enter");
  await page.mouse.up();
  await expect(page.locator("[data-size-badge]")).toHaveCount(0);
  await selectTree(page, "Default layout");
  await selectTree(page, "stack");
  await expectNoDraft(page);
});

test("cancels a drag on lost pointer capture", async ({ page }) => {
  await beginDrag(page);
  await page.evaluate(() => {
    document.querySelector("canvas")?.dispatchEvent(new PointerEvent("lostpointercapture"));
  });
  await page.mouse.up();
  await expectNoDraft(page);
});

test("cancels a drag when the window loses focus", async ({ page }) => {
  await beginDrag(page);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.mouse.up();
  await expectNoDraft(page);
});

test("suppresses undo, Delete and duplicate throughout a drag", async ({ page }) => {
  await beginDrag(page);
  await page.getByRole("button", { name: "Right edge of stack", exact: true }).focus();
  const during = await sceneZone(page, "stack");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Control+d");
  const after = await sceneZone(page, "stack");
  expect(after.zone.box).toEqual(during.zone.box);
  await expect(
    page.getByRole("navigation", { name: "Design items" }).getByRole("button", {
      name: "stack copy",
      exact: true,
    }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expectNoDraft(page);
});

test("keeps the drag camera and refits on resize only without user zoom", async ({ page }) => {
  await loadEditor(page);
  await selectTree(page, "stack");
  const before = await sceneZone(page, "stack");
  const point = await designZonePoint(page, "stack");
  await dragPoint(page, point, { x: 20, y: 10 });
  const afterDrag = await sceneZone(page, "stack");
  expect(afterDrag.scene.camera).toEqual(before.scene.camera);
  await (
    await properties(page)
  )
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Camera edit");
  const afterEdit = await sceneZone(page, "stack");
  expect(afterEdit.scene.camera).toEqual(afterDrag.scene.camera);
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect
    .poll(async () => (await sceneZone(page, "stack")).scene.camera)
    .not.toEqual(afterEdit.scene.camera);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const zoomed = (await sceneZone(page, "stack")).scene.camera;
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.waitForTimeout(300);
  expect((await sceneZone(page, "stack")).scene.camera).toEqual(zoomed);
});

test("resets the camera when another table layout opens", async ({ page }) => {
  await loadEditor(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const zoomed = (await sceneZone(page, "stack")).scene.camera;
  await page.getByRole("button", { name: "Add table layout", exact: true }).click();
  await page.getByRole("menuitem", { name: "Empty layout", exact: true }).click();
  await expect.poll(async () => (await designScene(page)).camera).not.toEqual(zoomed);
});
