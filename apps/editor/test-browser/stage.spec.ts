import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Box } from "../src/table/layout.js";
import type { Scene, SceneItem } from "../src/table/scene.js";

async function openStage(page: Page): Promise<void> {
  await page.goto("http://127.0.0.1:4173/dev/stage.html");
  await expect(page.locator('[data-stage="regicide"]')).toBeVisible();
  await expect(page.locator('[data-stage="tic-tac-toe"]')).toBeVisible();
}

async function currentScene(page: Page): Promise<Scene> {
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The development scene is unavailable.");
    return getScene();
  });
}

async function drawnScene(page: Page): Promise<Scene> {
  return page.evaluate(() => {
    const getScene = window.__tableDrawnScene;
    if (getScene === undefined) throw new Error("The drawn scene is unavailable.");
    return getScene();
  });
}

function center(box: Box): { x: number; y: number } {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function clientPoint(
  page: Page,
  canvas: ReturnType<Page["locator"]>,
  box: Box,
): Promise<{ x: number; y: number }> {
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("The stage canvas has no bounds.");
  const point = center(box);
  return { x: bounds.x + point.x, y: bounds.y + point.y };
}

function piece(scene: Scene, id: string): Extract<SceneItem, { kind: "piece" }> {
  const item = scene.items.find(
    (candidate) => candidate.kind === "piece" && candidate.piece.componentId === id,
  );
  if (item?.kind !== "piece") throw new Error(`Missing visible piece ${id}.`);
  return item;
}

function zone(scene: Scene, id: string): Extract<SceneItem, { kind: "zone" }> {
  const item = scene.items.find(
    (candidate) => candidate.kind === "zone" && candidate.zoneId === id,
  );
  if (item?.kind !== "zone") throw new Error(`Missing zone ${id}.`);
  return item;
}

test.beforeEach(async ({ page }) => openStage(page));

test("hover shows a full card name without exposing hidden card names", async ({ page }) => {
  const stage = page.locator('[data-stage="regicide"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const scene = await currentScene(page);
  const point = await clientPoint(page, canvas, piece(scene, "hearts-7").box);
  await page.mouse.move(point.x, point.y);
  await expect(stage.getByRole("tooltip")).toContainText("7 of Hearts");
  const html = await page.content();
  expect(html).not.toContain("King of Spades");
  expect(html).not.toContain("clubs-king");
});

test("clicking a cell plays a tic-tac-toe move", async ({ page }) => {
  const stage = page.locator('[data-stage="tic-tac-toe"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const scene = await currentScene(page);
  const cell = scene.items.find(
    (item) => item.kind === "cell" && item.cell.row === 0 && item.cell.column === 0,
  );
  if (cell?.kind !== "cell") throw new Error("Missing the first board cell.");
  const point = await clientPoint(page, canvas, cell.box);
  await page.mouse.click(point.x, point.y);
  await expect(stage).toContainText("Waiting for Player 2.");
});

test("clicking a draggable hand card plays its move", async ({ page }) => {
  const stage = page.locator('[data-stage="regicide"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const scene = await currentScene(page);
  const point = await clientPoint(page, canvas, piece(scene, "hearts-7").box);
  await page.mouse.click(point.x, point.y);
  await expect(stage).toContainText("Discard a card.");
});

test("a tic-tac-toe move can be played-cards with only the keyboard", async ({ page }) => {
  const stage = page.locator('[data-stage="tic-tac-toe"]');
  const first = stage.getByRole("button", { name: "Row 1, column 1", exact: true });
  const second = stage.getByRole("button", { name: "Row 1, column 2", exact: true });
  await first.focus();
  await page.keyboard.press("ArrowRight");
  await expect(second).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(stage).toContainText("Waiting for Player 2.");
  const scene = await currentScene(page);
  const placed = scene.items.find(
    (item) => item.kind === "piece" && item.piece.cell?.row === 0 && item.piece.cell.column === 1,
  );
  expect(placed).toBeDefined();
});

test("dragging to a legal target plays the move", async ({ page }) => {
  const stage = page.locator('[data-stage="regicide"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const scene = await currentScene(page);
  const from = await clientPoint(page, canvas, piece(scene, "hearts-7").box);
  const to = await clientPoint(page, canvas, zone(scene, "attack").box);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await expect(stage).toContainText("Discard a card.");
  const next = await currentScene(page);
  expect(piece(next, "hearts-7").piece.zoneId).not.toBe("hand::s1");
});

test("dragging elsewhere returns the piece to its zone", async ({ page }) => {
  const stage = page.locator('[data-stage="regicide"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const scene = await currentScene(page);
  const from = await clientPoint(page, canvas, piece(scene, "hearts-7").box);
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("The stage canvas has no bounds.");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 4, bounds.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect(stage).toContainText("Choose a piece or an action.");
  const next = await currentScene(page);
  expect(piece(next, "hearts-7").piece.zoneId).toBe("hand::s1");
});

test("wheel and the zoom controls change and reset the camera", async ({ page }) => {
  const stage = page.locator('[data-stage="tic-tac-toe"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("The stage canvas has no bounds.");
  const initial = await currentScene(page);
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -200);
  await expect
    .poll(async () => (await currentScene(page)).camera.scale)
    .toBeGreaterThan(initial.camera.scale);
  await stage.getByRole("button", { name: "Fit", exact: true }).click();
  await expect.poll(async () => (await currentScene(page)).camera.scale).toBe(initial.fit.scale);
  await stage.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect
    .poll(async () => (await currentScene(page)).camera.scale)
    .toBeGreaterThan(initial.fit.scale);
  await stage.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect.poll(async () => (await currentScene(page)).camera.scale).toBe(initial.fit.scale);
  await expect(stage.getByRole("button", { name: "100%", exact: true })).toBeVisible();
});

test("a moving piece reaches its final place", async ({ page }) => {
  const stage = page.locator('[data-stage="regicide"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const initial = await currentScene(page);
  const from = await clientPoint(page, canvas, piece(initial, "hearts-7").box);
  await page.mouse.click(from.x, from.y);
  const final = piece(await currentScene(page), "hearts-7");
  expect(final.piece.zoneId).not.toBe("hand::s1");
  await expect
    .poll(async () => {
      const drawn = piece(await drawnScene(page), "hearts-7");
      return (
        Math.abs(drawn.box.x - final.box.x) < 0.5 &&
        Math.abs(drawn.box.y - final.box.y) < 0.5 &&
        Math.abs(drawn.box.width - final.box.width) < 0.5
      );
    })
    .toBe(true);
});

test("a second click during movement still works", async ({ page }) => {
  const stage = page.locator('[data-stage="regicide"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const initial = await currentScene(page);
  const firstPoint = await clientPoint(page, canvas, piece(initial, "hearts-7").box);
  await page.mouse.click(firstPoint.x, firstPoint.y);
  await expect
    .poll(async () => piece(await currentScene(page), "hearts-7").piece.zoneId)
    .toBe("played-cards");
  const current = await currentScene(page);
  const during = piece(await drawnScene(page), "hearts-7");
  expect(during.box).not.toEqual(piece(current, "hearts-7").box);
  const secondPoint = await clientPoint(page, canvas, piece(current, "clubs-7").box);
  await page.mouse.click(secondPoint.x, secondPoint.y);
  await expect
    .poll(async () => piece(await currentScene(page), "clubs-7").piece.zoneId)
    .toBe("discard-pile");
});

test("a selected piece can be placed on a shared cell by keyboard", async ({ page }) => {
  const stage = page.locator('[data-stage="resolve"]');
  const card = stage.getByRole("button", { name: "Pick up Card", exact: true });
  const die = stage.getByRole("button", { name: "Pick up Die", exact: true });
  await expect(card).toBeVisible();
  await expect(die).toBeVisible();
  await die.focus();
  await page.keyboard.press("Enter");
  const place = stage.getByRole("button", {
    name: "Place Die on Grid, row 1, column 1",
    exact: true,
  });
  await expect(place).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(place).toBeFocused();
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => {
      const scene = await currentScene(page);
      const placed = piece(scene, "die");
      return (
        placed.piece.zoneId === "grid" &&
        placed.piece.cell?.row === 0 &&
        placed.piece.cell.column === 0
      );
    })
    .toBe(true);
});

test("the zoom percentage is fully visible in a real screenshot", async ({ page }) => {
  const stage = page.locator('[data-stage="tic-tac-toe"]');
  const percentage = stage.getByRole("button", { name: "100%", exact: true });
  await expect(percentage).toBeVisible();
  const dimensions = await percentage.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
    textWidth: (() => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().width;
    })(),
    buttonWidth: element.getBoundingClientRect().width,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  expect(dimensions.textWidth).toBeLessThanOrEqual(dimensions.buttonWidth);
  await stage.screenshot({ path: "/tmp/stage-zoom.png" });
});

test("redaction changes replace the published scenes without the old viewer", async ({ page }) => {
  const stage = page.locator('[data-stage="regicide"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const initial = await currentScene(page);
  const from = await clientPoint(page, canvas, piece(initial, "hearts-7").box);
  await page.mouse.click(from.x, from.y);
  await expect
    .poll(async () => piece(await currentScene(page), "hearts-7").piece.zoneId)
    .toBe("played-cards");
  const during = piece(await drawnScene(page), "hearts-7");
  expect(during.box).not.toEqual(piece(await currentScene(page), "hearts-7").box);
  const toggle = stage.locator('[data-view-toggle="regicide"]');
  await toggle.click();
  const full = await page.evaluate(() => ({
    final: window.__tableScene?.(),
    drawn: window.__tableDrawnScene?.(),
  }));
  expect(JSON.stringify(full)).toContain("hearts-2");
  if (full.final === undefined || full.drawn === undefined) {
    throw new Error("Missing published full-view scenes");
  }
  expect(piece(full.drawn, "hearts-7").box).toEqual(piece(full.final, "hearts-7").box);
  await toggle.click();
  const redacted = await page.evaluate(() => ({
    final: window.__tableScene?.(),
    drawn: window.__tableDrawnScene?.(),
  }));
  expect(JSON.stringify(redacted)).not.toContain("hearts-2");
  if (redacted.final === undefined || redacted.drawn === undefined) {
    throw new Error("Missing published redacted scenes");
  }
  expect(piece(redacted.drawn, "hearts-7").box).toEqual(piece(redacted.final, "hearts-7").box);
  await stage.getByRole("button", { name: "Player 2", exact: true }).click();
  const otherSeat = await page.evaluate(() => ({
    final: window.__tableScene?.(),
    drawn: window.__tableDrawnScene?.(),
  }));
  expect(JSON.stringify(otherSeat)).not.toContain("clubs-7");
});

test("reduced motion puts a clicked piece directly in place", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openStage(page);
  const stage = page.locator('[data-stage="regicide"]');
  const canvas = stage.locator("canvas").first();
  await canvas.focus();
  const initial = await currentScene(page);
  const from = await clientPoint(page, canvas, piece(initial, "hearts-7").box);
  await page.mouse.click(from.x, from.y);
  await page.waitForTimeout(50);
  const final = piece(await currentScene(page), "hearts-7");
  const drawn = piece(await drawnScene(page), "hearts-7");
  expect(drawn.box).toEqual(final.box);
});
