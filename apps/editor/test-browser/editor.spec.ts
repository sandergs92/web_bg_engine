import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { initializeGame } from "@web-bg/engine";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import { componentFrame, zoneFrame } from "../src/tableGeometry.js";

const screenshotDirectory = fileURLToPath(new URL("../screenshots/", import.meta.url));
const designScreenshot = fileURLToPath(new URL("../screenshots/design-edit.png", import.meta.url));
const playScreenshot = fileURLToPath(new URL("../screenshots/play-move.png", import.meta.url));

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

test("edits the project and moves a token by clicking the canvas", async ({ page }) => {
  await mkdir(screenshotDirectory, { recursive: true });
  await page.goto("http://127.0.0.1:4173");

  const topBar = page.getByRole("banner", { name: "Editor top bar" });
  await expect(topBar).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Design items" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Design canvas" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Properties" })).toBeVisible();
  await expectNoDocumentScrolling(page);

  await page.getByRole("button", { name: "Project", exact: true }).click();
  const projectName = "Browser Café 東京";
  await page.locator("#project-name").fill(projectName);
  await expect(topBar.getByRole("heading", { name: projectName, exact: true })).toBeVisible();
  await page.screenshot({ path: designScreenshot, fullPage: true });

  await page.getByRole("button", { name: "Switch to play", exact: true }).click();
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
  const viewport = { width: bounds.width, height: bounds.height };
  const project = createDefaultProject();
  project.name = projectName;
  const state = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(), 42).state;
  const grid = state.zones.find((zone) => zone.definitionId === "grid");
  if (grid === undefined) throw new Error("Default grid is missing.");
  const tokenFrame = componentFrame(state, "token", viewport);
  const gridFrame = zoneFrame(state, grid.id, viewport);

  await page.mouse.click(
    bounds.x + tokenFrame.x + tokenFrame.width / 2,
    bounds.y + tokenFrame.y + tokenFrame.height / 2,
  );
  await page.mouse.click(
    bounds.x + gridFrame.x + gridFrame.width * 0.9,
    bounds.y + gridFrame.y + gridFrame.height * 0.9,
  );

  const sidebar = page.getByRole("complementary", { name: "Play sidebar" });
  await expect(sidebar.getByText(/moved token from board-pool to grid/)).toBeVisible();
  await page.screenshot({ path: playScreenshot, fullPage: true });
  await expectNoDocumentScrolling(page);
});
