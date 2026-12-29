import { writeFileSync } from "node:fs";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";

import { openDesign, openPlay, startDeal } from "./helpers.js";
import { selectTree, setTheme } from "./design-acceptance-helpers.js";

export function regicideReference(sample: Project): Project {
  const reference = structuredClone(sample);
  const cards = reference.componentDefinitions.filter((piece) => piece.type === "card");
  const layout = reference.layouts[0];
  if (layout === undefined) throw new Error("The sample has no table layout.");
  const castleDefinition = reference.zoneDefinitions.find((zone) => zone.name === "Castle deck");
  if (castleDefinition === undefined) throw new Error("The sample has no Castle deck.");
  const castle = layout.zones.find((zone) => zone.definitionId === castleDefinition.id);
  if (castle === undefined) throw new Error("The sample has no Castle deck layout zone.");
  const components = cards.map((piece, index) => {
    const current = layout.components.find((copy) => copy.definitionId === piece.id);
    if (current === undefined) throw new Error(`Missing starting copy for ${piece.name}.`);
    return {
      ...current,
      zoneId: castle.id,
      position: index,
      cell: null,
      state: null,
      owner: null,
      attributes: [],
      childZoneIds: [],
    };
  });
  for (const piece of reference.componentDefinitions) piece.quantity = null;
  reference.attributes = [];
  reference.seatAttributes = [];
  reference.derivedValues = [];
  reference.coreActions = [];
  reference.standingRules = [];
  reference.phases = [];
  reference.effectTemplates = [];
  reference.vocabulary = [];
  reference.rulebook = { markdown: "", version: "1.0.0", sources: [] };
  delete reference.scoring;
  delete reference.ruleConfig;
  reference.layouts = [
    {
      ...layout,
      setupScript: [],
      components,
      zones: layout.zones.map((zone) => ({
        ...zone,
        componentIds: zone.id === castle.id ? components.map((copy) => copy.id) : [],
      })),
    },
  ];
  return reference;
}

async function fit(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "Fit", exact: true });
  if ((await button.count()) > 0) await button.click();
}

async function canvasData(page: Page): Promise<string> {
  const canvas = page.getByRole("img", { name: "Game table", exact: true });
  await expect(canvas).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  return canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL());
}

export async function captureProject(page: Page): Promise<Record<string, string>> {
  const pictures: Record<string, string> = {};
  for (const scheme of ["light", "dark"] as const) {
    await openDesign(page);
    await selectTree(page, "Project");
    await page.getByRole("tab", { name: "Table", exact: true }).click();
    const table = page.getByRole("img", { name: "Game table", exact: true });
    await table.focus();
    await page.keyboard.press("Escape");
    await setTheme(page, scheme);
    await fit(page);
    pictures[`design-${scheme}`] = await canvasData(page);

    await openPlay(page);
    await startDeal(page, 42);
    const firstSeat = page.locator("[class*='seatChip']").first();
    if ((await firstSeat.count()) > 0) await firstSeat.click();
    await setTheme(page, scheme);
    await fit(page);
    pictures[`play-${scheme}`] = await canvasData(page);
  }
  await openDesign(page);
  return pictures;
}

interface Difference {
  data: string;
  changed: number;
  bounds: { left: number; top: number; right: number; bottom: number } | null;
}

async function difference(page: Page, left: string, right: string): Promise<Difference> {
  return page.evaluate(
    async ({ left: leftData, right: rightData }) => {
      const load = (data: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error("Could not read a canvas picture."));
          image.src = data;
        });
      const [leftImage, rightImage] = await Promise.all([load(leftData), load(rightData)]);
      const width = Math.max(leftImage.naturalWidth, rightImage.naturalWidth);
      const height = Math.max(leftImage.naturalHeight, rightImage.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("Could not create a difference canvas.");
      context.drawImage(leftImage, 0, 0);
      const leftPixels = context.getImageData(0, 0, width, height);
      context.clearRect(0, 0, width, height);
      context.drawImage(rightImage, 0, 0);
      const rightPixels = context.getImageData(0, 0, width, height);
      const output = context.createImageData(width, height);
      let changed = 0;
      let left = width;
      let top = height;
      let right = -1;
      let bottom = -1;
      for (let index = 0; index < leftPixels.data.length; index += 4) {
        let different = false;
        for (let channel = 0; channel < 4; channel += 1) {
          if (leftPixels.data[index + channel] !== rightPixels.data[index + channel]) {
            different = true;
          }
          output.data[index + channel] = leftPixels.data[index + channel]!;
        }
        if (!different) continue;
        changed += 1;
        const pixel = index / 4;
        const x = pixel % width;
        const y = Math.floor(pixel / width);
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
        output.data[index] = 255;
        output.data[index + 1] = 0;
        output.data[index + 2] = 0;
        output.data[index + 3] = 255;
      }
      context.putImageData(output, 0, 0);
      return {
        data: canvas.toDataURL(),
        changed,
        bounds: changed === 0 ? null : { left, top, right, bottom },
      };
    },
    { left, right },
  );
}

function png(data: string): Buffer {
  const encoded = data.split(",")[1];
  if (encoded === undefined) throw new Error("Invalid canvas data URL.");
  return Buffer.from(encoded, "base64");
}

export async function compareProjects(
  page: Page,
  built: Record<string, string>,
  reference: Record<string, string>,
  prefix = "design-acceptance",
): Promise<void> {
  for (const key of Object.keys(built)) {
    const left = built[key];
    const right = reference[key];
    if (left === undefined || right === undefined) throw new Error(`Missing ${key} picture.`);
    if (left === right) continue;
    const diff = await difference(page, left, right);
    const filePrefix = `/tmp/${prefix}-${key}`;
    writeFileSync(`${filePrefix}-built.png`, png(left));
    writeFileSync(`${filePrefix}-reference.png`, png(right));
    writeFileSync(`${filePrefix}-difference.png`, png(diff.data));
    throw new Error(
      `${key} differs in ${diff.changed} pixels at ${JSON.stringify(diff.bounds)}. ` +
        `Pictures saved as ${filePrefix}-built.png, ${filePrefix}-reference.png and ` +
        `${filePrefix}-difference.png.`,
    );
  }
}
