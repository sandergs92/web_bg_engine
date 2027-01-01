import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ComponentDefinition, Project } from "@web-bg/engine";

import { samples } from "../src/samples/index.js";
import type { TestCardResult } from "../src/shell/testProjectHook.js";
import { exportProject, properties, selectTree, setTheme } from "./design-acceptance-helpers.js";
import { importProject, loadEditor } from "./helpers.js";

const values = ["wheat", "cow", "bread", "cup", "gear", "factory", "fruit", "tower"] as const;

type Rendered = {
  original: TestCardResult;
  modified: TestCardResult;
};

async function addPicture(page: Page, value: string, name: string, data: string): Promise<void> {
  await properties(page)
    .getByRole("button", { name: `Appearance of ${value}`, exact: true })
    .click();
  const encoded = data.split(",")[1];
  if (encoded === undefined) throw new Error("Invalid picture data URL.");
  await page
    .getByRole("dialog", { name: `Appearance of ${value}`, exact: true })
    .locator('input[type="file"]')
    .setInputFiles({
      name,
      mimeType: data.startsWith("data:image/svg") ? "image/svg+xml" : "image/png",
      buffer: Buffer.from(encoded, "base64"),
    });
  await expect(
    page.getByRole("dialog", { name: `Appearance of ${value}`, exact: true }),
  ).toHaveCount(0);
}

async function markOneColour(page: Page, value: string, name: string): Promise<void> {
  await page.keyboard.press("Escape");
  await properties(page)
    .getByRole("button", { name: `Appearance of ${value}`, exact: true })
    .click();
  await page.getByRole("button", { name: `${name} options`, exact: true }).click();
  await page
    .getByRole("menu", { name: `${name} options`, exact: true })
    .getByRole("menuitem", { name: "In one colour", exact: true })
    .click();
  await page.keyboard.press("Escape");
}

async function renderCards(
  page: Page,
  original: Project,
  modified: Project,
): Promise<{ cards: Rendered[]; small: Rendered; faded: Rendered }> {
  await page.waitForFunction(() => typeof window.__drawCard === "function");
  return page.evaluate(
    async ({ original: before, modified: after }) => {
      const render = async (
        project: Project,
        definition: ComponentDefinition,
        width: number,
        height: number,
        look?: "faded",
      ): Promise<TestCardResult> => {
        if (definition.appearance?.kind !== "card") throw new Error("Not a card");
        return window.__drawCard!({
          definition,
          attributes: definition.appearance.front.fields,
          project,
          side: "front",
          width,
          height,
          ...(look === undefined ? {} : { look }),
        });
      };
      const cards = before.componentDefinitions.filter(
        (piece) => piece.type === "card" && piece.appearance?.kind === "card",
      );
      const rendered = [];
      for (const definition of cards) {
        const other = after.componentDefinitions.find((piece) => piece.id === definition.id);
        if (other === undefined) throw new Error("Missing modified card");
        rendered.push({
          id: definition.id,
          original: await render(before, definition, 256, 356),
          modified: await render(after, other, 256, 356),
        });
      }
      const wheat = cards.find((piece) => piece.id === "wheat-field");
      const otherWheat = after.componentDefinitions.find((piece) => piece.id === "wheat-field");
      if (wheat === undefined || otherWheat === undefined) throw new Error("Missing wheat card");
      return {
        cards: rendered,
        small: {
          original: await render(before, wheat, 40, 56),
          modified: await render(after, otherWheat, 40, 56),
        },
        faded: {
          original: await render(before, wheat, 256, 356, "faded"),
          modified: await render(after, otherWheat, 256, 356, "faded"),
        },
      };
    },
    { original, modified },
  );
}

