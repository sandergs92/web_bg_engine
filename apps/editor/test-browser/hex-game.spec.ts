import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { autoplay } from "./autoplay.js";
import {
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
  openSample,
  startDeal,
} from "./helpers.js";

test.use({ reducedMotion: "reduce" });
test.setTimeout(240_000);

async function openLayout(page: Page, name: string): Promise<void> {
  const layout = page.getByRole("combobox", { name: "Layout", exact: true });
  await layout.click();
  await page.getByRole("option", { name, exact: true }).click();
  await expect(layout).toHaveValue(name);
}

async function clickCell(page: Page, name: string): Promise<void> {
  const target = page.locator(`[data-table-proxy="true"][aria-label="Place a counter: ${name}"]`);
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  if (box === null) throw new Error(`The ${name} cell target has no bounds.`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole("alert")).toHaveCount(0);
}

test("plays Hex by clicking with a swap, undo and a reload in the middle", async ({ page }) => {
  page.setDefaultTimeout(15_000);
  await loadEditor(page);
  await openSample(page, "Hex");
  await openPlay(page);
  await openLayout(page, "7 by 7");
  await startDeal(page, 42);

  await clickCell(page, "D2");
  const swap = page.getByRole("button", { name: "Swap", exact: true });
  await expect(swap).toBeVisible();
  await swap.click();
  await expect(page.getByRole("log")).toContainText("Blue counter: Player 2's supply → B4");
  await expect(page.getByRole("log")).toContainText("Red counter: D2 → Player 1's supply");
  await clickCell(page, "A1");

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByRole("banner", { name: "Editor top bar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Project: Hex", exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Play sidebar" })).toBeVisible();

  const result = await autoplay(page, { maxMoves: 200, seed: 43 });
  expect(result.ended).toBe(true);
  await expect(page.getByRole("region", { name: "Game summary", exact: true })).toBeVisible();
  await expectNoDocumentScrolling(page);
});
