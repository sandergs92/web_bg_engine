import { fileURLToPath } from "node:url";
import { initializeGame } from "@web-bg/engine";
import type { GameState, Point } from "@web-bg/engine";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { commitComponentMove } from "../src/EditorWorkspace.js";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import { zonePointInHostSpace } from "../src/TableCanvas.js";
import { componentFrame, tableScale, zoneFrame } from "../src/tableGeometry.js";
import { hitTest } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import type { Box } from "../src/table/layout.js";
import { resizeZoneShape, snapSizeForZone, zoneResizeHandle } from "../src/zoneGeometry.js";
import {
  canvasGeometry,
  center,
  clickCanvasPoint,
  clientPoint,
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
} from "./helpers.js";
import type { CanvasGeometry } from "./helpers.js";

const designScreenshot = fileURLToPath(new URL("../screenshots/design-edit.png", import.meta.url));
const playScreenshot = fileURLToPath(new URL("../screenshots/play-move.png", import.meta.url));
const designDragScreenshot = fileURLToPath(
  new URL("../screenshots/design-drag.png", import.meta.url),
);
const designResizeScreenshot = fileURLToPath(
  new URL("../screenshots/design-resize.png", import.meta.url),
);

async function playScene(page: Page): Promise<Scene> {
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    return getScene();
  });
}

function exposedPoint(scene: Scene, box: Box, matches: (item: SceneItem | null) => boolean): Point {
  for (const x of [0.5, 0.2, 0.8, 0.1, 0.9]) {
    for (const y of [0.5, 0.2, 0.8, 0.1, 0.9]) {
      const point = { x: box.x + box.width * x, y: box.y + box.height * y };
      if (matches(hitTest(scene, point))) return point;
    }
  }
  throw new Error("No exposed table point was found.");
}

async function clickPlayPoint(page: Page, point: Point): Promise<void> {
  const canvas = page.getByRole("img", { name: "Game table" });
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("The game table has no bounds.");
  await page.mouse.click(bounds.x + point.x, bounds.y + point.y);
}

async function clickPlayPiece(page: Page, componentId: string): Promise<void> {
  const scene = await playScene(page);
  const piece = scene.items.find(
    (item) => item.kind === "piece" && item.piece.componentId === componentId,
  );
  if (piece?.kind !== "piece") throw new Error(`Missing piece ${componentId}.`);
  await clickPlayPoint(
    page,
    exposedPoint(
      scene,
      piece.box,
      (item) => item?.kind === "piece" && item.piece.componentId === componentId,
    ),
  );
}

async function clickPlayZone(page: Page, zoneId: string): Promise<void> {
  const scene = await playScene(page);
  const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === zoneId);
  if (zone?.kind !== "zone") throw new Error(`Missing zone ${zoneId}.`);
  await clickPlayPoint(
    page,
    exposedPoint(scene, zone.box, (item) => item?.kind === "zone" && item.zoneId === zoneId),
  );
}

function requireZone(state: GameState, definitionId: string) {
  const zone = state.zones.find((candidate) => candidate.definitionId === definitionId);
  if (zone === undefined) throw new Error(`Default ${definitionId} zone is missing.`);
  return zone;
}