async function compareRendered(page: Page, rendered: Rendered): Promise<void> {
  const result = await page.evaluate(
    async ({ left: leftResult, right: rightResult }) => {
      const load = (data: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error("Could not read a card picture."));
          image.src = data;
        });
      const [leftImage, rightImage] = await Promise.all([
        load(leftResult.data),
        load(rightResult.data),
      ]);
      const width = leftImage.naturalWidth;
      const height = leftImage.naturalHeight;
      if (width !== rightImage.naturalWidth || height !== rightImage.naturalHeight) {
        return { error: "Card dimensions differ" };
      }
      const box = rightResult.images[0]?.box;
      if (box === undefined) return { error: "The modified card has no picture box" };
      const read = (image: HTMLImageElement, blur = 0): ImageData => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (context === null) throw new Error("Could not read card pixels");
        if (blur > 0) context.filter = `blur(${blur}px)`;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, width, height);
      };
      const left = read(leftImage);
      const right = read(rightImage);
      const blur = width < 48 ? 1.5 : 1;
      // Outside the symbol box is exact; inside allows resampling anti-aliasing.
      const leftSmooth = read(leftImage, blur);
      const rightSmooth = read(rightImage, blur);
      const paperIndex =
        (Math.max(0, Math.min(height - 1, Math.floor(box.y))) * width +
          Math.max(0, Math.min(width - 1, Math.floor(box.x)))) *
        4;
      const paper = [
        left.data[paperIndex]!,
        left.data[paperIndex + 1]!,
        left.data[paperIndex + 2]!,
      ];
      const foreground = (pixels: ImageData, index: number): boolean => {
        let distance = 0;
        for (let channel = 0; channel < 3; channel += 1) {
          distance = Math.max(distance, Math.abs(pixels.data[index + channel]! - paper[channel]!));
        }
        return distance > 12;
      };
      let outsideChanged = 0;
      let different = 0;
      let leftForeground = 0;
      let rightForeground = 0;
      const leftBounds = { left: width, top: height, right: -1, bottom: -1 };
      const rightBounds = { left: width, top: height, right: -1, bottom: -1 };
      const leftColours = new Map<string, number>();
      const rightColours = new Map<string, number>();
      const addColour = (colours: Map<string, number>, pixels: ImageData, index: number): void => {
        const key = `${pixels.data[index]},${pixels.data[index + 1]},${pixels.data[index + 2]}`;
        colours.set(key, (colours.get(key) ?? 0) + 1);
      };
      const include = (bounds: typeof leftBounds, x: number, y: number): void => {
        bounds.left = Math.min(bounds.left, x);
        bounds.top = Math.min(bounds.top, y);
        bounds.right = Math.max(bounds.right, x);
        bounds.bottom = Math.max(bounds.bottom, y);
      };
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const index = (y * width + x) * 4;
          const inside =
            x + 0.5 >= box.x &&
            x + 0.5 <= box.x + box.width &&
            y + 0.5 >= box.y &&
            y + 0.5 <= box.y + box.height;
          let changed = false;
          let difference = 0;
          for (let channel = 0; channel < 4; channel += 1) {
            difference = Math.max(
              difference,
              Math.abs(left.data[index + channel]! - right.data[index + channel]!),
            );
          }
          if (!inside) {
            if (difference > 0) outsideChanged += 1;
            continue;
          }
          difference = 0;
          for (let channel = 0; channel < 4; channel += 1) {
            difference = Math.max(
              difference,
              Math.abs(leftSmooth.data[index + channel]! - rightSmooth.data[index + channel]!),
            );
          }
          if (difference > 16) changed = true;
          const leftFront = foreground(left, index);
          const rightFront = foreground(right, index);
          if (leftFront) leftForeground += 1;
          if (rightFront) rightForeground += 1;
          if (leftFront) include(leftBounds, x, y);
          if (rightFront) include(rightBounds, x, y);
          if (changed) different += 1;
          if (leftFront) addColour(leftColours, left, index);
          if (rightFront) addColour(rightColours, right, index);
        }
      }
      const dominant = (colours: Map<string, number>): number[] => {
        let best = "";
        let bestSum = Number.POSITIVE_INFINITY;
        let bestCount = 0;
        for (const [key, value] of colours) {
          const sum = key.split(",").reduce((total, channel) => total + Number(channel), 0);
          if (sum < bestSum || (sum === bestSum && value > bestCount)) {
            best = key;
            bestSum = sum;
            bestCount = value;
          }
        }
        return best === "" ? [0, 0, 0] : best.split(",").map(Number);
      };
      const leftColour = dominant(leftColours);
      const rightColour = dominant(rightColours);
      return {
        outsideChanged,
        different,
        leftForeground,
        rightForeground,
        leftBounds,
        rightBounds,
        leftColour,
        rightColour,
      };
    },
    { left: rendered.original, right: rendered.modified },
  );
  expect(result.error).toBeUndefined();
  if ("error" in result) throw new Error(result.error);
  expect(result.outsideChanged).toBe(0);
  const symbolPixels = Math.max(result.leftForeground, result.rightForeground);
  expect(symbolPixels).toBeGreaterThan(0);
  expect(result.different / symbolPixels).toBeLessThanOrEqual(0.02);
  for (const key of ["left", "top", "right", "bottom"] as const) {
    expect(Math.abs(result.leftBounds[key] - result.rightBounds[key])).toBeLessThanOrEqual(1);
  }
  for (let channel = 0; channel < 3; channel += 1) {
    expect(
      Math.abs(result.leftColour[channel]! - result.rightColour[channel]!),
    ).toBeLessThanOrEqual(1);
  }
}

