import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";

import { formatTable, parseTable } from "../src/design/sheet/paste.js";

import { loadEditor, openSample } from "./helpers.js";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const regicide = JSON.parse(
  readFileSync(new URL("../src/samples/regicide.json", import.meta.url), "utf8"),
) as Project;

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

async function pasteText(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => {
    const grid = document.querySelector('[role="grid"][aria-label="Pieces"]');
    if (grid === null) throw new Error("Pieces grid is missing.");
    const transfer = new DataTransfer();
    transfer.setData("text/plain", value);
    grid.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }),
    );
  }, text);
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
  expect(await textCell.evaluate((element) => getComputedStyle(element).boxShadow)).toBe("none");
  expect(await textCell.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe(
    "solid",
  );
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

test("the column menu renames, changes kind, moves, and deletes a whole column", async ({
  page,
}) => {
  await loadEditor(page);
  const grid = await openSheet(page);
  await page.getByText("Cards (1)", { exact: true }).click();
  await page.getByRole("button", { name: "Actions for Rank", exact: true }).click();
  await expect(
    page.getByRole("menuitem", { name: "Number", exact: true }).locator("svg"),
  ).toHaveCount(1);
  await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
  const rename = page.getByRole("dialog", { name: "Rename Rank" });
  await rename.getByRole("textbox", { name: "Column name", exact: true }).fill("Value");
  await rename.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: /^Value/ })).toBeVisible();

  await page.getByRole("button", { name: "Actions for Value", exact: true }).click();
  await page.getByRole("menuitem", { name: "Yes or no", exact: true }).click();
  await expect(page.getByText(/could not be read as yes or no/)).toBeVisible();
  await page.getByRole("button", { name: "Actions for Value", exact: true }).click();
  await page.getByRole("menuitem", { name: "Text", exact: true }).click();
  await expect(grid.getByRole("gridcell", { name: /^Value, row 1: yes/ })).toBeVisible();

  await page.getByRole("button", { name: "Actions for Value", exact: true }).click();
  await page.getByRole("menuitem", { name: /Players see this/ }).click();
  await page.getByRole("button", { name: "Actions for Value", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /Players see this: no/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Actions for Value", exact: true }).click();
  await page.getByRole("menuitem", { name: "Move right", exact: true }).click();
  const headers = await page.getByRole("columnheader").allInnerTexts();
  expect(headers.indexOf("Active")).toBeLessThan(headers.indexOf("Value"));

  await page.getByRole("button", { name: "Actions for Value", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const remove = page.getByRole("dialog", { name: "Delete Value?" });
  await expect(remove.getByText(/Used by/)).toBeVisible();
  await remove.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: /^Value/ })).toHaveCount(0);
});

test("rectangle selection, clipboard, cut, and single-value paste work together", async ({
  page,
}) => {
  await loadEditor(page);
  await openSample(page, "Regicide");
  const grid = await openSheet(page);
  const cell = (row: number, column: number) =>
    grid.locator(`[role="gridcell"][data-row-index="${row}"][data-column-index="${column}"]`);
  const start = await cell(0, 0).boundingBox();
  const end = await cell(2, 2).boundingBox();
  if (start === null || end === null) throw new Error("Sheet cells have no bounds.");
  await page.mouse.move(start.x + 5, start.y + 5);
  await page.mouse.down();
  await page.mouse.move(end.x + 5, end.y + 5, { steps: 5 });
  await page.mouse.up();
  for (let row = 0; row <= 2; row += 1) {
    for (let column = 0; column <= 2; column += 1) {
      await expect(cell(row, column)).toHaveAttribute("aria-selected", "true");
    }
  }
  await expect(cell(3, 0)).toHaveAttribute("aria-selected", "false");

  await page.keyboard.press("Control+a");
  await expect(
    page.getByRole("complementary", { name: "Properties" }).getByText("54 pieces", { exact: true }),
  ).toBeVisible();
  await expect(cell(53, 9)).toHaveAttribute("aria-selected", "true");
  await grid.locator("..").evaluate((element) => {
    element.scrollTop = 0;
  });
  await expect(cell(0, 1)).toBeVisible();
  await page.getByRole("button", { name: "Actions for Face", exact: true }).click();
  await page.getByRole("menuitem", { name: "Copy with column names", exact: true }).click();
  const wholeColumn = parseTable(await page.evaluate(() => navigator.clipboard.readText()));
  expect(wholeColumn[0]).toEqual(["Face"]);
  expect(wholeColumn).toHaveLength(55);
  expect(wholeColumn[1]).toEqual(["Number card"]);

  await cell(0, 3).click();
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Control+c");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(parseTable(copied)).toEqual([["Number card"], ["Number card"]]);
  await page.keyboard.press("Control+x");
  await expect(cell(0, 3)).toHaveAttribute("aria-label", "Face, row 1: Automatic");
  await expect(cell(1, 3)).toHaveAttribute("aria-label", "Face, row 2: Automatic");
  await page.keyboard.press("Control+z");
  await expect(cell(0, 3)).toHaveAttribute("aria-label", "Face, row 1: Number card");
  await expect(cell(1, 3)).toHaveAttribute("aria-label", "Face, row 2: Number card");

  await cell(0, 3).click();
  await page.keyboard.press("Shift+ArrowDown");
  await pasteText(page, "Enemy card");
  await expect(cell(0, 3)).toHaveAttribute("aria-label", "Face, row 1: Enemy card");
  await expect(cell(1, 3)).toHaveAttribute("aria-label", "Face, row 2: Enemy card");
  await page.keyboard.press("Delete");
  await expect(cell(0, 3)).toHaveAttribute("aria-label", "Face, row 1: Automatic");
  await expect(cell(1, 3)).toHaveAttribute("aria-label", "Face, row 2: Automatic");
  await page.keyboard.press("Control+z");
  await expect(cell(0, 3)).toHaveAttribute("aria-label", "Face, row 1: Enemy card");
  await expect(cell(1, 3)).toHaveAttribute("aria-label", "Face, row 2: Enemy card");

  await cell(0, 0).click();
  await page.keyboard.press("Shift+ArrowDown");
  await pasteText(page, "Name");
  await expect(cell(0, 0)).toHaveAttribute("aria-label", "Name, row 1: Name");
  await expect(cell(1, 0)).toHaveAttribute("aria-label", "Name, row 2: Name");
});

