import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { loadEditor, openSample } from "./helpers.js";

async function openSheet(page: Page): Promise<Locator> {
  await page
    .getByRole("radiogroup", { name: "Design or Play" })
    .getByText("Design", { exact: true })
    .click();
  const tab = page.getByRole("tab", { name: "Pieces", exact: true });
  await expect(tab).toBeVisible();
  await tab.click();
  const grid = page.getByRole("grid", { name: "Pieces", exact: true });
  await expect(grid).toBeVisible();
  return grid;
}

async function setTheme(page: Page, scheme: "light" | "dark"): Promise<void> {
  const label = scheme === "dark" ? "Dark" : "Light";
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
  await expect(page.getByRole("button", { name: `Theme: ${label}`, exact: true })).toBeVisible();
}

test("sheet cells edit with Enter, typing, Escape, Delete, and Tab", async ({ page }) => {
  await loadEditor(page);
  const grid = await openSheet(page);
  for (const label of ["Tokens (1)", "Dice (1)", "Boards (1)"]) {
    await page.getByText(label, { exact: true }).click();
    await expect(grid.locator('canvas[data-piece-picture="true"]').first()).toBeVisible();
  }
  await page.getByText("Cards (1)", { exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Name", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Face", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Note", exact: true })).toHaveCount(0);

  const textCell = grid.getByRole("gridcell", { name: /^Text, row 1:/ });
  await textCell.click();
  await page.keyboard.press("Enter");
  const editor = page.getByRole("textbox", { name: "Text, row 1", exact: true });
  await expect(editor).toBeVisible();
  await editor.fill("Sheet text");
  await page.keyboard.press("Enter");
  await expect(grid.getByRole("gridcell", { name: /^Text, row 1: Sheet text/ })).toBeVisible();

  await textCell.click();
  await page.keyboard.type("x");
  await expect(editor).toHaveValue("x");
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(textCell).toBeFocused();
  await expect(grid.getByRole("gridcell", { name: /^Text, row 1: Sheet text/ })).toBeVisible();

  await textCell.click();
  await page.keyboard.press("Delete");
  await expect(textCell).toHaveAttribute("aria-label", "Text, row 1: ");
  await expect(grid).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Design items" }).getByRole("button", {
      name: "Card",
      exact: true,
    }),
  ).toBeVisible();

  const copiesCell = grid.getByRole("gridcell", { name: /^Copies, row 1:/ });
  await copiesCell.click();
  await page.keyboard.press("Enter");
  const copiesEditor = page.getByRole("textbox", { name: "Copies, row 1", exact: true });
  await copiesEditor.fill("not a number");
  await page.keyboard.press("Enter");
  await expect(copiesEditor).toHaveValue("not a number");
  await expect(
    page.getByText("Enter a whole number of copies.", { exact: true }).first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(copiesEditor).toHaveCount(0);

  await grid.getByRole("gridcell", { name: /^Name, row 1:/ }).click();
  await page.keyboard.press("Tab");
  await expect(grid.getByRole("gridcell", { name: /^Copies, row 1:/ })).toHaveAttribute(
    "data-cell-active",
    "true",
  );
  const lastCell = grid.getByRole("gridcell", { name: /^Active, row 1:/ });
  await lastCell.evaluate((element) => (element as HTMLElement).focus({ preventScroll: true }));
  await page.keyboard.press("Tab");
  await expect(lastCell).not.toBeFocused();
  await grid.getByRole("gridcell", { name: /^Name, row 1:/ }).dblclick();
  await expect(page.getByRole("tab", { name: "Card faces", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("the sheet keeps its header and first column sticky", async ({ page }) => {
  await loadEditor(page);
  await openSample(page, "Regicide");
  const grid = await openSheet(page);
  const scroller = grid.locator("..");
  await scroller.evaluate((element) => {
    element.scrollTop = 300;
    element.scrollLeft = 500;
  });
  await expect
    .poll(async () => {
      const header = await grid.locator('[role="row"][aria-rowindex="1"]').boundingBox();
      const bounds = await scroller.boundingBox();
      return header !== null && bounds !== null && Math.abs(header.y - bounds.y) < 2;
    })
    .toBe(true);
  await expect
    .poll(async () => {
      const name = await grid
        .getByRole("gridcell", { name: /^Name, row / })
        .first()
        .boundingBox();
      const bounds = await scroller.boundingBox();
      return name !== null && bounds !== null && Math.abs(name.x - bounds.x) < 2;
    })
    .toBe(true);
});

test("the sheet adds a piece row and a text column", async ({ page }) => {
  await loadEditor(page);
  const grid = await openSheet(page);
  await page.getByText("Cards (1)", { exact: true }).click();
  await page.getByRole("button", { name: "Add column", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Column 1", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Design items" }).getByRole("button", {
      name: "Card 2",
      exact: true,
    }),
  ).toBeVisible();
  await expect(grid).toBeVisible();
});

test("Regicide rows are virtualized, shift selects rows, and a key reaches the next picture", async ({
  page,
}) => {
  await loadEditor(page);
  await openSample(page, "Regicide");
  const grid = await openSheet(page);
  await expect(page.getByText("Cards (54)", { exact: true })).toBeVisible();
  const rows = grid.locator('[role="row"][data-row-index]');
  expect(await rows.count()).toBeLessThan(54);
  expect(await rows.count()).toBeGreaterThan(0);

  await grid.getByRole("gridcell", { name: /^Name, row 1:/ }).click();
  await page.keyboard.press("Shift+ArrowDown");
  await expect(grid.locator('[role="gridcell"][data-row-index="0"]').first()).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(grid.locator('[role="gridcell"][data-row-index="1"]').first()).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("complementary", { name: "Properties" }).getByText("2 pieces", { exact: true }),
  ).toBeVisible();

  const count = await rows.count();
  const lastIndex = Number(await rows.nth(count - 1).getAttribute("data-row-index"));
  const nextIndex = lastIndex + 1;
  expect(nextIndex).toBeLessThan(54);
  await expect(grid.locator(`[role="row"][data-row-index="${nextIndex}"]`)).toHaveCount(0);
  const lastText = grid.locator(
    `[role="gridcell"][data-row-index="${lastIndex}"][data-column-index="4"]`,
  );
  await lastText.evaluate((element) => (element as HTMLElement).focus({ preventScroll: true }));
  const started = Date.now();
  await page.keyboard.type("x");
  await page.keyboard.press("Enter");
  await expect(
    grid.locator(`[role="row"][data-row-index="${nextIndex}"] canvas[data-piece-picture="true"]`),
  ).toBeVisible();
  const elapsed = Date.now() - started;
  console.log(`Regicide sheet key-to-next-picture: ${elapsed} ms`);
  expect(elapsed).toBeLessThan(2000);
});

test("sheet screenshots cover both sizes and themes", async ({ browser }) => {
  for (const width of [1440, 1024]) {
    for (const scheme of ["light", "dark"] as const) {
      const context = await browser.newContext({
        viewport: { width, height: width === 1440 ? 900 : 768 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      try {
        await loadEditor(page);
        await openSample(page, "Regicide");
        await setTheme(page, scheme);
        await openSheet(page);
        await page.screenshot({
          path: `/tmp/design-sheet-regicide-${width}-${scheme}.png`,
          fullPage: true,
        });
      } finally {
        await context.close();
      }
    }
  }
});
