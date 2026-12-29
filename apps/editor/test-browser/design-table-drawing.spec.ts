import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Point, Project } from "@web-bg/engine";

import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import {
  canvasGeometry,
  clientPoint,
  designScene,
  loadEditor,
  openProjectMenu,
} from "./helpers.js";

function emptyProject(): Project {
  const project = createDefaultProject();
  project.zoneDefinitions = [];
  project.layouts = project.layouts.map((layout) => ({
    ...layout,
    zones: [],
    components: [],
  }));
  return project;
}

async function importProject(page: Page, project: Project): Promise<void> {
  await openProjectMenu(page);
  await page.locator('input[accept=".json"]').setInputFiles({
    name: "drawing.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await page.keyboard.press("Escape");
}

async function importEmpty(page: Page): Promise<void> {
  await importProject(page, emptyProject());
  await expect(page.getByText("Draw a zone, or drag a piece here.", { exact: true })).toBeVisible();
}

async function point(page: Page, x: number, y: number): Promise<Point> {
  return clientPoint(await canvasGeometry(page), { x, y });
}

async function drag(page: Page, from: Point, to: Point, release = true): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  if (release) await page.mouse.up();
}

async function expectTool(page: Page, name: string, pressed: boolean): Promise<void> {
  await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute(
    "aria-pressed",
    String(pressed),
  );
}

async function expectNameFocused(page: Page, value: string): Promise<void> {
  const name = await page.getByRole("complementary", { name: "Properties" }).getByRole("textbox", {
    name: "Name",
    exact: true,
  });
  await expect(name).toHaveValue(value);
  await expect(name).toBeFocused();
  expect(
    await name.evaluate(
      (input) => input.selectionStart === 0 && input.selectionEnd === input.value.length,
    ),
  ).toBe(true);
}

test("shows tool pressed states and empty-table actions", async ({ page }) => {
  await loadEditor(page);
  await expectTool(page, "Select (V)", true);
  await page.getByRole("button", { name: "Draw a zone (R)", exact: true }).click();
  await expectTool(page, "Draw a zone (R)", true);
  await expectTool(page, "Select (V)", false);
  await page.keyboard.press("v");
  await expectTool(page, "Select (V)", true);
  await page.keyboard.press("r");
  await expectTool(page, "Draw a zone (R)", true);
  await page.keyboard.press("p");
  await expectTool(page, "Draw a free shape (P)", true);

  await importEmpty(page);
  await expect(page.getByText("Draw a zone, or drag a piece here.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Draw a zone", exact: true }).click();
  await expectTool(page, "Draw a zone (R)", true);
  await expect(
    page.getByText("Drag a rectangle. Enter places a card-sized zone.", { exact: true }),
  ).toBeVisible();
});

test("draws a rectangle with a preview and focuses the new zone name", async ({ page }) => {
  await loadEditor(page);
  await importEmpty(page);
  await page.getByRole("button", { name: "Draw a zone (R)", exact: true }).click();
  const scene = await designScene(page);
  const geometry = await canvasGeometry(page);
  const from = clientPoint(geometry, {
    x: 100 * scene.camera.scale + scene.camera.x,
    y: 100 * scene.camera.scale + scene.camera.y,
  });
  const to = clientPoint(geometry, {
    x: 298 * scene.camera.scale + scene.camera.x,
    y: 180 * scene.camera.scale + scene.camera.y,
  });
  await drag(page, from, to, false);
  await expect(page.locator("[data-drawing-preview]")).toBeVisible();
  await expect(page.locator("[data-canvas-guide='vertical']")).toHaveCount(1);
  await page.mouse.up();
  await expectNameFocused(page, "Zone 1");
  await expectTool(page, "Select (V)", true);
  const properties = page.getByRole("complementary", { name: "Properties" });
  expect(
    Number(await properties.getByRole("textbox", { name: "Width", exact: true }).inputValue()),
  ).toBeGreaterThan(5);
  expect(
    Number(await properties.getByRole("textbox", { name: "Height", exact: true }).inputValue()),
  ).toBeGreaterThan(5);
});

test("turns a tiny rectangle into a card-sized zone at the click", async ({ page }) => {
  await loadEditor(page);
  await importEmpty(page);
  await page.getByRole("button", { name: "Draw a zone (R)", exact: true }).click();
  const client = await point(page, 200, 150);
  await page.mouse.click(client.x, client.y);
  await expectNameFocused(page, "Zone 1");
  const properties = page.getByRole("complementary", { name: "Properties" });
  await expect(properties.getByRole("textbox", { name: "Width", exact: true })).toHaveValue("63.5");
  await expect(properties.getByRole("textbox", { name: "Height", exact: true })).toHaveValue("88");
  const camera = (await designScene(page)).camera;
  const expectedX = (200 - camera.x) / camera.scale;
  const expectedY = (150 - camera.y) / camera.scale;
  expect(
    Number(await properties.getByRole("textbox", { name: "X", exact: true }).inputValue()),
  ).toBe(Math.round(expectedX));
  expect(
    Number(await properties.getByRole("textbox", { name: "Y", exact: true }).inputValue()),
  ).toBe(Math.round(expectedY));
});

test("places a card-sized zone in the view centre with R then Enter", async ({ page }) => {
  await loadEditor(page);
  await importEmpty(page);
  await page.getByRole("img", { name: "Game table" }).focus();
  await page.keyboard.press("r");
  await expectTool(page, "Draw a zone (R)", true);
  await page.keyboard.press("Enter");
  await expectNameFocused(page, "Zone 1");
  const properties = page.getByRole("complementary", { name: "Properties" });
  await expect(properties.getByRole("textbox", { name: "Width", exact: true })).toHaveValue("63.5");
  await expect(properties.getByRole("textbox", { name: "Height", exact: true })).toHaveValue("88");
  const scene = await designScene(page);
  const geometry = await canvasGeometry(page);
  const centerX = (geometry.bounds.width / 2 - scene.camera.x) / scene.camera.scale;
  const centerY = (geometry.bounds.height / 2 - scene.camera.y) / scene.camera.scale;
  expect(
    Number(await properties.getByRole("textbox", { name: "X", exact: true }).inputValue()),
  ).toBe(Math.round(centerX - 31.75));
  expect(
    Number(await properties.getByRole("textbox", { name: "Y", exact: true }).inputValue()),
  ).toBe(Math.round(centerY - 44));
});

test("focuses the new zone name when the inspector starts collapsed", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await loadEditor(page);
  await importEmpty(page);
  await page.getByRole("img", { name: "Game table" }).focus();
  await page.keyboard.press("r");
  await page.keyboard.press("Enter");
  await expectNameFocused(page, "Zone 1");
  const properties = page.getByRole("complementary", { name: "Properties" });
  const scene = await designScene(page);
  const geometry = await canvasGeometry(page);
  const centerX = (geometry.bounds.width / 2 - scene.camera.x) / scene.camera.scale;
  const centerY = (geometry.bounds.height / 2 - scene.camera.y) / scene.camera.scale;
  expect(
    Number(await properties.getByRole("textbox", { name: "X", exact: true }).inputValue()),
  ).toBe(Math.round(centerX - 31.75));
  expect(
    Number(await properties.getByRole("textbox", { name: "Y", exact: true }).inputValue()),
  ).toBe(Math.round(centerY - 44));
});

