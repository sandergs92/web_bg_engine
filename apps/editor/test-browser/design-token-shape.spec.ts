import { expect, test } from "@playwright/test";

import { loadEditor } from "./helpers.js";

async function openToken(page: import("@playwright/test").Page) {
  await loadEditor(page);
  await page.getByRole("tab", { name: "Pieces", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Token", exact: true })
    .click();
  return page.getByRole("complementary", { name: "Properties" });
}

test("draws and edits a free token shape with the shared overlay", async ({ page }) => {
  const properties = await openToken(page);
  const editor = page.locator("div[aria-label='Token free shape']");
  await expect(editor).toBeVisible();
  await expect(properties.getByText("Free shape points", { exact: true })).toHaveCount(0);
  const points = properties.getByRole("button", { name: /Point \d+ of Token shape/ });
  await expect(points).toHaveCount(3);
  const canvas = editor.locator("canvas");
  await page.waitForTimeout(200);
  const before = await canvas.screenshot();
  const first = properties.getByRole("button", { name: "Point 1 of Token shape", exact: true });
  const bounds = await first.boundingBox();
  if (bounds === null) throw new Error("Point has no bounds.");
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 30, bounds.y + bounds.height / 2 + 20, {
    steps: 6,
  });
  await page.mouse.up();
  await page.waitForTimeout(100);
  expect((await canvas.screenshot()).equals(before)).toBe(false);
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(150);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();

  await first.focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(100);
  expect((await canvas.screenshot()).equals(before)).toBe(false);
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(150);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
});

test("adds and removes points and keeps at least three", async ({ page }) => {
  const properties = await openToken(page);
  const points = properties.getByRole("button", { name: /Point \d+ of Token shape/ });
  await properties
    .getByRole("button", { name: "Add point on edge 1 of Token shape", exact: true })
    .click();
  await expect(points).toHaveCount(4);
  const second = properties.getByRole("button", { name: "Point 2 of Token shape", exact: true });
  await second.focus();
  await page.keyboard.press("Delete");
  await expect(points).toHaveCount(3);
  await second.focus();
  await page.keyboard.press("Delete");
  await expect(points).toHaveCount(3);
  await expect(
    page.getByText("A free shape needs at least three points.", { exact: true }),
  ).toBeVisible();
});
