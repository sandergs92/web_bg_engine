import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Point } from "@web-bg/engine";
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import type { Frame, Viewport } from "../src/tableGeometry.js";

const screenshotDirectory = fileURLToPath(new URL("../screenshots/", import.meta.url));

export interface CanvasGeometry {
  canvas: Locator;
  bounds: { x: number; y: number; width: number; height: number };
  viewport: Viewport;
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

export async function loadEditor(page: Page): Promise<void> {
  await mkdir(screenshotDirectory, { recursive: true });
  await page.goto("http://127.0.0.1:4173");
  await expect(page.getByRole("banner", { name: "Editor top bar" })).toBeVisible();
  await expectNoDocumentScrolling(page);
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
  return { canvas, bounds, viewport: { width: bounds.width, height: bounds.height } };
}

export function center(frame: Frame): Point {
  return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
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
