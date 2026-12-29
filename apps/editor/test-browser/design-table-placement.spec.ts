import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Point, Project } from "@web-bg/engine";

import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import { placeOnTable } from "../src/design/edits/table.js";
import {
  canvasGeometry,
  clickDesignPiece,
  clientPoint,
  designScene,
  designZonePoint,
  exposedDesignPoint,
  loadEditor,
  openProjectMenu,
} from "./helpers.js";

async function importProject(page: Page, project: Project): Promise<void> {
  await openProjectMenu(page);
  await page.locator('input[accept=".json"]').setInputFiles({
    name: "placement.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await page.keyboard.press("Escape");
}

function emptyProject(): Project {
  const project = createDefaultProject();
  project.zoneDefinitions = [];
  project.layouts = project.layouts.map((layout) => ({ ...layout, zones: [], components: [] }));
  return project;
}

async function getProperties(page: Page) {
  return page.getByRole("complementary", { name: "Properties" });
}

async function piecePoint(page: Page, componentId: string): Promise<Point> {
  const scene = await designScene(page);
  const item = scene.items.find(
    (candidate) => candidate.kind === "piece" && candidate.piece.componentId === componentId,
  );
  if (item?.kind !== "piece") throw new Error(`Missing piece ${componentId}.`);
  return exposedDesignPoint(
    scene,
    item.box,
    (candidate) => candidate?.kind === "piece" && candidate.piece.componentId === componentId,
  );
}

async function cellPoint(page: Page, zoneId: string, row: number, column: number): Promise<Point> {
  const scene = await designScene(page);
  const item = scene.items.find(
    (candidate) =>
      candidate.kind === "cell" &&
      candidate.zoneId === zoneId &&
      candidate.cell.row === row &&
      candidate.cell.column === column,
  );
  if (item?.kind !== "cell") throw new Error(`Missing cell ${zoneId} ${row}/${column}.`);
  return { x: item.box.x + item.box.width / 2, y: item.box.y + item.box.height / 2 };
}

async function sceneZone(page: Page, zoneId: string) {
  const scene = await designScene(page);
  const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === zoneId);
  if (zone?.kind !== "zone") throw new Error(`Missing zone ${zoneId}.`);
  return { scene, zone };
}

async function drag(
  page: Page,
  from: Point,
  to: Point,
  release = true,
  alt = false,
): Promise<void> {
  const geometry = await canvasGeometry(page);
  const start = clientPoint(geometry, from);
  const end = clientPoint(geometry, to);
  if (alt) await page.keyboard.down("Alt");
  try {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 8 });
    if (release) await page.mouse.up();
  } finally {
    if (alt) await page.keyboard.up("Alt");
  }
}

test("moves a placed piece to the cell under the pointer and lights the target", async ({
  page,
}) => {
  await loadEditor(page);
  const project = createDefaultProject();
  const grid = project.zoneDefinitions.find((zone) => zone.id === "grid");
  if (grid === undefined) throw new Error("Missing grid");
  grid.grid = { rows: 2, columns: 2 };
  await importProject(page, project);
  await clickDesignPiece(page, "die");
  const initialProperties = await getProperties(page);
  await expect(initialProperties.getByRole("textbox", { name: "Row", exact: true })).toHaveValue("1");
  await expect(initialProperties.getByRole("textbox", { name: "Column", exact: true })).toHaveValue("1");
  const from = await piecePoint(page, "die");
  const to = await cellPoint(page, "grid", 1, 1);
  await drag(page, from, to, false);
  const canvas = page.getByRole("img", { name: "Game table" });
  await expect(canvas).toHaveAttribute("data-piece-drag", "true");
  await expect(canvas).toHaveAttribute("data-drop-target", "true");
  await expect(canvas).toHaveAttribute("data-drop-target-count", "1");
  await page.mouse.up();
  const properties = await getProperties(page);
  await expect(properties.getByRole("combobox", { name: "Zone", exact: true })).toHaveValue("grid");
  await expect(properties.getByRole("textbox", { name: "Row", exact: true })).toHaveValue("2");
  await expect(properties.getByRole("textbox", { name: "Column", exact: true })).toHaveValue("2");
});

test("drops a tree piece and ignores a drop outside every zone", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  const target = await designZonePoint(page, "stack");
  await tree
    .getByRole("button", { name: "Token", exact: true })
    .dragTo(page.getByRole("img", { name: "Game table" }), { targetPosition: target });
  await expect(
    (await getProperties(page)).getByRole("combobox", { name: "Zone", exact: true }),
  ).toHaveValue("stack");
  const from = await piecePoint(page, "token");
  const outside = { x: 2, y: 2 };
  await drag(page, from, outside);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(
    (await getProperties(page)).getByRole("combobox", { name: "Zone", exact: true }),
  ).toHaveValue("board-pool");
});

