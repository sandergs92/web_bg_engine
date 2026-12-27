import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { expectNoDocumentScrolling, loadEditor, openPlay, openSample } from "./helpers.js";

async function loadSample(page: Page, name: string): Promise<void> {
  await loadEditor(page);
  await openSample(page, name);
  await openPlay(page);
}

async function clickCell(page: Page, row: number, column: number): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => typeof window.__tableScene === "function"))
    .toBe(true);
  const point = await page.evaluate(
    ({ row, column }) => {
      const getScene = window.__tableScene;
      if (getScene === undefined) return null;
      const scene = getScene();
      const item = scene.items.find(
        (candidate) =>
          candidate.kind === "cell" &&
          candidate.zoneId === "board" &&
          candidate.cell?.row === row &&
          candidate.cell.column === column,
      );
      if (item?.kind !== "cell") return null;
      const canvas = document.querySelector("canvas");
      if (canvas === null) return null;
      const bounds = canvas.getBoundingClientRect();
      return {
        x: bounds.x + item.box.x + item.box.width / 2,
        y: bounds.y + item.box.y + item.box.height / 2,
      };
    },
    { row, column },
  );
  if (point === null) throw new Error(`Missing board cell ${row}, ${column}.`);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(100);
}

test("log details work by keyboard and the panel collapses without page scrolling", async ({
  page,
}) => {
  await loadSample(page, "Regicide");
  const details = page.getByRole("button", { name: "Details for The game was set up." });
  await details.focus();
  await page.keyboard.press("Enter");
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/12 cards: .*Castle deck/)).toBeVisible();
  await expect(page.getByLabel("12 cards moved to Castle deck")).toBeVisible();
  await expectNoDocumentScrolling(page);
  await page.getByRole("button", { name: "Collapse side panel", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open side panel", exact: true })).toBeVisible();
  await expectNoDocumentScrolling(page);
  await page.getByRole("button", { name: "Open side panel", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Log", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Maximum hand", exact: true })).toBeVisible();
});

test("the log scrolls inside the panel and the other tabs stay usable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1024, height: 640 });
  await loadSample(page, "Tic-tac-toe");
  const seatBox = await page.locator('[aria-label="Players"]').boundingBox();
  const statusBox = await page.getByRole("status").boundingBox();
  expect(seatBox).not.toBeNull();
  expect(statusBox).not.toBeNull();
  expect(statusBox!.y).toBeLessThan(seatBox!.y + seatBox!.height);
  expect(statusBox!.x).toBeGreaterThan(seatBox!.x);
  const cells = [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 1],
    [1, 0],
    [2, 0],
    [2, 1],
    [1, 2],
    [2, 2],
  ] as const;
  for (const [row, column] of cells) await clickCell(page, row, column);
  const sidebar = page.getByRole("complementary", { name: "Play sidebar" });
  const viewport = sidebar.locator('[data-scrollarea-viewport="true"]').first();
  const dimensions = await viewport.evaluate((element) => ({
    height: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.height);
  await viewport.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    element.dispatchEvent(new Event("scroll"));
  });
  await expect(page.getByRole("button", { name: "Newest", exact: true })).toHaveCount(0);
  await expectNoDocumentScrolling(page);
  await expect(page.getByRole("tab", { name: "Table", exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Rules", exact: true }).click();
  await expect(sidebar.getByText("Tic-tac-toe", { exact: true })).toBeVisible();
  await expectNoDocumentScrolling(page);
});
