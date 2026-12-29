import type { Point } from "@web-bg/engine";
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { hitTest } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import type { Box } from "../src/table/layout.js";
import { createDefaultProject } from "../test/fixtures/defaultProject.js";

export interface CanvasGeometry {
  canvas: Locator;
  bounds: { x: number; y: number; width: number; height: number };
}

export async function expectNoDocumentScrolling(page: Page): Promise<void> {
  const dimensions = await page.evaluate(() => ({
    width: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    height: window.innerHeight,
    scrollHeight: document.documentElement.scrollHeight,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width);
  expect(dimensions.scrollHeight).toBeLessThanOrEqual(dimensions.height);
}

export async function loadEditor(page: Page, options: { fixture?: boolean } = {}): Promise<void> {
  await page.goto("http://127.0.0.1:4173");
  await expect(page.getByRole("banner", { name: "Editor top bar" })).toBeVisible();
  await expectNoDocumentScrolling(page);
  if (options.fixture === false) return;
  await expect.poll(() => page.evaluate(() => typeof window.__openTestProject)).toBe("function");
  await page.evaluate(async (project) => {
    await window.__openTestProject!(project);
  }, createDefaultProject());
  await expect(page.getByRole("dialog", { name: "New project" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Project: Untitled project", exact: true }),
  ).toBeVisible();
  await expectPopoversClosed(page);
}

async function expectPopoversClosed(page: Page): Promise<void> {
  await expect(
    page.locator("[data-menu-dropdown]:visible, [data-select-dropdown]:visible"),
  ).toHaveCount(0);
}

export async function openProjectMenu(page: Page): Promise<void> {
  await expectPopoversClosed(page);
  await page.getByRole("button", { name: /^Project:/ }).click();
}

export async function openSample(page: Page, name: string): Promise<void> {
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name, exact: true }).click();
  await expect(page.getByRole("button", { name: `Project: ${name}`, exact: true })).toBeVisible();
  await expectPopoversClosed(page);
}

export async function setPlayers(page: Page, count: number): Promise<void> {
  await page.getByRole("combobox", { name: "Players", exact: true }).click();
  await page.getByRole("option", { name: String(count), exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Players", exact: true })).toHaveValue(
    String(count),
  );
  await expectPopoversClosed(page);
}

export async function openPlay(page: Page): Promise<void> {
  await expectPopoversClosed(page);
  const modes = page.getByRole("radiogroup", { name: "Design or Play" });
  await modes.getByText("Play", { exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Play sidebar" })).toBeVisible();
  await expectPopoversClosed(page);
}

export async function openDesign(page: Page): Promise<void> {
  await expectPopoversClosed(page);
  const modes = page.getByRole("radiogroup", { name: "Design or Play" });
  await modes.getByText("Design", { exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Design items" })).toBeVisible();
  await expectPopoversClosed(page);
}

export async function startDeal(page: Page, deal: number): Promise<void> {
  await expectPopoversClosed(page);
  await page.getByRole("button", { name: "New game options", exact: true }).click();
  await page.getByRole("menuitem", { name: "Start from a deal number…", exact: true }).click();
  await expectPopoversClosed(page);
  await page.getByLabel("Deal number", { exact: true }).fill(String(deal));
  await page.getByRole("button", { name: "Start this deal", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Start from a deal number…" })).toHaveCount(0);
  await expectPopoversClosed(page);
}

export async function canvasGeometry(page: Page): Promise<CanvasGeometry> {
  const canvas = page.getByRole("img", { name: "Game table" });
  await expect(canvas).toBeVisible();
  await expect
    .poll(async () => {
      const bounds = await canvas.boundingBox();
      if (bounds === null) return false;
      const size = await canvas.evaluate((element) => {
        const table = element as HTMLCanvasElement;
        return { width: table.width, height: table.height };
      });
      return Math.abs(size.width - bounds.width) < 1 && Math.abs(size.height - bounds.height) < 1;
    })
    .toBe(true);
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("Game table has no bounding box.");
  return { canvas, bounds };
}

export async function designScene(page: Page): Promise<Scene> {
  await expect.poll(() => page.evaluate(() => window.__tableScene !== undefined)).toBe(true);
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The Design table scene is unavailable.");
    return getScene();
  });
}

export function exposedDesignPoint(
  scene: Scene,
  box: Box,
  matches: (item: SceneItem | null) => boolean,
): Point {
  for (const x of [0.5, 0.2, 0.8, 0.1, 0.9]) {
    for (const y of [0.5, 0.2, 0.8, 0.1, 0.9]) {
      const point = { x: box.x + box.width * x, y: box.y + box.height * y };
      if (matches(hitTest(scene, point))) return point;
    }
  }
  throw new Error("No exposed table point was found.");
}

export async function clickDesignPiece(page: Page, componentId: string): Promise<void> {
  const scene = await designScene(page);
  const piece = scene.items.find(
    (item) => item.kind === "piece" && item.piece.componentId === componentId,
  );
  if (piece?.kind !== "piece") throw new Error(`Missing Design piece ${componentId}.`);
  const point = exposedDesignPoint(
    scene,
    piece.box,
    (item) => item?.kind === "piece" && item.piece.componentId === componentId,
  );
  await clickCanvasPoint(page, await canvasGeometry(page), point);
}

export async function clickDesignZone(page: Page, zoneId: string, shift = false): Promise<void> {
  const scene = await designScene(page);
  const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === zoneId);
  if (zone?.kind !== "zone") throw new Error(`Missing Design zone ${zoneId}.`);
  const point = exposedDesignPoint(
    scene,
    zone.box,
    (item) => item?.kind === "zone" && item.zoneId === zoneId,
  );
  if (shift) await page.keyboard.down("Shift");
  try {
    await clickCanvasPoint(page, await canvasGeometry(page), point);
  } finally {
    if (shift) await page.keyboard.up("Shift");
  }
}

export async function designZonePoint(page: Page, zoneId: string): Promise<Point> {
  const scene = await designScene(page);
  const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === zoneId);
  if (zone?.kind !== "zone") throw new Error(`Missing Design zone ${zoneId}.`);
  return exposedDesignPoint(
    scene,
    zone.box,
    (item) => item?.kind === "zone" && item.zoneId === zoneId,
  );
}

export function clientPoint(geometry: CanvasGeometry, point: Point): Point {
  return { x: geometry.bounds.x + point.x, y: geometry.bounds.y + point.y };
}

export async function clickCanvasPoint(
  page: Page,
  geometry: CanvasGeometry,
  point: Point,
): Promise<void> {
  const client = clientPoint(geometry, point);
  await page.mouse.click(client.x, client.y);
}
