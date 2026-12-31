import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import type { Point } from "@web-bg/engine";
import { createPilesProject } from "../test/fixtures/otherPlacesProject.js";
import {
  canvasGeometry,
  clientPoint,
  designScene,
  designZonePoint,
  expectNoDocumentScrolling,
  loadEditor,
} from "./helpers.js";
import {
  exportProject,
  expectNoForbiddenPanels,
  properties,
  setTheme,
  tree,
} from "./design-acceptance-helpers.js";

test.setTimeout(300_000);

async function dismissNewProject(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "New project" });
  if ((await dialog.count()) === 0) return;
  await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  await expect(dialog).toHaveCount(0);
}

async function loadT3b(page: Page): Promise<void> {
  page.setDefaultTimeout(15000);
  await loadEditor(page, { fixture: false });
  const project = createPilesProject(3);
  const wheat = project.componentDefinitions.find((definition) => definition.id === "wheat");
  const layout = project.cardLayouts?.[0];
  if (wheat?.appearance?.kind === "card" && layout !== undefined) {
    wheat.appearance.front.layoutId = "wheat-rules";
    project.cardLayouts?.push({
      ...structuredClone(layout),
      id: "wheat-rules",
      name: "Wheat rules",
    });
  }
  await page.waitForFunction(() => typeof window.__openTestProject === "function");
  await page.evaluate(async (next) => {
    await window.__openTestProject!(next);
  }, project);
  const discard = page.getByRole("dialog", { name: "Discard your changes?" });
  if (await discard.isVisible()) {
    await discard.getByRole("button", { name: "Discard and open", exact: true }).click();
  }
  await expect(
    page.getByRole("button", { name: "Project: Piles fixture", exact: true }),
  ).toBeVisible();
  await dismissNewProject(page);
  await expectNoForbiddenPanels(page);
}

async function selectTree(page: Page, name: string): Promise<void> {
  await tree(page).getByRole("button", { name, exact: true }).click();
}

async function dragPoint(page: Page, from: Point, delta: Point, release = true): Promise<void> {
  const geometry = await canvasGeometry(page);
  const start = clientPoint(geometry, from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + delta.x, start.y + delta.y, { steps: 8 });
  if (release) await page.mouse.up();
}

async function dragLocator(page: Page, locator: Locator, delta: Point): Promise<void> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("Missing drag handle");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + delta.x, box.y + box.height / 2 + delta.y, {
    steps: 8,
  });
  await page.mouse.up();
}

test("edits ghosts, piles, looks and clause text with undo and plain errors", async ({ page }) => {
  await loadT3b(page);
  await selectTree(page, "Town");
  const initial = await designScene(page);
  const firstGhost = initial.items.find(
    (item) => item.kind === "zone" && item.zoneId === "town::s2",
  );
  const secondGhost = initial.items.find(
    (item) => item.kind === "zone" && item.zoneId === "town::s3",
  );
  if (firstGhost?.kind !== "zone" || secondGhost?.kind !== "zone") {
    throw new Error("Missing Design ghosts");
  }
  expect(firstGhost.ghost?.index).toBe(0);
  expect(secondGhost.ghost?.index).toBe(1);
  expect(initial.items.some((item) => item.kind === "label" && item.full === "Next player")).toBe(
    true,
  );
  expect(
    initial.items.some((item) => item.kind === "label" && item.full === "Player after that"),
  ).toBe(true);

  const firstPoint = await designZonePoint(page, "town::s2");
  await dragPoint(page, firstPoint, { x: 15, y: 10 }, false);
  const during = await designScene(page);
  const duringGhost = during.items.find(
    (item) => item.kind === "zone" && item.zoneId === "town::s2",
  );
  if (duringGhost?.kind !== "zone") throw new Error("Missing live ghost");
  expect(duringGhost.box.x).not.toBe(firstGhost.box.x);
  await page.mouse.up();
  const moved = await designScene(page);
  const movedGhost = moved.items.find((item) => item.kind === "zone" && item.zoneId === "town::s2");
  if (movedGhost?.kind !== "zone") throw new Error("Missing moved ghost");
  expect(movedGhost.box.x).not.toBe(firstGhost.box.x);

  await dragLocator(
    page,
    page.getByRole("button", { name: "Right edge of Player after that", exact: true }),
    { x: 20, y: 0 },
  );
  const resized = await designScene(page);
  const resizedGhost = resized.items.find(
    (item) => item.kind === "zone" && item.zoneId === "town::s3",
  );
  if (resizedGhost?.kind !== "zone") throw new Error("Missing resized ghost");
  expect(resizedGhost.box.width).not.toBe(secondGhost.box.width);

  const pileSwitch = properties(page).getByRole("switch", {
    name: "Equal pieces on one pile",
    exact: true,
  });
  await expect(pileSwitch).toBeChecked();
  await pileSwitch.click();
  await expect(pileSwitch).not.toBeChecked();
  await page.keyboard.press("Control+z");
  await expect(pileSwitch).toBeChecked();

  await page.getByRole("button", { name: "Expand Standard card, 8 cards", exact: true }).click();
  await selectTree(page, "Ranch");
  await properties(page).getByRole("button", { name: "Faded", exact: true }).first().click();
  await selectTree(page, "Bakery");
  await properties(page).getByRole("button", { name: "Turned", exact: true }).nth(1).click();

  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await selectTree(page, "Wheat rules");
  await properties(page).getByRole("button", { name: "Text", exact: true }).first().click();
  const text = properties(page).getByRole("textbox", { name: "Text", exact: true });
  await expect(text).toHaveAttribute("placeholder", "From the card's rules");
  await text.fill("Own rules text");
  await text.blur();

  await selectTree(page, "Town");
  const invalidX = properties(page).getByRole("textbox", { name: "X", exact: true }).first();
  await invalidX.fill("9999");
  await invalidX.blur();
  await expect(
    properties(page)
      .getByText(/outside the table/)
      .first(),
  ).toBeVisible();

  const exported = await exportProject(page);
  const town = exported.zoneDefinitions.find((zone) => zone.id === "town")!;
  expect(town.otherPlaces?.[0]?.x).not.toBe(40);
  expect(town.otherPlaces?.[1]?.width).not.toBe(100);
  expect(town.stackEqual).toBe(true);
  const ranch = exported.componentDefinitions.find((piece) => piece.id === "ranch")!;
  expect(ranch.states.find((state) => state.name === "Turned")?.look).toBe("faded");
  const bakery = exported.componentDefinitions.find((piece) => piece.id === "bakery")!;
  expect(bakery.states.find((state) => state.name === "Faded")?.look).toBe("turned");
  const wheat = exported.componentDefinitions.find((piece) => piece.id === "wheat")!;
  expect(wheat.appearance?.kind === "card" && wheat.appearance.front.text).toBe("Own rules text");
  expect(await page.content()).not.toContain("town::s2");
});