test("pastes 54 Regicide cards into an empty sheet in one undo step", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "Card", exact: true }).click();
  await tree.getByRole("button", { name: "Actions for Card", exact: true }).hover();
  await tree.getByRole("button", { name: "Actions for Card", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const remove = page.getByRole("dialog", { name: "Delete Card?" });
  if ((await remove.count()) > 0) {
    await remove.getByRole("button", { name: "Delete", exact: true }).click();
  }
  await expect(tree.getByRole("button", { name: "Card", exact: true })).toHaveCount(0);
  const grid = await openSheet(page);
  await expect(page.getByText("Cards (0)", { exact: true })).toBeVisible();
  const cards = regicide.componentDefinitions.filter((piece) => piece.type === "card");
  const value = (piece: (typeof cards)[number], name: string): string =>
    String(piece.attributes.find((attribute) => attribute.name === name)?.defaultValue ?? "");
  const text = formatTable([
    ["Name", "Suit", "Rank", "Value", "Attack", "Health"],
    ...cards.map((piece) => [
      piece.name ?? "",
      value(piece, "Suit"),
      value(piece, "Rank"),
      value(piece, "Value"),
      value(piece, "Attack"),
      value(piece, "Health"),
    ]),
  ]);
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await grid.focus();
  const started = Date.now();
  await page.keyboard.press("Control+v");
  await expect(page.getByText("Cards (54)", { exact: true })).toBeVisible();
  const elapsed = Date.now() - started;
  console.log(`Regicide 54-row paste: ${elapsed} ms`);
  expect(elapsed).toBeLessThan(1000);
  await expect(page.getByText("Created 54 pieces.", { exact: true })).toBeVisible();
  await page.getByRole("gridcell", { name: /^Name, row 1:/ }).click();
  const properties = page.getByRole("complementary", { name: "Properties" });
  await expect(properties.getByRole("textbox", { name: "Copies", exact: true })).toHaveValue("1");
  await expect(properties.getByRole("combobox", { name: "Starts in", exact: true })).toHaveValue(
    "pool",
  );
  await page.keyboard.press("Control+z");
  await expect(page.getByText("Cards (0)", { exact: true })).toBeVisible();
});