test("draws a free shape with a pointer line, Backspace and Enter", async ({ page }) => {
  await loadEditor(page);
  await importEmpty(page);
  await page.getByRole("button", { name: "Draw a free shape (P)", exact: true }).click();
  await expect(
    page.getByText("Click to add points. Enter closes the shape.", { exact: true }),
  ).toBeVisible();
  const first = await point(page, 180, 140);
  const second = await point(page, 340, 150);
  const third = await point(page, 260, 260);
  await page.mouse.click(first.x, first.y);
  await page.mouse.move(second.x, second.y);
  await expect(page.locator("[data-drawing-preview]")).toBeVisible();
  await page.mouse.click(second.x, second.y);
  await page.mouse.click(third.x, third.y);
  await page.keyboard.press("Backspace");
  await page.mouse.click(third.x, third.y);
  await page.keyboard.press("Enter");
  await expectNameFocused(page, "Zone 1");
  await expectTool(page, "Select (V)", true);
});

test("Escape leaves the free-shape tool without creating a zone", async ({ page }) => {
  await loadEditor(page);
  await importEmpty(page);
  await page.getByRole("button", { name: "Draw a free shape (P)", exact: true }).click();
  const first = await point(page, 180, 140);
  await page.mouse.click(first.x, first.y);
  await page.keyboard.press("Escape");
  await expectTool(page, "Select (V)", true);
  await expect(page.locator("[data-drawing-preview]")).toHaveCount(0);
  await expect(
    page
      .getByRole("navigation", { name: "Design items" })
      .getByRole("button", { name: "Zone 1", exact: true }),
  ).toHaveCount(0);
});
