import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import type { Point } from "@web-bg/engine";

import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import {
  canvasGeometry,
  clientPoint,
  designScene,
  designZonePoint,
  expectNoDocumentScrolling,
  loadEditor,
  openProjectMenu,
} from "./helpers.js";

async function properties(page: Page) {
  return page.getByRole("complementary", { name: "Properties" });
}

async function selectTree(page: Page, name: string, shift = false): Promise<void> {
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name, exact: true })
    .click({ modifiers: shift ? ["Shift"] : [] });
}

async function tenMillimetreGrid(page: Page): Promise<void> {
  await selectTree(page, "Project");
  await (await properties(page)).getByText("Size", { exact: true }).click();
}

async function importPolygonProject(page: Page): Promise<void> {
  const project = createDefaultProject();
  const zone = project.zoneDefinitions.find((candidate) => candidate.id === "stack");
  if (zone === undefined) throw new Error("Missing stack");
  zone.name = "Draw pile";
  zone.shape = {
    kind: "polygon",
    points: [
      { x: 320, y: 10 },
      { x: 430, y: 25 },
      { x: 390, y: 100 },
      { x: 330, y: 80 },
    ],
  };
  await openProjectMenu(page);
  await page.locator('input[accept=".json"]').setInputFiles({
    name: "polygon.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(
    page.getByRole("navigation", { name: "Design items" }).getByRole("button", {
      name: "Draw pile",
      exact: true,
    }),
  ).toBeVisible();
  await expect
    .poll(async () => {
      const scene = await designScene(page);
      return scene.items.some(
        (item) => item.kind === "label" && item.zoneId === "stack" && item.full === "Draw pile",
      );
    })
    .toBe(true);
  await page.keyboard.press("Escape");
}

async function sceneZone(page: Page, id: string) {
  const scene = await designScene(page);
  const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === id);
  if (zone?.kind !== "zone") throw new Error(`Missing zone ${id}.`);
  return { scene, zone };
}

async function dragPoint(page: Page, from: Point, delta: Point, release = true): Promise<void> {
  const geometry = await canvasGeometry(page);
  const start = clientPoint(geometry, from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + delta.x, start.y + delta.y, { steps: 8 });
  if (release) await page.mouse.up();
}

async function dragLocator(
  page: Page,
  locator: Locator,
  delta: Point,
  release = true,
): Promise<void> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("The drag handle has no bounds.");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + delta.x, box.y + box.height / 2 + delta.y, {
    steps: 8,
  });
  if (release) await page.mouse.up();
}

function expectBoxClose(
  actual: { x: number; y: number },
  expected: { x: number; y: number },
): void {
  expect(actual.x).toBeCloseTo(expected.x, 1);
  expect(actual.y).toBeCloseTo(expected.y, 1);
}

test("shows eight named handles and joins keyboard resizes into one undo step", async ({
  page,
}) => {
  await loadEditor(page);
  await tenMillimetreGrid(page);
  await selectTree(page, "stack");
  const handles = page.getByRole("button", {
    name: /^(Top-left corner|Top edge|Top-right corner|Right edge|Bottom-right corner|Bottom edge|Bottom-left corner|Left edge) of stack$/,
  });
  await expect(handles).toHaveCount(8);
  await expect(page.getByRole("button", { name: "Left edge of stack", exact: true })).toBeVisible();
  const width = (await properties(page)).getByRole("textbox", { name: "Width", exact: true });
  await expect(width).toHaveValue("100");
  const right = page.getByRole("button", { name: "Right edge of stack", exact: true });
  await right.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(width).toHaveValue("120");
  await page.keyboard.press("Control+z");
  await expect(width).toHaveValue("100");
});

test("keeps every free-shape handle accessible above point controls", async ({ page }) => {
  await loadEditor(page);
  await importPolygonProject(page);
  await selectTree(page, "Draw pile");
  const labels = [
    "Top-left corner",
    "Top edge",
    "Top-right corner",
    "Right edge",
    "Bottom-right corner",
    "Bottom edge",
    "Bottom-left corner",
    "Left edge",
  ];
  for (const label of labels) {
    const handle = page.getByRole("button", { name: `${label} of Draw pile`, exact: true });
    await handle.click();
    await expect(handle).toBeFocused();
  }
});

test("shows resize guides and a size badge only in the draft, then commits once", async ({
  page,
}) => {
  await loadEditor(page);
  await tenMillimetreGrid(page);
  await selectTree(page, "stack");
  const before = await sceneZone(page, "stack");
  const other = await sceneZone(page, "grid");
  const delta = {
    x: other.zone.box.x + other.zone.box.width - (before.zone.box.x + before.zone.box.width),
    y: 0,
  };
  const width = (await properties(page)).getByRole("textbox", { name: "Width", exact: true });
  const x = (await properties(page)).getByRole("textbox", { name: "X", exact: true });
  await dragLocator(
    page,
    page.getByRole("button", { name: "Right edge of stack", exact: true }),
    delta,
    false,
  );
  await expect(page.locator("[data-size-badge]")).toBeVisible();
  await expect(page.locator("[data-canvas-guide='vertical']")).toHaveCount(1);
  await expect(width).toHaveValue("100");
  await page.mouse.up();
  await expect(width).toHaveValue("150");
  await expect(x).toHaveValue("320");
  await page.keyboard.press("Control+z");
  await expect(width).toHaveValue("100");
});

