import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Project } from "@web-bg/engine";

import { emptyTable } from "../src/templates/emptyTable.js";
import { mergeRules } from "../test/helpers.js";
import { expectNoForbiddenPanels, setTheme } from "./design-acceptance-helpers.js";
import {
  clickDesignPiece,
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
  openSample,
  setPlayers,
  startDeal,
} from "./helpers.js";
import { buildYacht, yachtRules, yachtRows } from "./design-acceptance-yacht.js";

test.use({ reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
test.setTimeout(300_000);

function sample(): Project {
  return JSON.parse(
    readFileSync(new URL("../src/samples/yacht.json", import.meta.url), "utf8"),
  ) as Project;
}

test("write Yacht dice sample", async ({ page }) => {
  test.skip(process.env.YACHT_SAMPLE_WRITE !== "1", "sample writer only");
  const project = await buildYacht(page);
  writeFileSync(
    new URL("../src/samples/yacht.json", import.meta.url),
    `${JSON.stringify(project, null, 2)}\n`,
  );
});

test("Y4b: Yacht dice is built through Design and exported exactly", async ({ page }) => {
  const built = await buildYacht(page);
  expect(built).toEqual(sample());
  expect(built.id).toBe("yacht-dice");
  expect(built.layouts[0]?.id).toBe("table-layout");
  expect(built.componentDefinitions.map((piece) => piece.id)).toEqual([
    "die-1",
    "die-2",
    "die-3",
    "die-4",
    "die-5",
    "start-die",
  ]);
  expect(built.layouts[0]?.components.map((piece) => piece.id)).toEqual([
    "die-1",
    "die-2",
    "die-3",
    "die-4",
    "die-5",
    "start-die",
  ]);
  expect(built.sheets?.[0]?.rows).toHaveLength(yachtRows.length);
  const rolled = built.zoneDefinitions.find((zone) => zone.id === "rolled");
  const kept = built.zoneDefinitions.find((zone) => zone.id === "kept");
  const sheet = built.sheets?.[0];
  if (
    rolled?.shape.kind !== "rectangle" ||
    kept?.shape.kind !== "rectangle" ||
    sheet?.shape.kind !== "rectangle"
  ) {
    throw new Error("The Yacht zones must be rectangular.");
  }
  expect(kept.shape.height).toBe(rolled.shape.height);
  expect(kept.shape.y - (rolled.shape.y + rolled.shape.height)).toBe(16);
  expect(rolled.shape.y).toBe(sheet.shape.y);
  expect(kept.shape.y + kept.shape.height).toBe(sheet.shape.y + sheet.shape.height);
  await expectNoForbiddenPanels(page);
});

test("mergeRules reports a missing rule piece clearly", () => {
  expect(() => mergeRules(emptyTable(), yachtRules)).toThrow(/Missing name/);
});

test("shows the selection hint and keeps chosen dice on the next roll", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await loadEditor(page);
  await openSample(page, "Yacht dice");
  await openPlay(page);
  await setPlayers(page, 2);
  await startDeal(page, 42);
  await page.getByRole("button", { name: "Roll the dice", exact: true }).click();
  const actions = page.getByRole("region", { name: "Actions", exact: true });
  await expect(actions).toContainText(
    "Keep: 0 chosen. Click a piece to choose it or take it back.",
  );
  await clickDesignPiece(page, "die-1");
  await clickDesignPiece(page, "die-2");
  await expect(actions).toContainText(
    "Keep: 2 chosen. Click a piece to choose it or take it back.",
  );
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await page.screenshot({ path: "/tmp/yacht-two-chosen.png", fullPage: true });

  await page.getByRole("button", { name: "Roll the other dice", exact: true }).click();
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const scene = window.__tableScene?.();
        const count = (zoneId: string) =>
          scene?.items.find((item) => item.kind === "zone" && item.zoneId === zoneId)?.count;
        return { kept: count("kept"), rolled: count("rolled") };
      }),
    )
    .toEqual({ kept: 2, rolled: 3 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: "/tmp/yacht-after-second-roll.png", fullPage: true });
  const geometry = await page.evaluate(() => {
    const scene = window.__tableScene?.();
    if (scene === undefined) throw new Error("The table scene is unavailable.");
    const result: Record<
      string,
      { centerX: number; centerY: number; pieces: { x: number; y: number }[] }
    > = {};
    for (const zoneId of ["rolled", "kept"]) {
      const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === zoneId);
      if (zone?.kind !== "zone") throw new Error(`Missing ${zoneId} zone.`);
      const pieces = scene.items
        .filter((item) => item.kind === "piece" && item.piece.zoneId === zoneId)
        .map((item) =>
          item.kind === "piece"
            ? {
                x: item.box.x + item.box.width / 2 - (zone.box.x + zone.box.width / 2),
                y: item.box.y + item.box.height / 2 - (zone.box.y + zone.box.height / 2),
              }
            : { x: 0, y: 0 },
        );
      result[zoneId] = {
        centerX: zone.box.x + zone.box.width / 2,
        centerY: zone.box.y + zone.box.height / 2,
        pieces,
      };
    }
    return result;
  });
  for (const zone of Object.values(geometry)) {
    const meanX = zone.pieces.reduce((sum, piece) => sum + piece.x, 0) / zone.pieces.length;
    const meanY = zone.pieces.reduce((sum, piece) => sum + piece.y, 0) / zone.pieces.length;
    expect(Math.abs(meanX)).toBeLessThan(1);
    expect(Math.abs(meanY)).toBeLessThan(1);
  }
  const diceWidths = await page.evaluate(() => {
    const scene = window.__tableScene;
    if (scene === undefined) throw new Error("The table scene is unavailable.");
    return scene()
      .items.filter(
        (item) =>
          item.kind === "piece" &&
          typeof item.piece.componentId === "string" &&
          item.piece.componentId.startsWith("die-"),
      )
      .map((item) => (item.kind === "piece" ? item.box.width : 0));
  });
  expect(diceWidths.length).toBe(5);
  for (const width of diceWidths) expect(width).toBeGreaterThanOrEqual(52);
});

