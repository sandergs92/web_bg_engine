import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";
import { createDiceProject } from "../test/fixtures/diceProject.js";
import { exportProject } from "./design-acceptance-helpers.js";
import { designScene, expectNoDocumentScrolling, importProject, loadEditor } from "./helpers.js";

test.setTimeout(240_000);

async function dismissNewProject(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "New project" });
  const visible = await dialog.waitFor({ state: "visible", timeout: 750 }).then(
    () => true,
    () => false,
  );
  if (!visible) return;
  await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  await expect(dialog).toHaveCount(0);
}

async function loadDesign(page: Page, project: Project = createDiceProject()): Promise<void> {
  await loadEditor(page, { fixture: false });
  await importProject(page, project, { hook: true });
  await expect(
    page.getByRole("button", { name: "Project: Dice fixture", exact: true }),
  ).toBeVisible();
  await dismissNewProject(page);
  await expect(page.getByRole("region", { name: "Design canvas", exact: true })).toBeVisible();
}

async function choose(
  page: Page,
  label: string,
  option: string,
  optionValue?: string,
): Promise<void> {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  const target =
    optionValue === undefined
      ? page.getByRole("option", { name: option, exact: true }).locator("visible=true")
      : page.locator(`[role="option"][value="${optionValue}"]:visible`);
  await target.last().click();
}

async function sheetByName(page: Page, name: string) {
  const project = await exportProject(page);
  const sheet = project.sheets?.find((candidate) => candidate.name === name);
  if (sheet === undefined) throw new Error(`Missing sheet ${name}`);
  return sheet;
}

async function sheetBox(page: Page, id: string) {
  const scene = await designScene(page);
  const sheet = scene.items.find((item) => item.kind === "sheet" && item.sheetId === id);
  if (sheet?.kind !== "sheet") throw new Error(`Missing scene sheet ${id}`);
  return sheet.box;
}

async function sheetPoint(page: Page, id: string): Promise<{ x: number; y: number }> {
  const scene = await designScene(page);
  const sheet = scene.items.find((item) => item.kind === "sheet" && item.sheetId === id);
  const canvas = page.getByRole("img", { name: "Game table" });
  const bounds = await canvas.boundingBox();
  if (sheet?.kind !== "sheet" || bounds === null) throw new Error(`Missing sheet ${id}`);
  return {
    x: bounds.x + sheet.box.x + sheet.box.width / 2,
    y: bounds.y + sheet.box.y + sheet.box.height / 2,
  };
}

async function setTheme(page: Page, scheme: "light" | "dark"): Promise<void> {
  const label = scheme === "dark" ? "Dark" : "Light";
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
  await expect(page.getByRole("button", { name: `Theme: ${label}`, exact: true })).toBeVisible();
}

