import type { Point } from "@web-bg/engine";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { hitTest } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import type { Box } from "../src/table/layout.js";
import {
  canvasGeometry,
  clientPoint,
  designScene,
  designZonePoint,
  exposedDesignPoint,
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
} from "./helpers.js";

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
  await expectNoDocumentScrolling(page);
});

test("B15d: persists a real Design component pointer drag", async ({ page }) => {
  await loadEditor(page);
  const scene = await designScene(page);
  const token = scene.items.find(
    (item) => item.kind === "piece" && item.piece.componentId === "token",
  );
  if (token?.kind !== "piece") throw new Error("Missing token");
  const from = exposedDesignPoint(
    scene,
    token.box,
    (item) => item?.kind === "piece" && item.piece.componentId === "token",
  );
  const to = await designZonePoint(page, "stack");
  const geometry = await canvasGeometry(page);
  const start = clientPoint(geometry, from);
  const end = clientPoint(geometry, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
  await expect(
    page.getByRole("complementary", { name: "Properties" }).getByRole("combobox", {
      name: "Zone",
      exact: true,
    }),
  ).toHaveValue("stack");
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

test("B15b: resizes a selected Design zone from its overlay handle", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "Project", exact: true }).click();
  const properties = page.getByRole("complementary", { name: "Properties" });
  await properties.getByText("Size", { exact: true }).click();
  await tree.getByRole("button", { name: "stack", exact: true }).click();
  const width = properties.getByRole("textbox", { name: "Width", exact: true });
  await expect(width).toHaveValue("100");
  const right = page.getByRole("button", { name: "Right edge of stack", exact: true });
  await right.focus();
  await page.keyboard.press("ArrowRight");
  await expect(width).toHaveValue("110");
  await expectNoDocumentScrolling(page);
});
