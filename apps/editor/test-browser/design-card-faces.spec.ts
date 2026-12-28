import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { createDefaultProject } from "../src/project.js";
import { loadEditor, openProjectMenu } from "./helpers.js";

async function openFace(page: Page): Promise<void> {
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Standard card", exact: true })
    .click();
}

async function cardPoint(page: Page, x: number, y: number) {
  const canvas = page.getByRole("img", { name: "Standard card card face" });
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("Card canvas has no bounds.");
  const height = Math.min(560, bounds.height - 32);
  let width = (height * 63.5) / 88;
  let actualHeight = height;
  if (width > bounds.width - 32) {
    width = bounds.width - 32;
    actualHeight = (width * 88) / 63.5;
  }
  const scale = actualHeight / 88;
  return {
    x: bounds.x + (bounds.width - width) / 2 + x * scale,
    y: bounds.y + (bounds.height - actualHeight) / 2 + y * scale,
  };
}

async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
  await page.mouse.up();
}

test("adds every region kind with the shared handles", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const labels = ["Name", "Text", "Picture", "Symbol", "Value"];
  const initialCount = await page.locator('input[name$=".id"]').count();
  for (const [index, label] of labels.entries()) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await expect(page.locator('input[name$=".id"]')).toHaveCount(initialCount + index + 1);
    await expect(
      page.getByRole("button", { name: `Right edge of ${label} region`, exact: true }),
    ).toBeVisible();
  }
});

test("drags and resizes in half-millimetre steps and undoes each gesture", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const x = page.locator('input[name="regions.0.x"]');
  const y = page.locator('input[name="regions.0.y"]');
  const width = page.locator('input[name="regions.0.width"]');
  await expect(x).toHaveValue("2");
  await expect(y).toHaveValue("2");
  await drag(page, point, 20, 20);
  await expect(x).not.toHaveValue("2");
  await expect(y).not.toHaveValue("2");
  await page.keyboard.press("Control+z");
  await expect(x).toHaveValue("2");
  await expect(y).toHaveValue("2");

  const right = page.getByRole("button", { name: "Right edge of Name region", exact: true });
  const handle = await right.boundingBox();
  if (handle === null) throw new Error("Resize handle has no bounds.");
  await drag(page, { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }, 20, 0);
  await expect(width).not.toHaveValue("59");
  await page.keyboard.press("Control+z");
  await expect(width).toHaveValue("59");
});

test("changes region order in the inspector", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const firstId = page.locator('input[name="regions.0.id"]');
  await expect(firstId).toHaveValue("region-title");
  await page.getByRole("button", { name: "Move region down", exact: true }).click();
  await expect(firstId).not.toHaveValue("region-title");
  await page.keyboard.press("Control+z");
  await expect(firstId).toHaveValue("region-title");
});

test("Escape cancels a card region drag without committing it", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const x = page.locator('input[name="regions.0.x"]');
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 30, point.y + 20, { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(x).toHaveValue("2");
});

test("cancels on lost pointer capture and external project edits", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  const x = page.locator('input[name="regions.0.x"]');
  await page.mouse.click(point.x, point.y);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 30, point.y + 20, { steps: 5 });
  await page.evaluate(() => {
    document
      .querySelector("canvas")
      ?.dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: 1, bubbles: true }));
  });
  await page.mouse.up();
  await expect(x).toHaveValue("2");

  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 30, point.y + 20, { steps: 5 });
  await x.fill("4");
  const apply = page.getByRole("button", { name: "Apply", exact: true });
  await apply.focus();
  await page.keyboard.press("Enter");
  await page.mouse.up();
  await expect(x).toHaveValue("4");
});

test("starts an automatic face as real regions in one undo step", async ({ page }) => {
  await loadEditor(page);
  const project = createDefaultProject();
  const face = project.cardLayouts?.find((candidate) => candidate.id === "card-layout-standard");
  if (face === undefined) throw new Error("Missing face");
  face.regions = [];
  const piece = project.componentDefinitions.find((candidate) => candidate.id === "card");
  if (piece?.appearance?.kind !== "card") throw new Error("Missing card");
  piece.appearance.front.fields = {};
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "Import…", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "automatic.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await openFace(page);
  const automatic = page.getByText("Automatic: add a region to design your own", { exact: true });
  await expect(automatic).toBeVisible();
  await page.getByRole("button", { name: "Start from this", exact: true }).click();
  await expect(automatic).toHaveCount(0);
  await expect(page.locator('input[name$=".id"]').first()).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(automatic).toBeVisible();
});

test("steps through the cards that use a face", async ({ page }) => {
  await loadEditor(page);
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "Regicide", exact: true }).click();
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Number card", exact: true })
    .click();
  await expect(page.getByText("Used by 40 cards", { exact: true })).toBeVisible();
  const canvas = page.getByRole("img", { name: "Number card card face" });
  const before = await canvas.screenshot();
  await page.getByRole("button", { name: "Next card", exact: true }).click();
  const after = await canvas.screenshot();
  expect(after.equals(before)).toBe(false);
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Card back", exact: true })
    .click();
  await expect(page.getByRole("radio", { name: "Back", exact: true })).toBeChecked();
  await expect(page.getByRole("img", { name: "Card back card face" })).toBeVisible();
});

test("offers front and back in the surface bar", async ({ page }) => {
  await loadEditor(page);
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Front", exact: true })).toBeChecked();
  await page.getByText("Back", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Back", exact: true })).toBeChecked();
});
