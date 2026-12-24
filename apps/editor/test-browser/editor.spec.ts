import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { initializeGame } from "@web-bg/engine";
import type { GameState, Point } from "@web-bg/engine";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { commitComponentMove } from "../src/EditorWorkspace.js";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import { zonePointInHostSpace } from "../src/TableCanvas.js";
import { componentFrame, tableScale, zoneFrame } from "../src/tableGeometry.js";
import type { Frame, Viewport } from "../src/tableGeometry.js";
import { resizeZoneShape, snapSizeForZone, zoneResizeHandle } from "../src/zoneGeometry.js";

const screenshotDirectory = fileURLToPath(new URL("../screenshots/", import.meta.url));
const designScreenshot = fileURLToPath(new URL("../screenshots/design-edit.png", import.meta.url));
const playScreenshot = fileURLToPath(new URL("../screenshots/play-move.png", import.meta.url));
const designDragScreenshot = fileURLToPath(new URL("../screenshots/design-drag.png", import.meta.url));
const designResizeScreenshot = fileURLToPath(new URL("../screenshots/design-resize.png", import.meta.url));

interface CanvasGeometry {
  canvas: Locator;
  bounds: { x: number; y: number; width: number; height: number };
  viewport: Viewport;
}

async function expectNoDocumentScrolling(page: Page): Promise<void> {
  const dimensions = await page.evaluate(() => ({
    width: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    height: window.innerHeight,
    scrollHeight: document.documentElement.scrollHeight,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width);
  expect(dimensions.scrollHeight).toBeLessThanOrEqual(dimensions.height);
}

async function loadEditor(page: Page): Promise<void> {
  await mkdir(screenshotDirectory, { recursive: true });
  await page.goto("http://127.0.0.1:4173");
  await expect(page.getByRole("banner", { name: "Editor top bar" })).toBeVisible();
  await expectNoDocumentScrolling(page);
}

async function canvasGeometry(page: Page): Promise<CanvasGeometry> {
  const canvas = page.getByRole("img", { name: "Game table" });
  await expect(canvas).toBeVisible();
  await expect.poll(async () => {
    const bounds = await canvas.boundingBox();
    if (bounds === null) return false;
    const size = await canvas.evaluate((element) => {
      const table = element as HTMLCanvasElement;
      return { width: table.width, height: table.height };
    });
    return Math.abs(size.width - bounds.width) < 1 && Math.abs(size.height - bounds.height) < 1;
  }).toBe(true);
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("Game table has no bounding box.");
  return { canvas, bounds, viewport: { width: bounds.width, height: bounds.height } };
}

function requireZone(state: GameState, definitionId: string) {
  const zone = state.zones.find((candidate) => candidate.definitionId === definitionId);
  if (zone === undefined) throw new Error(`Default ${definitionId} zone is missing.`);
  return zone;
}

function center(frame: Frame): Point {
  return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
}

function clientPoint(geometry: CanvasGeometry, point: Point): Point {
  return { x: geometry.bounds.x + point.x, y: geometry.bounds.y + point.y };
}

async function clickCanvasPoint(page: Page, geometry: CanvasGeometry, point: Point): Promise<void> {
  const client = clientPoint(geometry, point);
  await page.mouse.click(client.x, client.y);
}

async function dragCanvasPoints(
  page: Page,
  geometry: CanvasGeometry,
  from: Point,
  to: Point,
): Promise<void> {
  const start = clientPoint(geometry, from);
  const end = clientPoint(geometry, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
}

test("edits the project and moves a token by clicking the canvas", async ({ page }) => {
  await loadEditor(page);
  const topBar = page.getByRole("banner", { name: "Editor top bar" });
  await expect(page.getByRole("navigation", { name: "Design items" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Design canvas" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Properties" })).toBeVisible();

  await page.getByRole("button", { name: "Project", exact: true }).click();
  const projectName = "Browser Café 東京";
  await page.locator("#project-name").fill(projectName);
  await expect(topBar.getByRole("heading", { name: projectName, exact: true })).toBeVisible();
  await page.screenshot({ path: designScreenshot, fullPage: true });

  await page.getByRole("button", { name: "Switch to play", exact: true }).click();
  const geometry = await canvasGeometry(page);
  const project = createDefaultProject();
  project.name = projectName;
  const state = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(), 42).state;
  const grid = requireZone(state, "grid");
  const tokenFrame = componentFrame(state, "token", geometry.viewport);
  const gridFrame = zoneFrame(state, grid.id, geometry.viewport);
  const scale = tableScale(state, geometry.viewport);
  expect(center(gridFrame)).toEqual({ x: 395 * scale, y: 185 * scale });

  await clickCanvasPoint(page, geometry, center(tokenFrame));
  await clickCanvasPoint(page, geometry, center(gridFrame));

  const sidebar = page.getByRole("complementary", { name: "Play sidebar" });
  await expect(sidebar.getByText(/moved token from board-pool to grid/)).toBeVisible();
  await page.screenshot({ path: playScreenshot, fullPage: true });
  await expectNoDocumentScrolling(page);
});

test("persists a real Design component pointer drag", async ({ page }) => {
  await loadEditor(page);
  const design = await canvasGeometry(page);
  const project = createDefaultProject();
  const seats = createDefaultSeats();
  const state = initializeGame(project, project.layouts[0]!.id, seats, 42).state;
  const stack = requireZone(state, "stack");
  expect(stack.componentIds).toHaveLength(0);
  const tokenFrame = componentFrame(state, "token", design.viewport);
  const stackFrame = zoneFrame(state, stack.id, design.viewport);

  await dragCanvasPoints(page, design, center(tokenFrame), center(stackFrame));
  await page.screenshot({ path: designDragScreenshot, fullPage: true });

  const movedProject = commitComponentMove(project, project.layouts[0]!.id, "token", "stack", seats);
  const movedState = initializeGame(movedProject, project.layouts[0]!.id, seats, 42).state;
  expect(movedState.components.find((component) => component.id === "token")?.zoneId).toBe(stack.id);
  await page.getByRole("button", { name: "Switch to play", exact: true }).click();
  const play = await canvasGeometry(page);
  const movedTokenFrame = componentFrame(movedState, "token", play.viewport);
  const gridFrame = zoneFrame(movedState, requireZone(movedState, "grid").id, play.viewport);
  await clickCanvasPoint(page, play, center(movedTokenFrame));
  await clickCanvasPoint(page, play, center(gridFrame));

  const sidebar = page.getByRole("complementary", { name: "Play sidebar" });
  await expect(sidebar.getByText(/moved token from stack to grid/)).toBeVisible();
  await expectNoDocumentScrolling(page);
});

test("resizes a selected Design zone with the canvas pointer handle", async ({ page }) => {
  await loadEditor(page);
  const design = await canvasGeometry(page);
  const project = createDefaultProject();
  const state = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(), 42).state;
  const grid = requireZone(state, "grid");
  const gridFrame = zoneFrame(state, grid.id, design.viewport);
  await clickCanvasPoint(page, design, center(gridFrame));

  const properties = page.getByRole("complementary", { name: "Properties" });
  await expect(properties).toBeVisible();
  await expect(page.locator("#zone-selector")).toHaveValue("grid");
  await expect(page.locator("#zone-shape-width")).toHaveValue("150");
  await expect(page.locator("#zone-shape-height")).toHaveValue("150");

  const selectedDesign = await canvasGeometry(page);
  const scale = tableScale(state, selectedDesign.viewport);
  const handle = zoneResizeHandle(state, grid.id, selectedDesign.viewport);
  const from = center(handle);
  const delta = 20 * scale;
  const to = { x: from.x + delta, y: from.y + delta };
  const definition = state.project.zoneDefinitions.find((candidate) => candidate.id === grid.definitionId);
  if (definition === undefined) throw new Error("Default grid definition is missing.");
  const expectedShape = resizeZoneShape(
    definition.shape,
    zonePointInHostSpace(state, grid.id, selectedDesign.viewport, to),
    snapSizeForZone(state, grid.id),
  );
  if (expectedShape.kind !== "rectangle") throw new Error("Default grid must remain a rectangle.");

  await dragCanvasPoints(page, selectedDesign, from, to);

  await expect(page.locator("#zone-shape-width")).toHaveValue(String(expectedShape.width));
  await expect(page.locator("#zone-shape-height")).toHaveValue(String(expectedShape.height));
  await expect(page.locator(".canvas-error")).toHaveCount(0);
  await page.screenshot({ path: designResizeScreenshot, fullPage: true });
  await expectNoDocumentScrolling(page);
});