test("turned inspector pictures use the turned footprint", async ({ page }) => {
  await loadT3b(page);
  await page.getByRole("button", { name: "Expand Standard card, 8 cards", exact: true }).click();
  await selectTree(page, "Ranch");
  const footprints = await properties(page)
    .locator("canvas")
    .evaluateAll((canvases) =>
      canvases.map((canvas) => {
        const context = canvas.getContext("2d");
        if (context === null) return { width: 0, height: 0 };
        const { width, height } = canvas;
        const data = context.getImageData(0, 0, width, height).data;
        let left = width;
        let right = -1;
        let top = height;
        let bottom = -1;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            if (data[(y * width + x) * 4 + 3] === 0) continue;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
        return { width: right - left + 1, height: bottom - top + 1 };
      }),
    );
  expect(footprints.some((frame) => frame.width > frame.height)).toBe(true);
});

test("selecting another zone clears the previous ghost target", async ({ page }) => {
  await loadT3b(page);
  await selectTree(page, "Town");
  const point = await designZonePoint(page, "town::s2");
  const geometry = await canvasGeometry(page);
  const client = clientPoint(geometry, point);
  await page.mouse.click(client.x, client.y);
  const before = await designScene(page);
  const ghost = before.items.find((item) => item.kind === "zone" && item.zoneId === "town::s2");
  if (ghost?.kind !== "zone") throw new Error("Missing ghost");
  await selectTree(page, "Six kinds");
  await page.getByRole("img", { name: "Game table" }).focus();
  await page.keyboard.press("ArrowRight");
  const after = await designScene(page);
  const afterGhost = after.items.find((item) => item.kind === "zone" && item.zoneId === "town::s2");
  const other = after.items.find((item) => item.kind === "zone" && item.zoneId === "showcase");
  if (afterGhost?.kind !== "zone" || other?.kind !== "zone") {
    throw new Error("Missing table zones");
  }
  const worldBox = (scene: Awaited<ReturnType<typeof designScene>>, box: typeof ghost.box) => ({
    x: (box.x - scene.camera.x) / scene.camera.scale,
    y: (box.y - scene.camera.y) / scene.camera.scale,
    width: box.width / scene.camera.scale,
    height: box.height / scene.camera.scale,
  });
  expect(worldBox(after, afterGhost.box)).toEqual(worldBox(before, ghost.box));
  expect(worldBox(after, other.box).x).not.toBe(40);
});

test("captures Design ghosts at both sizes and themes", async ({ page }) => {
  await loadT3b(page);
  await selectTree(page, "Town");
  for (const width of [1440, 1024] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      await setTheme(page, scheme);
      const fit = page.getByRole("button", { name: "Fit", exact: true });
      if ((await fit.count()) > 0) await fit.click();
      await page.waitForTimeout(100);
      await page.screenshot({ path: `/tmp/t3b-${width}-${scheme}.png`, fullPage: true });
      await expectNoDocumentScrolling(page);
    }
  }
});