async function dragCanvasPoints(
  page: Page,
  geometry: CanvasGeometry,
  from: Point,
  to: Point,
): Promise<void> {
  const start = clientPoint(geometry, from);
  const end = clientPoint(geometry, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
}

test("edits the project and moves a token by clicking the canvas", async ({ page }) => {
  await loadEditor(page);
  const topBar = page.getByRole("banner", { name: "Editor top bar" });
  await expect(page.getByRole("navigation", { name: "Design items" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Design canvas" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Properties" })).toBeVisible();

  await page.getByRole("button", { name: "Project", exact: true }).click();
  const projectName = "Browser Café 東京";
  await page.locator("#project-name").fill(projectName);
  await expect(
    topBar.getByRole("button", { name: `Project: ${projectName}`, exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: designScreenshot, fullPage: true });

  await openPlay(page);
  await clickPlayPiece(page, "token");
  await clickPlayZone(page, "stack");
  const movedScene = await playScene(page);
  expect(
    movedScene.items.some(
      (item) =>
        item.kind === "piece" &&
        item.piece.componentId === "token" &&
        item.piece.zoneId === "stack",
    ),
  ).toBe(true);
  await page.screenshot({ path: playScreenshot, fullPage: true });
  await expectNoDocumentScrolling(page);
});

test("persists a real Design component pointer drag", async ({ page }) => {
  await loadEditor(page);
  const design = await canvasGeometry(page);
  const project = createDefaultProject();
  const seats = createDefaultSeats();
  const state = initializeGame(project, project.layouts[0]!.id, seats, 42).state;
  const stack = requireZone(state, "stack");
  expect(stack.componentIds).toHaveLength(0);
  const tokenFrame = componentFrame(state, "token", design.viewport);
  const stackFrame = zoneFrame(state, stack.id, design.viewport);

  await dragCanvasPoints(page, design, center(tokenFrame), center(stackFrame));
  await page.screenshot({ path: designDragScreenshot, fullPage: true });

  const movedProject = commitComponentMove(
    project,
    project.layouts[0]!.id,
    "token",
    "stack",
    seats,
  );
  const movedState = initializeGame(movedProject, project.layouts[0]!.id, seats, 42).state;
  expect(movedState.components.find((component) => component.id === "token")?.zoneId).toBe(
    stack.id,
  );
  await openPlay(page);
  await clickPlayPiece(page, "token");
  await clickPlayZone(page, "hand::s1");
  const playSceneAfterMove = await playScene(page);
  expect(
    playSceneAfterMove.items.some(
      (item) =>
        item.kind === "piece" &&
        item.piece.componentId === "token" &&
        item.piece.zoneId === "hand::s1",
    ),
  ).toBe(true);
  await expectNoDocumentScrolling(page);
});

test("resizes a selected Design zone with the canvas pointer handle", async ({ page }) => {
  await loadEditor(page);
  const design = await canvasGeometry(page);
  const project = createDefaultProject();
  const state = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(), 42).state;
  const grid = requireZone(state, "grid");
  const gridFrame = zoneFrame(state, grid.id, design.viewport);
  await clickCanvasPoint(page, design, center(gridFrame));

  const properties = page.getByRole("complementary", { name: "Properties" });
  await expect(properties).toBeVisible();
  await expect(page.locator("#zone-selector")).toHaveValue("grid");
  await expect(page.locator("#zone-shape-width")).toHaveValue("150");
  await expect(page.locator("#zone-shape-height")).toHaveValue("150");

  const selectedDesign = await canvasGeometry(page);
  const scale = tableScale(state, selectedDesign.viewport);
  const handle = zoneResizeHandle(state, grid.id, selectedDesign.viewport);
  const from = center(handle);
  const delta = 20 * scale;
  const to = { x: from.x + delta, y: from.y + delta };
  const definition = state.project.zoneDefinitions.find(
    (candidate) => candidate.id === grid.definitionId,
  );
  if (definition === undefined) throw new Error("Default grid definition is missing.");
  const expectedShape = resizeZoneShape(
    definition.shape,
    zonePointInHostSpace(state, grid.id, selectedDesign.viewport, to),
    snapSizeForZone(state, grid.id),
  );
  if (expectedShape.kind !== "rectangle") throw new Error("Default grid must remain a rectangle.");

  await dragCanvasPoints(page, selectedDesign, from, to);

  await expect(page.locator("#zone-shape-width")).toHaveValue(String(expectedShape.width));
  await expect(page.locator("#zone-shape-height")).toHaveValue(String(expectedShape.height));
  await expect(page.locator(".canvas-error")).toHaveCount(0);
  await page.screenshot({ path: designResizeScreenshot, fullPage: true });
  await expectNoDocumentScrolling(page);
});