async function captureUi(page: Page, suffix: string, reselect: boolean): Promise<void> {
  if (reselect) {
    await selectTree(page, "Town card");
    await page.locator("[class*='regionButton']").nth(2).click();
  }
  await page.keyboard.press("Escape");
  const showInspector = page.getByRole("button", { name: "Show inspector", exact: true });
  await showInspector.click({ timeout: 5000 }).catch(() => undefined);
  const canvas = page.getByRole("img", { name: "Town card card face", exact: true });
  await canvas.screenshot({ path: `/tmp/symbols-cards-${suffix}.png` });
  await properties(page).getByRole("button", { name: "Appearance of wheat", exact: true }).click();
  await expect(page.getByRole("group", { name: "Symbols", exact: true })).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `/tmp/symbols-chooser-${suffix}.png` });
  await page.keyboard.press("Escape");
}

test("the symbol chooser works with Enter and arrow keys", async ({ page }) => {
  await loadEditor(page);
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Standard card", exact: true })
    .click();
  await properties(page).getByRole("button", { name: "Value: Rank", exact: true }).click();
  const target = properties(page).getByRole("button", { name: "Appearance of 7", exact: true });
  await target.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Symbols", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use a symbol", exact: true })).toHaveCount(0);
  const automatic = page.getByRole("button", { name: "As it is", exact: true }).first();
  await expect(automatic).toBeVisible();
  expect(await automatic.evaluate((element) => getComputedStyle(element).justifyContent)).toMatch(
    /^(flex|flow)-start$/,
  );
  const buttonBox = await automatic.boundingBox();
  const labelBox = await automatic.locator("span").last().boundingBox();
  if (buttonBox === null || labelBox === null) throw new Error("Missing automatic button geometry");
  expect(labelBox.x - buttonBox.x).toBeLessThan(20);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  const exported = await exportProject(page);
  expect(exported.cardLayouts?.[0]?.valueStyles?.rank?.["7"]?.symbol).toBe("diamond");
});