test("edits score sheets in Design and moves and resizes them on the canvas", async ({ page }) => {
  await loadDesign(page);
  await expect(page.getByText("Score sheets", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add score sheet", exact: true }).click();
  await page.getByRole("menuitem", { name: /Score sheet/ }).click();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(
    "Score sheet 2",
  );
  await expect(page.getByLabel("Row 1 label", { exact: true })).toHaveValue("Heading");
  await expect(page.getByLabel("Row 4 label", { exact: true })).toHaveValue("Line 3");
  await page.getByRole("button", { name: "Open row 2", exact: true }).click();
  await page.getByLabel("Row 2 label", { exact: true }).fill("Ones");
  await choose(page, "Shows", "Ones", "value:ones");
  await choose(page, "While empty shows", "Ones preview");
  await choose(page, "A click plays", "Score Fours");
  await page.getByRole("button", { name: "Add a row", exact: true }).click();
  await page.getByRole("menuitem", { name: "Total", exact: true }).click();
  await page.getByLabel("Row 3 label", { exact: true }).fill("Total score");
  await choose(page, "Kind", "Total");
  await choose(page, "Shows", "Total", "value:total");
  await page.getByLabel("X", { exact: true }).fill("40");
  await page.getByLabel("Y", { exact: true }).fill("50");
  await page.getByLabel("Width", { exact: true }).fill("300");
  await page.getByLabel("Height", { exact: true }).fill("200");
  await choose(page, "In play", "Never");
  await choose(page, "In play", "Always");
  await page.getByRole("button", { name: "Drag row 2", exact: true }).focus();
  await page.keyboard.press("ArrowDown");
  await page.getByRole("button", { name: "Open row 4", exact: true }).click();
  await page.getByRole("button", { name: "Delete row", exact: true }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Renamed sheet");
  let sheet = await sheetByName(page, "Renamed sheet");
  expect(sheet.shape).toMatchObject({ x: 40, y: 50, width: 300, height: 200 });
  expect(sheet.rows.some((row) => row.label === "Total score")).toBe(true);

  await page.getByRole("button", { name: "Actions for Renamed sheet", exact: true }).click();
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await expect(page.getByRole("button", { name: "Renamed sheet copy", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Actions for Renamed sheet copy", exact: true }).click();
  await page
    .getByRole("menuitem", { name: "Delete", exact: true })
    .locator("visible=true")
    .last()
    .click();
  await expect(page.getByRole("button", { name: "Renamed sheet copy", exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Renamed sheet copy", exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Actions for Renamed sheet copy", exact: true })
    .click({ force: true });
  await page
    .getByRole("menuitem", { name: "Delete", exact: true })
    .locator("visible=true")
    .last()
    .click();
  await page.getByRole("button", { name: "Renamed sheet", exact: true }).click();
  sheet = await sheetByName(page, "Renamed sheet");
  const before = await sheetBox(page, sheet.id);
  const point = await sheetPoint(page, sheet.id);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 45, point.y + 25, { steps: 6 });
  await page.mouse.up();
  const moved = await sheetBox(page, sheet.id);
  expect(moved.x).not.toBe(before.x);
  await page.getByRole("img", { name: "Game table" }).focus();
  const beforeKey = await sheetBox(page, sheet.id);
  await page.keyboard.press("ArrowRight");
  const afterKey = await sheetBox(page, sheet.id);
  expect(afterKey.x).toBeGreaterThan(beforeKey.x);

  const handle = page.getByRole("button", {
    name: "Bottom-right corner of Renamed sheet",
    exact: true,
  });
  const handleBox = await handle.boundingBox();
  if (handleBox === null) throw new Error("Missing resize handle");
  const beforeResize = await sheetBox(page, sheet.id);
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox.x + 35, handleBox.y + 25, { steps: 5 });
  await page.mouse.up();
  const afterResize = await sheetBox(page, sheet.id);
  expect(afterResize.width).toBeGreaterThan(beforeResize.width);
  expect(afterResize.height).toBeGreaterThan(beforeResize.height);

  await page.getByRole("textbox", { name: "Name", exact: true }).fill("");
  await expect(page.getByRole("alert")).toHaveText("The name cannot be empty.");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Renamed sheet");
  await expectNoDocumentScrolling(page);
});

test("opens a canvas row and pastes labels below it", async ({ page }) => {
  await loadDesign(page);
  await page.getByRole("button", { name: "Score sheet", exact: true }).click();
  const sheet = await sheetByName(page, "Score sheet");
  const scene = await designScene(page);
  const item = scene.items.find(
    (candidate) => candidate.kind === "sheet" && candidate.sheetId === sheet.id,
  );
  const row = item?.kind === "sheet" ? item.rows[1] : undefined;
  const canvas = page.getByRole("img", { name: "Game table" });
  const bounds = await canvas.boundingBox();
  if (row === undefined || bounds === null) throw new Error("Missing score-sheet row.");
  await page.mouse.click(bounds.x + row.box.x + 10, bounds.y + row.box.y + row.box.height / 2);
  await expect(page.getByRole("textbox", { name: "Row 2 label", exact: true })).toHaveValue("Ones");
  await expect(page.getByRole("combobox", { name: "Kind", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Paste rows", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Paste rows", exact: true });
  await dialog.getByRole("textbox", { name: "Row labels", exact: true }).fill("Alpha\nBeta");
  await dialog.getByRole("button", { name: "Paste rows", exact: true }).click();
  const pasted = await sheetByName(page, "Score sheet");
  expect(pasted.rows.map((candidate) => candidate.label)).toEqual([
    "Score",
    "Ones",
    "Alpha",
    "Beta",
    "Twos",
    "Fours",
    "Sixes",
    "Total",
  ]);

  await page
    .getByRole("button", { name: "Drag row 2", exact: true })
    .dragTo(page.getByRole("button", { name: "Open row 4", exact: true }));
  const dragged = await sheetByName(page, "Score sheet");
  expect(dragged.rows.map((candidate) => candidate.label)).toEqual([
    "Score",
    "Alpha",
    "Beta",
    "Ones",
    "Twos",
    "Fours",
    "Sixes",
    "Total",
  ]);
});

test("keeps row label focus during continuous editing and keyboard moves", async ({ page }) => {
  await loadDesign(page);
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Score sheet", exact: true })
    .click();
  const label = page.getByRole("textbox", { name: "Row 2 label", exact: true });
  await label.click();
  await label.press("Control+a");
  await page.keyboard.type("Ones", { delay: 20 });
  await expect(label).toHaveValue("Ones");
  await expect(label).toBeFocused();

  await page.getByRole("button", { name: "Drag row 2", exact: true }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("textbox", { name: "Row 3 label", exact: true })).toHaveValue("Ones");
  await expect(page.getByRole("button", { name: "Drag row 3", exact: true })).toBeFocused();
});

test("moves a sheet with arrows after opening a row", async ({ page }) => {
  await loadDesign(page);
  const sheet = await sheetByName(page, "Score sheet");
  const point = await sheetPoint(page, sheet.id);
  await page.mouse.click(point.x, point.y);
  const before = await sheetBox(page, sheet.id);
  await page.getByRole("img", { name: "Game table" }).focus();
  await page.keyboard.press("ArrowRight");
  const after = await sheetBox(page, sheet.id);
  expect(after.x).toBeGreaterThan(before.x);
});

test("keeps sheet selection after row deletion and undo", async ({ page }) => {
  await loadDesign(page);
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Score sheet", exact: true })
    .click();
  await page.getByRole("button", { name: "Add a row", exact: true }).click();
  await page.getByRole("menuitem", { name: "Line", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Score sheet");

  await page.getByRole("button", { name: "Open row 2", exact: true }).click();
  await page.getByRole("button", { name: "Delete row", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Score sheet");
  await expect(page.getByRole("combobox", { name: "Kind", exact: true })).toBeVisible();
});

test("captures Design score sheets at both sizes and themes", async ({ page }) => {
  for (const width of [1440, 1024]) {
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      await loadDesign(page);
      const showTree = page.getByRole("button", { name: "Show tree", exact: true });
      if ((await showTree.count()) > 0) await showTree.click();
      await page.getByRole("button", { name: "Score sheet", exact: true }).click();
      await setTheme(page, scheme);
      await page.screenshot({ path: `/tmp/sheet-design-${width}-${scheme}.png`, fullPage: true });
      await expectNoDocumentScrolling(page);
    }
  }
});