test("captures Yacht Play at both sizes and themes", async ({ page }) => {
  for (const players of [1, 2, 4]) {
    for (const width of [1440, 1024]) {
      for (const scheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
        await loadEditor(page);
        await openSample(page, "Yacht dice");
        await openPlay(page);
        await setPlayers(page, players);
        await startDeal(page, 42);
        await page.getByRole("button", { name: "Roll the dice", exact: true }).click();
        await setTheme(page, scheme);
        const fit = page.getByRole("button", { name: "Fit", exact: true });
        if ((await fit.count()) > 0) await fit.click();
        await page.waitForTimeout(100);
        await page.screenshot({
          path: `/tmp/yacht-${players}-${width}-${scheme}.png`,
          fullPage: true,
        });
        await expectNoDocumentScrolling(page);
        if (players === 4 && width === 1024) {
          const diceWidths = await page.evaluate(() => {
            const scene = window.__tableScene;
            if (scene === undefined) throw new Error("The table scene is unavailable.");
            return scene()
              .items.filter(
                (item) =>
                  item.kind === "piece" &&
                  typeof item.piece.componentId === "string" &&
                  item.piece.componentId.startsWith("die-"),
              )
              .map((item) => (item.kind === "piece" ? item.box.width : 0));
          });
          expect(diceWidths.length).toBe(5);
          for (const diceWidth of diceWidths) expect(diceWidth).toBeGreaterThanOrEqual(52);
        }
        if (players === 4 && width === 1024) {
          const chips = await page
            .locator("[aria-label='Players'] button[data-active]")
            .evaluateAll((elements) =>
              elements.map((element) => ({
                active: element.getAttribute("data-active"),
                label: element.getAttribute("aria-label"),
                text: element.textContent ?? "",
              })),
            );
          const inactive = chips.filter((chip) => chip.active === "false");
          expect(inactive.length).toBeGreaterThan(0);
          for (const chip of inactive) {
            expect(chip.label).toMatch(/^Player \d+$/);
            expect(chip.text).not.toContain("Player");
          }
          expect(chips.some((chip) => chip.active === "true" && chip.text.includes("Player"))).toBe(
            true,
          );
        }
        if (players === 4) {
          const sheetText = await page.evaluate(() => {
            const getScene = window.__tableScene;
            if (getScene === undefined) throw new Error("The table scene is unavailable.");
            return getScene()
              .items.filter((item) => item.kind === "sheetText")
              .map((item) => ({
                size: item.size,
                text: item.text,
                full: item.full,
                badge: item.badge === true,
              }));
          });
          expect(sheetText.length).toBeGreaterThan(0);
          expect(Math.min(...sheetText.map((item) => item.size))).toBeGreaterThanOrEqual(12);
          for (const item of sheetText.filter((candidate) => candidate.full.startsWith("Player"))) {
            if (item.badge) expect(item.text).toMatch(/^\d+$/);
            else expect(item.text).toBe(item.full);
          }
        }
      }
    }
  }
});
