import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";

import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import { exportProject, selectTree, setTheme, tree } from "./design-acceptance-helpers.js";
import { importProject, loadEditor, openDesign, openPlay, startDeal } from "./helpers.js";

function leaveProject(): Project {
  const project = createDefaultProject();
  project.name = "Layout boards";
  const first = project.layouts[0]!;
  const shared = project.zoneDefinitions.find((zone) => zone.id === "grid")!;
  shared.name = "Shared grid";
  shared.grid = { rows: 2, columns: 2, cells: "hex" };
  const boardA = structuredClone(shared);
  boardA.id = "grid-a";
  boardA.name = "Board A";
  const boardB = structuredClone(shared);
  boardB.id = "grid-b";
  boardB.name = "Board B";
  boardB.grid = { rows: 3, columns: 3, cells: "hex" };
  project.zoneDefinitions.push(boardA, boardB);
  const second = structuredClone(first);
  second.id = "layout-second";
  second.name = "Second layout";
  second.zones.find((zone) => zone.id === "grid")!.componentIds = ["die-b"];
  second.zones.push({ id: "grid-b", definitionId: "grid-b", seatId: null, componentIds: [] });
  second.components = second.components.map((piece) =>
    piece.id === "die"
      ? { ...piece, id: "die-b", zoneId: "grid", cell: { row: 0, column: 0 } }
      : piece,
  );
  first.zones.push({ id: "grid-a", definitionId: "grid-a", seatId: null, componentIds: [] });
  const die = first.components.find((piece) => piece.id === "die")!;
  die.cell = { row: 0, column: 0 };
  first.components.push(
    { ...die, id: "die-2", cell: { row: 0, column: 1 }, position: 1 },
    { ...die, id: "die-3", cell: { row: 1, column: 0 }, position: 2 },
  );
  first.zones.find((zone) => zone.id === "grid")!.componentIds = ["die", "die-2", "die-3"];
  project.layouts.push(second);
  project.derivedValues = [
    {
      id: "score",
      name: "Score",
      formula: { kind: "zoneCount", zoneId: { kind: "literal", value: "grid" } },
      sourceId: "source-rulebook",
      perSeat: true,
    },
    {
      id: "mark",
      name: "Mark",
      formula: { kind: "literal", value: [{ row: 0, column: 0 }] },
      sourceId: "source-rulebook",
      pins: [{ target: { kind: "zone", zoneId: "grid" }, label: "Mark" }],
      highlight: { zoneId: "grid" },
    },
  ];
  project.sheets = [
    {
      id: "score-sheet",
      name: "Score sheet",
      shape: { kind: "rectangle", x: 0, y: 300, width: 200, height: 80 },
      rows: [{ id: "score-row", kind: "line", label: "Score", valueId: "score" }],
    },
  ];
  return project;
}

async function openLayout(page: Page, name: string): Promise<void> {
  const layout = page.getByRole("combobox", { name: "Layout", exact: true });
  await layout.click();
  await page.getByRole("option", { name, exact: true }).click();
  await expect(layout).toHaveValue(name);
}

async function actions(page: Page, name: string): Promise<void> {
  await tree(page)
    .getByRole("button", { name: `Actions for ${name}`, exact: true })
    .click();
}

async function showPanels(page: Page): Promise<void> {
  const showTree = page.getByRole("button", { name: "Show tree", exact: true });
  if ((await showTree.count()) > 0) await showTree.click();
  const showInspector = page.getByRole("button", { name: "Show inspector", exact: true });
  if ((await showInspector.count()) > 0) await showInspector.click();
}

async function sceneSummary(page: Page) {
  return page.evaluate(() => {
    const items = window.__tableScene?.().items ?? [];
    return {
      zones: items.filter((item) => item.kind === "zone").map((item) => item.zoneId),
      pins: items.filter((item) => item.kind === "pin").length,
      marks: items.filter((item) => item.kind === "mark").length,
      sheetValues: items
        .filter((item) => item.kind === "sheetCell")
        .map((item) => (item.kind === "sheetCell" ? item.value : null)),
    };
  });
}

test("layout zones can be left out, brought back, and played without them", async ({ page }) => {
  test.info().setTimeout(300_000);
  await loadEditor(page, { fixture: false });
  await importProject(page, leaveProject(), { hook: true });
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  }
  await selectTree(page, "Shared grid");
  await page.getByRole("button", { name: "Leave out cells", exact: true }).click();
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
  await openLayout(page, "Second layout");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(0);
  await openLayout(page, "Default layout");
  await selectTree(page, "Shared grid");
  await page.getByRole("button", { name: "Leave out cells", exact: true }).click();
  await selectTree(page, "Board A");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(0);
  await selectTree(page, "Shared grid");
  await page.getByRole("button", { name: "Leave out cells", exact: true }).click();
  await openPlay(page);
  await openDesign(page);
  await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(0);

  await selectTree(page, "Shared grid");
  await actions(page, "Shared grid");
  await page
    .getByRole("menuitem", { name: "Not in this layout, with 3 pieces", exact: true })
    .click();
  let exported = await exportProject(page);
  expect(exported.layouts[0]?.zones.some((zone) => zone.id === "grid")).toBe(false);
  expect(exported.layouts[0]?.zones.some((zone) => zone.id === "grid-a")).toBe(true);
  expect(exported.layouts[0]?.components.some((piece) => piece.id === "die")).toBe(false);
  expect(exported.layouts[1]?.zones.some((zone) => zone.id === "grid-b")).toBe(true);
  await expect(tree(page).getByText("In other layouts", { exact: true })).toBeVisible();
  await selectTree(page, "Shared grid");
  await expect(
    page.getByRole("button", { name: "Leave out cells", exact: true }),
  ).toBeDisabled();

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  exported = await exportProject(page);
  expect(exported.layouts[0]?.zones.find((zone) => zone.id === "grid")?.componentIds).toHaveLength(
    3,
  );
  await actions(page, "Shared grid");
  await page
    .getByRole("menuitem", { name: "Not in this layout, with 3 pieces", exact: true })
    .click();
  await actions(page, "Shared grid");
  await page.getByRole("menuitem", { name: "Bring back", exact: true }).click();
  exported = await exportProject(page);
  expect(exported.layouts[0]?.zones.find((zone) => zone.id === "grid")?.componentIds).toEqual([]);
  await actions(page, "Shared grid");
  await page.getByRole("menuitem", { name: "Not in this layout", exact: true }).click();

  await openPlay(page);
  await startDeal(page, 42);
  let summary = await sceneSummary(page);
  expect(summary.zones).not.toContain("grid");
  expect(summary.zones).toContain("grid-a");
  expect(summary.pins).toBe(0);
  expect(summary.marks).toBe(0);
  expect(summary.sheetValues.every((value) => value === null)).toBe(true);
  await openLayout(page, "Second layout");
  await startDeal(page, 42);
  summary = await sceneSummary(page);
  expect(summary.zones).toContain("grid");
  expect(summary.zones).toContain("grid-b");

  for (const width of [1440, 1024] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      await setTheme(page, scheme);
      await page
        .getByRole("radiogroup", { name: "Design or Play" })
        .getByText("Design", { exact: true })
        .click();
      await openLayout(page, "Default layout");
      await showPanels(page);
      await selectTree(page, "Shared grid");
      await page.screenshot({ path: `/tmp/leave-design-${width}-${scheme}.png`, fullPage: true });
      await openPlay(page);
      await startDeal(page, 42);
      await page.screenshot({ path: `/tmp/leave-play-${width}-${scheme}.png`, fullPage: true });
    }
  }
});
