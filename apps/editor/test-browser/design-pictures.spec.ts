import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import { loadEditor, openPlay, openProjectMenu } from "./helpers.js";

function properties(page: Page): Locator {
  return page.getByRole("complementary", { name: "Properties" });
}

async function png(page: Page, color = "#ff0000"): Promise<Buffer> {
  const data = await page.evaluate((fill) => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 32;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("No canvas context");
    context.fillStyle = fill;
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  }, color);
  return Buffer.from(data.split(",")[1]!, "base64");
}

async function setPicture(input: Locator, name: string, buffer: Buffer): Promise<void> {
  await input.setInputFiles({ name, mimeType: "text/plain", buffer });
}

async function expectPicture(field: Locator): Promise<void> {
  const image = field.locator("img").first();
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
}

async function openSheetPicture(page: Page): Promise<{ cell: Locator; field: Locator }> {
  const cell = page.getByRole("gridcell", { name: /Picture, row 1/ }).first();
  await cell.dblclick();
  const field = page.getByRole("group", { name: "Picture, row 1", exact: true });
  await expect(field).toBeVisible();
  return { cell, field };
}

test("imports board and card back pictures and keeps them after reload", async ({ page }) => {
  await loadEditor(page);
  const table = page.getByRole("img", { name: "Game table" });
  await page.waitForTimeout(300);
  const beforeBoard = await table.screenshot();
  const panel = properties(page);
  await setPicture(panel.locator('input[type="file"]'), "board.png", await png(page));
  await expectPicture(panel);
  await page.waitForTimeout(300);
  expect((await table.screenshot()).equals(beforeBoard)).toBe(false);

  await panel.getByRole("button", { name: "Picture remove", exact: true }).click();
  await expect(panel.locator("img")).toHaveCount(0);
  await panel.getByRole("button", { name: "Project pictures", exact: true }).click();
  await page.getByRole("menuitem", { name: "board.png", exact: true }).click();
  await expectPicture(panel);

  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForTimeout(500);
  await expectPicture(properties(page));
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await page.getByText("Back", { exact: true }).click();
  const card = page.getByRole("img", { name: "Standard card card face" });
  const beforeBack = await card.screenshot();
  await setPicture(
    properties(page).locator('input[type="file"]'),
    "back.png",
    await png(page, "#00aa00"),
  );
  await expectPicture(properties(page));
  await page.waitForTimeout(300);
  expect((await card.screenshot()).equals(beforeBack)).toBe(false);

  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForTimeout(500);
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await page.getByText("Back", { exact: true }).click();
  await expectPicture(properties(page));
  await openPlay(page);
  await expect(page.getByRole("img", { name: "Game table" })).toBeVisible();
});

test("edits pictures in the sheet Popover and a picture region", async ({ page }) => {
  await loadEditor(page);
  await page.getByRole("tab", { name: "Pieces", exact: true }).click();
  await page.getByText("Cards (1)", { exact: true }).click();
  const { cell, field } = await openSheetPicture(page);
  await setPicture(field.locator('input[type="file"]'), "sheet.png", await png(page, "#0000ff"));
  await expectPicture(field);

  await page.keyboard.press("Escape");
  await cell.focus();
  await page.keyboard.press("Enter");
  await expect(field).toBeVisible();
  await setPicture(field.locator('input[type="file"]'), "wrong.png", Buffer.from("not a picture"));
  await expect(
    field.getByRole("alert").filter({ hasText: "Choose a PNG, JPEG, WebP or SVG picture." }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  const panel = properties(page);
  await panel
    .locator("[class*='regionButton']")
    .filter({ hasText: /^Picture$/ })
    .click();
  const card = page.getByRole("img", { name: "Standard card card face" });
  const before = await card.screenshot();
  await setPicture(panel.locator('input[type="file"]'), "region.png", await png(page, "#ff00ff"));
  await expectPicture(panel);
  await page.waitForTimeout(300);
  expect((await card.screenshot()).equals(before)).toBe(false);
});

test("drops a picture on a table piece and keeps SVG inside an image", async ({ page }) => {
  await loadEditor(page);
  await expect
    .poll(() => page.evaluate(() => typeof window.__tableScene === "function"))
    .toBe(true);
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 20;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("No canvas context");
    context.fillStyle = "#00ffff";
    context.fillRect(0, 0, 40, 20);
    const encoded = canvas.toDataURL("image/png").split(",")[1]!;
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], "dropped.png", { type: "image/png" }));
    const table = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Game table"]');
    if (table === null) throw new Error("No table");
    const bounds = table.getBoundingClientRect();
    const scene = window.__tableScene?.();
    const board = scene?.items.find(
      (item) => item.kind === "piece" && item.piece.componentId === "board",
    );
    if (board === undefined || board.kind !== "piece") throw new Error("No board");
    const clientX = bounds.left + board.box.x + board.box.width / 2;
    const clientY = bounds.top + board.box.y + board.box.height / 2;
    table.dispatchEvent(
      new DragEvent("dragover", {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
        clientX,
        clientY,
      }),
    );
    table.dispatchEvent(
      new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
        clientX,
        clientY,
      }),
    );
  });
  await page.waitForTimeout(700);
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Board", exact: true })
    .click();
  await expectPicture(properties(page));

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><script>window.__svgExecuted=true</script><rect width="40" height="20" fill="#ff8800"/></svg>';
  await setPicture(properties(page).locator('input[type="file"]'), "vector.svg", Buffer.from(svg));
  await expectPicture(properties(page));
  expect(
    await page.evaluate(() => (window as unknown as Record<string, unknown>).__svgExecuted),
  ).toBeUndefined();
  expect(await properties(page).locator("img").first().getAttribute("src")).toMatch(
    /^data:image\/svg\+xml;base64,/,
  );
  await expect(properties(page).locator("script")).toHaveCount(0);
});

test("opens a project with a bad picture and link notices", async ({ page }) => {
  await loadEditor(page);
  const project = createDefaultProject();
  const card = project.componentDefinitions.find((definition) => definition.type === "card");
  if (card?.appearance?.kind !== "card") throw new Error("Missing card fixture");
  card.appearance.front.image = "asset:bad";
  project.assets = [{ id: "bad", name: "bad.png", data: "data:image/png;base64,aGVsbG8=" }];
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "Import…", exact: true }).click();
  await page.locator('input[accept=".json"]').setInputFiles({
    name: "pictures.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.getByRole("alert").filter({ hasText: "bad.png" })).toBeVisible();
  await expect(
    page.getByRole("alert").filter({
      hasText: "2 pictures are links and are not loaded. Import them as files.",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "This picture could not be shown." }).first(),
  ).toBeVisible();
});