test("external selections reshape the rectangle and limit fallback operations", async ({
  page,
}) => {
  await loadEditor(page);
  await openSample(page, "Regicide");
  const grid = await openSheet(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  const cell = (row: number, column: number) =>
    grid.locator(`[role="gridcell"][data-row-index="${row}"][data-column-index="${column}"]`);
  await tree.getByRole("button", { name: "Expand Number card, 40 cards" }).click();
  await tree.getByRole("button", { name: "2 of Clubs", exact: true }).click();
  await tree.getByRole("button", { name: "3 of Clubs", exact: true }).click({
    modifiers: ["Shift"],
  });
  await expect(cell(0, 0)).toHaveAttribute("aria-selected", "true");
  await expect(cell(1, 10)).toHaveAttribute("aria-selected", "true");
  await cell(0, 0).focus();
  await page.keyboard.press("Control+c");
  const fullRectangle = parseTable(await page.evaluate(() => navigator.clipboard.readText()));
  expect(fullRectangle).toHaveLength(2);
  expect(fullRectangle[0]).toHaveLength(11);

  await cell(0, 1).click();
  await tree.getByRole("button", { name: "4 of Clubs", exact: true }).click({
    modifiers: ["Shift"],
  });
  await expect(cell(0, 1)).toHaveAttribute("data-cell-active", "true");
  await cell(0, 1).focus();
  await page.keyboard.press("Control+c");
  expect(parseTable(await page.evaluate(() => navigator.clipboard.readText()))).toEqual([["1"]]);
  await page.keyboard.press("Delete");
  await expect(cell(0, 1)).toHaveAttribute("aria-label", "Copies, row 1: 0");
  await expect(cell(2, 1)).toHaveAttribute("aria-label", "Copies, row 3: 1");
  await pasteText(page, "1");
  await expect(cell(0, 1)).toHaveAttribute("aria-label", "Copies, row 1: 1");
  await expect(cell(2, 1)).toHaveAttribute("aria-label", "Copies, row 3: 1");
});

test("keyboard reaches headers and add controls and the grid keeps one tab stop", async ({
  page,
}) => {
  await loadEditor(page);
  await openSample(page, "Regicide");
  const grid = await openSheet(page);
  await grid.getByRole("gridcell", { name: /^Rank, row 1:/ }).click();
  await page.keyboard.press("ArrowUp");
  const rankHeader = page.getByRole("columnheader", { name: "Rank", exact: true });
  await expect(rankHeader).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Rename", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await rankHeader.focus();
  for (let index = 0; index < 4; index += 1) await page.keyboard.press("ArrowRight");
  const addColumn = grid.locator('[role="columnheader"][aria-colindex="12"]');
  await expect(addColumn).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("columnheader", { name: "Column 1", exact: true })).toBeVisible();

  const first = grid.getByRole("gridcell", { name: /^Name, row 1:/ });
  await first.click();
  await grid.locator("..").evaluate((element) => {
    element.scrollTop = 1000;
  });
  await expect(grid).toHaveAttribute("tabindex", "0");
  const tabStops = page.locator(
    '[role="grid"][aria-label="Pieces"][tabindex="0"], [role="grid"][aria-label="Pieces"] [tabindex="0"]',
  );
  await expect(tabStops).toHaveCount(1);
  await grid.focus();
  await expect(first).toBeFocused();
  await expect(grid).toHaveAttribute("tabindex", "-1");
  await expect(tabStops).toHaveCount(1);

  await page.keyboard.press("Control+a");
  await page.keyboard.press("ArrowDown");
  const addCard = page.getByRole("button", { name: "Add card", exact: true });
  await expect(addCard).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Cards (55)", { exact: true })).toBeVisible();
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
      const header = await grid.locator('[role="row"][aria-rowindex="0"]').boundingBox();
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
    `[role="gridcell"][data-row-index="${lastIndex}"][data-column-index="5"]`,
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
        const grid = await openSheet(page);
        await page.screenshot({
          path: `/tmp/design-sheet-regicide-${width}-${scheme}.png`,
          fullPage: true,
        });
        await page.getByRole("gridcell", { name: /^Name, row 1:/ }).click();
        await page.keyboard.press("Shift+ArrowDown");
        await page.screenshot({
          path: `/tmp/design-sheet-selection-${width}-${scheme}.png`,
          fullPage: true,
        });
        await page.getByRole("button", { name: "Actions for Rank", exact: true }).click();
        await expect(page.getByRole("menuitem", { name: "Rename", exact: true })).toBeVisible();
        await page.screenshot({
          path: `/tmp/design-sheet-menu-${width}-${scheme}.png`,
          fullPage: false,
        });
        await page.keyboard.press("Escape");
        await page.getByRole("gridcell", { name: /^Face, row 1:/ }).click();
        await pasteText(
          page,
          formatTable([
            ["Face", "Starts in", "Rank"],
            ["Missing face", "Nowhere", "9"],
          ]),
        );
        await expect(page.getByText("Paste problems", { exact: true })).toBeVisible();
        await page.screenshot({
          path: `/tmp/design-sheet-paste-${width}-${scheme}.png`,
          fullPage: true,
        });
        await page.getByRole("button", { name: /2 of Clubs, Face:/ }).click();
        await expect(grid.getByRole("gridcell", { name: /^Face, row 1:/ })).toHaveAttribute(
          "data-cell-active",
          "true",
        );
        await page.getByRole("button", { name: "Close notice", exact: true }).click();
        await expect(page.getByText("Paste problems", { exact: true })).toHaveCount(0);
      } finally {
        await context.close();
      }
    }
  }
});