test("Dice town picture symbols match the app drawings", async ({ page }) => {
  test.info().setTimeout(240_000);
  await loadEditor(page, { fixture: false });
  const original = samples.find((sample) => sample.id === "dice-town")!.load();
  const landmark = original.cardLayouts?.find((face) => face.id === "card-face-2");
  const band = landmark?.regions.find((region) => region.id === "landmark-field-2");
  if (band === undefined) throw new Error("Missing landmark symbol region");
  band.style = { ...band.style, fill: true, color: "#FFFFFF" };
  await importProject(page, original, { hook: true });
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  }
  await page.waitForFunction(() => typeof window.__drawSymbol === "function");
  const pictures = await page.evaluate((names) => {
    return Object.fromEntries(names.map((name) => [name, window.__drawSymbol!(name)]));
  }, values);
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await selectTree(page, "Town card");
  await page.locator("[class*='regionButton']").nth(2).click();
  for (const value of values) {
    const name = `${value}.png`;
    await addPicture(page, value, name, pictures[value]!);
    await markOneColour(page, value, name);
  }
  await selectTree(page, "Landmark");
  await page.locator("[class*='regionButton']").nth(2).click();
  await properties(page).getByRole("button", { name: "Appearance of tower", exact: true }).click();
  await page
    .getByRole("group", { name: "Your pictures", exact: true })
    .getByRole("button", { name: "tower.png", exact: true })
    .click();
  await expect(page.getByRole("dialog", { name: "Appearance of tower", exact: true })).toHaveCount(
    0,
  );
  const modified = await exportProject(page);
  const rendered = await renderCards(page, original, modified);
  expect(rendered.cards).toHaveLength(19);
  for (const card of rendered.cards) await compareRendered(page, card);
  await compareRendered(page, rendered.small);
  await compareRendered(page, rendered.faded);

  await captureUi(page, "light-large", true);
  await setTheme(page, "dark");
  await captureUi(page, "dark-large", false);
  await setTheme(page, "light");
  await page.setViewportSize({ width: 1024, height: 768 });
  await captureUi(page, "light-small", false);
  await setTheme(page, "dark");
  await captureUi(page, "dark-small", false);

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">` +
    `<rect width="40" height="40" fill="#ff8800"/>` +
    `<rect x="40" width="40" height="40" fill="#2457c5"/></svg>`;
  const ownData = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  await addPicture(page, "wheat", "own.svg", ownData);
  const ownModified = await exportProject(page);
  const own = await page.evaluate(
    async ({ before, after }) => {
      const definition = before.componentDefinitions.find((piece) => piece.id === "wheat-field");
      const other = after.componentDefinitions.find((piece) => piece.id === "wheat-field");
      if (definition?.appearance?.kind !== "card" || other?.appearance?.kind !== "card") {
        throw new Error("Missing wheat card");
      }
      return window.__drawCard!({
        definition: other,
        attributes: other.appearance.front.fields,
        project: after,
        side: "front",
        width: 256,
        height: 356,
      });
    },
    { before: original, after: ownModified },
  );
  const expected = rendered.cards.find((card) => card.id === "wheat-field")?.modified.images[0]
    ?.box;
  const actual = own.images[0]?.box;
  if (expected === undefined || actual === undefined) throw new Error("Missing picture box");
  expect(actual.width / actual.height).toBeCloseTo(2, 1);
  expect(actual.x - expected.x).toBeCloseTo((expected.width - actual.width) / 2, 1);
  expect(actual.y - expected.y).toBeCloseTo((expected.height - actual.height) / 2, 1);
  const colours = await page.evaluate(async (result) => {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const loaded = new Image();
      loaded.onload = () => resolve(loaded);
      loaded.onerror = reject;
      loaded.src = result.data;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("Could not read own picture");
    context.drawImage(image, 0, 0);
    const box = result.images[0]!.box;
    const pixels = context.getImageData(
      Math.floor(box.x),
      Math.floor(box.y),
      Math.ceil(box.width),
      Math.ceil(box.height),
    ).data;
    let orange = false;
    let blue = false;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index]! > 200 && pixels[index + 1]! > 80 && pixels[index + 2]! < 80) orange = true;
      if (pixels[index]! < 100 && pixels[index + 2]! > 150) blue = true;
    }
    return { orange, blue };
  }, own);
  expect(colours.orange).toBe(true);
  expect(colours.blue).toBe(true);
  expect(ownModified.assets?.find((asset) => asset.name === "own.svg")?.oneColour !== true).toBe(
    true,
  );
});