test("creates a fitting row on an empty table and undoes it in one step", async ({ page }) => {
  await loadEditor(page);
  await importProject(page, emptyProject());
  const tree = page.getByRole("navigation", { name: "Design items" });
  const target = { x: 300, y: 200 };
  await tree
    .getByRole("button", { name: "Token", exact: true })
    .dragTo(page.getByRole("img", { name: "Game table" }), { targetPosition: target });
  await expect(tree.getByRole("button", { name: "Zone 1", exact: true })).toBeVisible();
  await expect(
    (await getProperties(page)).getByRole("button", { name: "Token", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(tree.getByRole("button", { name: "Zone 1", exact: true })).toHaveCount(0);
});

test("uses the shown player for a per-player destination", async ({ page }) => {
  await loadEditor(page);
  await page.getByRole("combobox", { name: "Zones shown", exact: true }).click();
  await page.getByRole("option", { name: "Player 2's zones", exact: true }).click();
  const from = await piecePoint(page, "token");
  const to = await designZonePoint(page, "hand::s2");
  await drag(page, from, to);
  const properties = await getProperties(page);
  await expect(properties.getByRole("combobox", { name: "Zone", exact: true })).toHaveValue("hand");
  await expect(properties.getByRole("combobox", { name: "Player", exact: true })).toHaveValue("Player 2");
});

test("drags only the top piece of a pile", async ({ page }) => {
  await loadEditor(page);
  let project = createDefaultProject();
  const layoutId = project.layouts[0]!.id;
  project = placeOnTable(project, layoutId, "card", { zoneId: "stack" });
  project = placeOnTable(project, layoutId, "card", { zoneId: "stack" });
  await importProject(page, project);
  const topId = project.layouts[0]!.components.filter((piece) => piece.zoneId === "stack").at(
    -1,
  )!.id;
  const from = await piecePoint(page, topId);
  const to = await designZonePoint(page, "grid");
  await drag(page, from, to);
  const scene = await designScene(page);
  expect(
    scene.items.some(
      (item) =>
        item.kind === "piece" && item.piece.componentId === topId && item.piece.zoneId === "grid",
    ),
  ).toBe(true);
  expect(
    scene.items.some(
      (item) =>
        item.kind === "piece" && item.piece.componentId !== topId && item.piece.zoneId === "stack",
    ),
  ).toBe(true);
});

test("Alt drags a full-size board's zone instead of the board piece", async ({ page }) => {
  await loadEditor(page);
  const before = await sceneZone(page, "pool");
  const from = await piecePoint(page, "board");
  const to = await designZonePoint(page, "stack");
  await drag(page, from, to, true, true);
  const after = await sceneZone(page, "pool");
  expect(after.zone.box.x).not.toBe(before.zone.box.x);
  const scene = await designScene(page);
  expect(
    scene.items.some(
      (item) =>
        item.kind === "piece" && item.piece.componentId === "board" && item.piece.zoneId === "pool",
    ),
  ).toBe(true);
});

test("a selected full-size zone drags without Alt", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "pool", exact: true }).click();
  const before = await sceneZone(page, "pool");
  const from = await piecePoint(page, "board");
  const to = await designZonePoint(page, "stack");
  await drag(page, from, to);
  const after = await sceneZone(page, "pool");
  expect(after.zone.box.x).not.toBe(before.zone.box.x);
  const scene = await designScene(page);
  expect(
    scene.items.some(
      (item) => item.kind === "piece" && item.piece.componentId === "board" && item.piece.zoneId === "pool",
    ),
  ).toBe(true);
});

test("Tab moves to the next zone and otherwise leaves for the inspector", async ({ page }) => {
  await loadEditor(page);
  await clickDesignPiece(page, "die");
  await page.keyboard.press("Tab");
  await expect(
    (await getProperties(page)).getByRole("combobox", { name: "Zone", exact: true }),
  ).toHaveValue("board-pool");
  for (let count = 0; count < 12; count += 1) {
    await page.keyboard.press("Tab");
    const inInspector = await page.evaluate(
      () => document.activeElement?.closest('[aria-label="Properties"]') !== null,
    );
    if (inInspector) break;
  }
  expect(
    await page.evaluate(
      () => document.activeElement?.closest('[aria-label="Properties"]') !== null,
    ),
  ).toBe(true);
});

test("a selected zone does not steal a small piece drag", async ({ page }) => {
  await loadEditor(page);
  let project = createDefaultProject();
  const layoutId = project.layouts[0]!.id;
  project = placeOnTable(project, layoutId, "token", { zoneId: "pool" });
  await importProject(page, project);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "pool", exact: true }).click();
  const before = await sceneZone(page, "pool");
  const from = await piecePoint(page, "token-copy");
  const to = await designZonePoint(page, "grid");
  await drag(page, from, to);
  const after = await sceneZone(page, "pool");
  expect(after.zone.box.x).toBe(before.zone.box.x);
  const scene = await designScene(page);
  expect(
    scene.items.some(
      (item) => item.kind === "piece" && item.piece.componentId === "token-copy" && item.piece.zoneId === "grid",
    ),
  ).toBe(true);
});

