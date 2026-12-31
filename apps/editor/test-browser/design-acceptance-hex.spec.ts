import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";

import { expectNoForbiddenPanels, setTheme, tree } from "./design-acceptance-helpers.js";
import { buildHex, hexRules } from "./design-acceptance-hex.js";
import {
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
  openSample,
  startDeal,
} from "./helpers.js";

test.use({ reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
test.setTimeout(300_000);

function sample(): Project {
  return JSON.parse(
    readFileSync(new URL("../src/samples/hex.json", import.meta.url), "utf8"),
  ) as Project;
}

function cellName(size: number, row: number, column: number): string {
  return `${String.fromCharCode(65 + column)}${size - row}`;
}

async function openLayout(page: Page, name: string): Promise<void> {
  const layout = page.getByRole("combobox", { name: "Layout", exact: true });
  await layout.click();
  await page.getByRole("option", { name, exact: true }).click();
  await expect(layout).toHaveValue(name);
}

async function place(page: Page, name: string): Promise<void> {
  const target = page.locator(`[data-table-proxy="true"][aria-label="Place a counter: ${name}"]`);
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  if (box === null) throw new Error(`The ${name} cell target has no bounds.`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole("alert")).toHaveCount(0);
}

async function cellWidths(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) return [];
    return getScene()
      .items.filter((item) => item.kind === "cell")
      .map((item) => (item.kind === "cell" ? item.box.width : 0));
  });
}

async function capture(page: Page, size: number, stage: string): Promise<void> {
  for (const width of [1440, 1024] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      await setTheme(page, scheme);
      const fit = page.getByRole("button", { name: "Fit", exact: true });
      if ((await fit.count()) > 0) await fit.click();
      await page.waitForTimeout(100);
      const widths = await cellWidths(page);
      expect(widths).toHaveLength(size * size);
      if (width === 1024) {
        const minimum = size === 7 ? 40 : 28;
        expect(Math.min(...widths)).toBeGreaterThanOrEqual(minimum);
      }
      await page.screenshot({
        path: `/tmp/hexs-${size}-${width}-${scheme}-${stage}.png`,
        fullPage: true,
      });
      await expectNoDocumentScrolling(page);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await setTheme(page, "light");
}

async function startHex(page: Page, size: number): Promise<void> {
  page.setDefaultTimeout(15_000);
  await loadEditor(page);
  await openSample(page, "Hex");
  await openPlay(page);
  await openLayout(page, `${size} by ${size}`);
  await startDeal(page, 42);
  await expect(page.locator('[data-table-proxy="true"]').first()).toBeVisible();
}

async function playToEnd(page: Page): Promise<void> {
  for (let move = 0; move < 200; move += 1) {
    if ((await page.getByRole("region", { name: "Game summary", exact: true }).count()) > 0) {
      return;
    }
    const targets = page.locator('[data-table-proxy="true"]:visible');
    const labels = await targets.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("aria-label") ?? ""),
    );
    const index = labels.findIndex((label) => label.startsWith("Place a counter:"));
    if (index < 0) throw new Error("No cell target is available during the Hex playout.");
    const box = await targets.nth(index).boundingBox();
    if (box === null) throw new Error("The cell target has no bounds.");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(20);
  }
  throw new Error("The Hex playout did not end.");
}

test("write Hex sample", async ({ page }) => {
  test.skip(process.env.HEX_SAMPLE_WRITE !== "1", "sample writer only");
  const project = await buildHex(page);
  writeFileSync(
    new URL("../src/samples/hex.json", import.meta.url),
    `${JSON.stringify(project, null, 2)}\n`,
  );
});

test("H4b: Hex is built through Design and exported exactly", async ({ page }) => {
  const built = await buildHex(page);
  expect(built).toEqual(sample());
  expect(built.id).toBe("hex");
  expect(built.layouts.map((layout) => layout.name)).toEqual(["7 by 7", "11 by 11"]);
  for (const [index, size] of [7, 11].entries()) {
    const layout = built.layouts[index]!;
    expect(layout.setupScript).toEqual(hexRules.setupScripts?.[layout.name]);
    const ownBoard = `board-${size}`;
    const otherBoard = `board-${size === 7 ? 11 : 7}`;
    expect(layout.zones.map((zone) => zone.definitionId)).toEqual(
      expect.arrayContaining([ownBoard, "supply"]),
    );
    expect(layout.zones.map((zone) => zone.definitionId)).not.toContain(otherBoard);
    const board = built.zoneDefinitions.find((zone) => zone.id === ownBoard);
    expect(board?.name).toBe(`Board ${size} by ${size}`);
    expect(board?.grid).toMatchObject({ rows: size, columns: size, cells: "hex" });
    expect(board?.sides).toEqual({
      top: "#C2272D",
      bottom: "#C2272D",
      left: "#2457C5",
      right: "#2457C5",
    });
    expect(board?.cellNames).toEqual({ rows: "numbers", columns: "letters", fromBottom: true });
    const supply = built.zoneDefinitions.find((zone) => zone.id === "supply");
    expect(supply).toMatchObject({ type: "stack", perSeat: true, shownInPlay: true });
    const quantity = Math.floor((size * size) / 2) + 1;
    for (const definitionId of ["red-counter", "blue-counter"]) {
      expect(layout.components.filter((piece) => piece.definitionId === definitionId)).toHaveLength(
        quantity,
      );
    }
  }
  expect(built.derivedValues.find((value) => value.id === "counterColour")?.pins).toEqual([
    { target: { kind: "zone", zoneId: "supply" }, label: "Counter" },
  ]);
  expect(built.derivedValues.find((value) => value.id === "winningChainPieces")).toMatchObject({
    audience: "helper",
    perSeat: true,
    highlight: true,
  });
  expect(hexRules.setupScripts?.["7 by 7"]?.[0]?.parameters.board).toBe("board-7");
  await expect(tree(page).getByText("In other layouts", { exact: true })).toBeVisible();
  await expectNoForbiddenPanels(page);
});

for (const size of [7, 11] as const) {
  test(`captures Hex ${size} Play at both sizes, themes, and game stages`, async ({ page }) => {
    await startHex(page, size);
    await capture(page, size, "start");

    await place(page, cellName(size, size - 2, 3));
    const swap = page.getByRole("button", { name: "Swap", exact: true });
    await expect(swap).toBeVisible();
    await page.screenshot({ path: `/tmp/hexs-${size}-swap-offered.png`, fullPage: true });
    await swap.click();
    await place(page, cellName(size, size - 1, 0));
    await capture(page, size, "mid");

    await playToEnd(page);
    await expect(page.getByRole("region", { name: "Game summary", exact: true })).toBeVisible();
    await capture(page, size, "end");
  });
}