test("Escape restores the picture and keeps the zone selected", async ({ page }) => {
  await loadEditor(page);
  await tenMillimetreGrid(page);
  await selectTree(page, "stack");
  const width = (await properties(page)).getByRole("textbox", { name: "Width", exact: true });
  await dragLocator(
    page,
    page.getByRole("button", { name: "Right edge of stack", exact: true }),
    { x: 30, y: 0 },
    false,
  );
  await expect(page.locator("[data-size-badge]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-size-badge]")).toHaveCount(0);
  await expect(width).toHaveValue("100");
  await expect(
    (await properties(page)).getByRole("textbox", { name: "Name", exact: true }),
  ).toHaveValue("stack");
  await page.mouse.up();
  await expect(width).toHaveValue("100");
});

test("drags every selected zone together and selects an unselected zone first", async ({
  page,
}) => {
  await loadEditor(page);
  await tenMillimetreGrid(page);
  await selectTree(page, "grid");
  await selectTree(page, "stack", true);
  const beforeStack = await sceneZone(page, "stack");
  const beforeGrid = await sceneZone(page, "grid");
  const point = await designZonePoint(page, "stack");
  await dragPoint(page, point, { x: 30, y: 20 }, false);
  await page.mouse.up();
  const afterStack = await sceneZone(page, "stack");
  const afterGrid = await sceneZone(page, "grid");
  expect(afterStack.zone.box.x - beforeStack.zone.box.x).toBeCloseTo(
    afterGrid.zone.box.x - beforeGrid.zone.box.x,
    1,
  );
  expect(afterStack.zone.box.y - beforeStack.zone.box.y).toBeCloseTo(
    afterGrid.zone.box.y - beforeGrid.zone.box.y,
    1,
  );

  await selectTree(page, "Project");
  const unselectedPoint = await designZonePoint(page, "stack");
  await dragPoint(page, unselectedPoint, { x: 10, y: 10 });
  await expect(
    (await properties(page)).getByRole("textbox", { name: "Name", exact: true }),
  ).toHaveValue("stack");
});

test("shows free-shape points and edits them by mouse and keyboard", async ({ page }) => {
  await loadEditor(page);
  await importPolygonProject(page);
  await tenMillimetreGrid(page);
  await selectTree(page, "Draw pile");
  const points = page.getByRole("button", { name: /^Point \d+ of Draw pile$/ });
  await expect(points).toHaveCount(4);
  await expect(
    page.getByRole("button", { name: "Add point on edge 1 of Draw pile", exact: true }),
  ).toBeVisible();
  const x = (await properties(page)).getByRole("textbox", { name: "X", exact: true });
  await dragLocator(page, page.getByRole("button", { name: "Point 1 of Draw pile", exact: true }), {
    x: -10,
    y: -10,
  });
  await expect(x).toHaveValue("310");
  await page.getByRole("button", { name: "Add point on edge 1 of Draw pile", exact: true }).click();
  await expect(points).toHaveCount(5);
  const added = page.getByRole("button", { name: "Point 2 of Draw pile", exact: true });
  await added.focus();
  await page.keyboard.press("Delete");
  await expect(points).toHaveCount(4);
});

test("Escape cancels a canvas zone drag without committing it", async ({ page }) => {
  await loadEditor(page);
  await tenMillimetreGrid(page);
  await selectTree(page, "stack");
  const before = await sceneZone(page, "stack");
  const point = await designZonePoint(page, "stack");
  await dragPoint(page, point, { x: 30, y: 20 }, false);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  const after = await sceneZone(page, "stack");
  expectBoxClose(after.zone.box, before.zone.box);
  await expect(
    (await properties(page)).getByRole("textbox", { name: "Name", exact: true }),
  ).toHaveValue("stack");
});

test("duplicate and Delete work from the canvas keyboard", async ({ page }) => {
  await loadEditor(page);
  await selectTree(page, "stack");
  await page.getByRole("img", { name: "Game table" }).focus();
  await page.keyboard.press("Control+d");
  const tree = page.getByRole("navigation", { name: "Design items" });
  const copy = tree.getByRole("button", { name: "stack copy", exact: true });
  await expect(copy).toBeVisible();
  await page.keyboard.press("Delete");
  const dialog = page.getByRole("dialog");
  if ((await dialog.count()) > 0) {
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  }
  await expect(copy).toHaveCount(0);
});

test("keeps the canvas backing store aligned after panels collapse", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await loadEditor(page);
  await page.getByRole("button", { name: "Show tree", exact: true }).click();
  await page.getByRole("button", { name: "Show inspector", exact: true }).click();
  await page.getByRole("button", { name: "Hide tree", exact: true }).click();
  await page.getByRole("button", { name: "Hide inspector", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.querySelector("canvas");
        return (
          canvas !== null &&
          canvas.width === canvas.clientWidth &&
          canvas.height === canvas.clientHeight
        );
      }),
    )
    .toBe(true);
  await expectNoDocumentScrolling(page);
});

test("canvas arrows move without scrolling and repeated keys share one undo step", async ({
  page,
}) => {
  await loadEditor(page);
  await tenMillimetreGrid(page);
  await selectTree(page, "grid");
  const before = await sceneZone(page, "grid");
  await page.getByRole("img", { name: "Game table" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  const after = await sceneZone(page, "grid");
  expect(after.zone.box.x).not.toBe(before.zone.box.x);
  expect(after.zone.box.y).not.toBe(before.zone.box.y);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press("Control+z");
  const undone = await sceneZone(page, "grid");
  expectBoxClose(undone.zone.box, before.zone.box);
});
