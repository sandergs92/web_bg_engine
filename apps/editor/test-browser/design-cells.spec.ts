import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { CellAddress, Project } from "@web-bg/engine";

import {
  addZone,
  choose,
  chooseRadio,
  exportProject,
  fill,
  loadEmptyTable,
  properties,
  selectTree,
  setTheme,
} from "./design-acceptance-helpers.js";
import { expectNoDocumentScrolling } from "./helpers.js";

function at(row: number, column: number): CellAddress {
  return { row, column };
}

function triangleMissing(rows: number): CellAddress[] {
  const missing: CellAddress[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = row + 1; column < rows; column += 1) {
      missing.push(at(row, column));
    }
  }
  return missing;
}

async function shape(page: Page, x: number, y: number, width: number, height: number) {
  await fill(page, "X", x);
  await fill(page, "Y", y);
  await fill(page, "Width", width);
  await fill(page, "Height", height);
}

async function names(page: Page, fromBottom = true) {
  await choose(page, "Names of the cells", "Letters and numbers");
  await choose(page, "Row labels", "Numbers");
  await choose(page, "Column labels", "Letters");
  await choose(page, "Row 1 stands", fromBottom ? "At the bottom" : "At the top");
}

async function showCellFields(page: Page) {
  await properties(page)
    .getByRole("heading", { name: "Cells", exact: true })
    .evaluate((element) => element.scrollIntoView({ block: "start" }));
}

async function showPanels(page: Page) {
  const tree = page.getByRole("button", { name: "Show tree", exact: true });
  if ((await tree.count()) > 0) await tree.click();
  const inspector = page.getByRole("button", { name: "Show inspector", exact: true });
  if ((await inspector.count()) > 0) await inspector.click();
}

async function buildBoards(page: Page): Promise<Project> {
  await loadEmptyTable(page);
  await addZone(page, "Grid", "Hex board");
  await shape(page, 20, 20, 280, 280);
  await chooseRadio(page, "Shape", "Six-sided");
  await choose(page, "Outline", "Slanted board");
  await fill(page, "Rows", 7);
  await fill(page, "Columns", 7);
  await fill(page, "Top", "#C2272D");
  await fill(page, "Bottom", "#C2272D");
  await fill(page, "Left", "#2457C5");
  await fill(page, "Right", "#2457C5");
  await names(page);

  await addZone(page, "Grid", "Triangle board");
  await shape(page, 320, 20, 240, 240);
  await chooseRadio(page, "Shape", "Six-sided");
  await choose(page, "Outline", "Triangle");
  await fill(page, "Rows", 5);
  await names(page, false);
  return exportProject(page);
}

function expectBoards(project: Project) {
  const hex = project.zoneDefinitions.find((zone) => zone.name === "Hex board");
  const triangle = project.zoneDefinitions.find((zone) => zone.name === "Triangle board");
  expect(hex).toMatchObject({
    name: "Hex board",
    type: "grid",
    grid: { rows: 7, columns: 7, cells: "hex" },
    sides: { top: "#C2272D", bottom: "#C2272D", left: "#2457C5", right: "#2457C5" },
    cellNames: { rows: "numbers", columns: "letters", fromBottom: true },
  });
  expect(hex?.grid?.missing).toBeUndefined();
  expect(triangle).toMatchObject({
    name: "Triangle board",
    type: "grid",
    grid: { rows: 5, columns: 5, cells: "hex", missing: triangleMissing(5) },
    cellNames: { rows: "numbers", columns: "letters" },
  });
}

test("builds grid cells through Design and captures both sizes and themes", async ({ page }) => {
  test.setTimeout(300_000);
  const built = await buildBoards(page);
  expectBoards(built);

  await selectTree(page, "Hex board");
  await page.getByRole("button", { name: "Leave out cells", exact: true }).click();
  const a7 = page.getByRole("button", { name: "Leave out A7", exact: true });
  await a7.focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("button", { name: "Leave out B7", exact: true }),
  ).toBeFocused();
  const d4 = page.getByRole("button", { name: "Leave out D4", exact: true });
  await d4.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Bring back D4", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const bringBack = page.getByRole("button", { name: "Bring back D4", exact: true });
  const bringBackBox = await bringBack.boundingBox();
  if (bringBackBox === null) throw new Error("The D4 focus proxy has no bounds.");
  await page.mouse.click(
    bringBackBox.x + bringBackBox.width / 2,
    bringBackBox.y + bringBackBox.height / 2,
  );
  await expect(page.getByRole("button", { name: "Leave out D4", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  const leaveAgain = page.getByRole("button", { name: "Leave out D4", exact: true });
  const leaveAgainBox = await leaveAgain.boundingBox();
  if (leaveAgainBox === null) throw new Error("The D4 focus proxy has no bounds.");
  await page.mouse.click(
    leaveAgainBox.x + leaveAgainBox.width / 2,
    leaveAgainBox.y + leaveAgainBox.height / 2,
  );
  await expect(page.getByRole("button", { name: "Bring back D4", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const withMissing = await exportProject(page);
  expect(
    withMissing.zoneDefinitions.find((zone) => zone.name === "Hex board")?.grid?.missing,
  ).toContainEqual(at(3, 3));
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Leave out D4", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Bring back D4", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Leave out cells", exact: true }),
  ).toBeVisible();

  for (const width of [1440, 1024] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      await setTheme(page, scheme);
      await showPanels(page);
      await selectTree(page, "Hex board");
      const done = page.getByRole("button", { name: "Done", exact: true });
      if ((await done.count()) > 0) await done.click();
      await showCellFields(page);
      await page.screenshot({
        path: `/tmp/cells-inspector-${width}-${scheme}.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Leave out cells", exact: true }).click();
      await showCellFields(page);
      await page.screenshot({
        path: `/tmp/cells-leave-out-${width}-${scheme}.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Done", exact: true }).click();
      await selectTree(page, "Triangle board");
      await showCellFields(page);
      await page.screenshot({
        path: `/tmp/cells-triangle-${width}-${scheme}.png`,
        fullPage: true,
      });
      await expectNoDocumentScrolling(page);
    }
  }
});