test("changing tools cancels placed and zone drags", async ({ page }) => {
  await loadEditor(page);
  const from = await piecePoint(page, "token");
  const to = await designZonePoint(page, "grid");
  await drag(page, from, to, false);
  await page.keyboard.press("r");
  await expect(page.getByRole("img", { name: "Game table" })).not.toHaveAttribute("data-piece-drag", "true");
  await page.mouse.up();
  const scene = await designScene(page);
  expect(scene.items.some((item) => item.kind === "piece" && item.piece.componentId === "token" && item.piece.zoneId === "board-pool")).toBe(true);

  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "stack", exact: true }).click();
  const before = await sceneZone(page, "stack");
  const zoneFrom = await designZonePoint(page, "stack");
  await drag(page, zoneFrom, to, false);
  await page.keyboard.press("p");
  await page.mouse.up();
  const after = await sceneZone(page, "stack");
  expect(after.zone.box.x).toBe(before.zone.box.x);
});

test("arrow keys pan when nothing is selected", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "Project", exact: true }).click();
  const before = (await designScene(page)).camera;
  await page.getByRole("img", { name: "Game table" }).focus();
  await page.keyboard.press("ArrowRight");
  const after = (await designScene(page)).camera;
  expect(after.x).not.toBe(before.x);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("converts zone shapes and edits free-shape points by keyboard", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "stack", exact: true }).click();
  const properties = await getProperties(page);
  await properties.getByText("Free shape", { exact: true }).click();
  let scene = await designScene(page);
  let zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === "stack");
  expect(zone?.kind).toBe("zone");
  await expect(properties.getByRole("radio", { name: "Free shape", exact: true })).toBeChecked();
  const point = page.getByRole("button", { name: "Point 2 of stack", exact: true });
  await point.focus();
  const before = (await getProperties(page)).getByRole("textbox", { name: "Width", exact: true });
  const oldWidth = await before.inputValue();
  await page.keyboard.press("ArrowRight");
  await expect(before).not.toHaveValue(oldWidth);
  await page.keyboard.press("Delete");
  scene = await designScene(page);
  zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === "stack");
  expect(zone?.kind === "zone" && zone.polygon.length).toBe(3);
  await properties.getByText("Rectangle", { exact: true }).click();
  scene = await designScene(page);
  zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === "stack");
  await expect(properties.getByRole("radio", { name: "Rectangle", exact: true })).toBeChecked();
  await tree.getByRole("button", { name: "grid", exact: true }).click();
  await expect(page.getByRole("radiogroup", { name: "Shape", exact: true })).toHaveCount(0);
});

test("adds free-shape points with Enter alone", async ({ page }) => {
  await loadEditor(page);
  await importProject(page, emptyProject());
  await page.getByRole("img", { name: "Game table" }).focus();
  await page.keyboard.press("p");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  const tree = page.getByRole("navigation", { name: "Design items" });
  await expect(tree.getByRole("button", { name: "Zone 1", exact: true })).toBeVisible();
  const scene = await designScene(page);
  const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === "zone-1");
  expect(zone?.kind === "zone" && zone.polygon.length).toBe(3);
});

test("releases the drawing camera lock after creating a zone", async ({ page }) => {
  await loadEditor(page);
  await importProject(page, emptyProject());
  const geometry = await canvasGeometry(page);
  const from = clientPoint(geometry, { x: 180, y: 140 });
  const to = clientPoint(geometry, { x: 330, y: 250 });
  await page.getByRole("button", { name: "Draw a zone (R)", exact: true }).click();
  await drag(page, from, to);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await expect(tree.getByRole("button", { name: "Zone 1", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const zoomed = (await designScene(page)).camera;
  await page.keyboard.press("r");
  await page.keyboard.press("Escape");
  expect((await designScene(page)).camera).toEqual(zoomed);
});

test("Delete detaches a hosted zone before removing its host", async ({ page }) => {
  await loadEditor(page);
  await clickDesignPiece(page, "board");
  await page.keyboard.press("Delete");
  const scene = await designScene(page);
  expect(scene.items.some((item) => item.kind === "piece" && item.piece.componentId === "board")).toBe(false);
  expect(scene.items.some((item) => item.kind === "zone" && item.zoneId === "board-pool")).toBe(true);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "board-pool", exact: true }).click();
  await expect((await getProperties(page)).getByRole("combobox", { name: "Sits on", exact: true })).toHaveValue("The table");
});

test("Delete removes a placed piece without an error", async ({ page }) => {
  await loadEditor(page);
  await clickDesignPiece(page, "token");
  await page.keyboard.press("Delete");
  const scene = await designScene(page);
  expect(
    scene.items.some((item) => item.kind === "piece" && item.piece.componentId === "token"),
  ).toBe(false);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
});
