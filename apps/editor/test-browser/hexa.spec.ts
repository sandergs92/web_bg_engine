import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";
import { cellName } from "../src/cellNames.js";
import { expectNoDocumentScrolling, importProject, loadEditor, openPlay } from "./helpers.js";
import { createHexProject } from "../test/fixtures/hexProject.js";
import type { HexFixtureMode } from "../test/fixtures/hexProject.js";

test.setTimeout(300_000);

async function dismissNewProject(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "New project" });
  if ((await dialog.count()) === 0) return;
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .click({ force: true, timeout: 1000 })
    .catch(() => undefined);
  await expect(dialog).toHaveCount(0);
}

async function loadHex(
  page: Page,
  size: 7 | 11,
  mode: HexFixtureMode,
  play: boolean,
): Promise<Project> {
  const project = createHexProject(size, mode);
  await loadEditor(page, { fixture: false });
  await importProject(page, project, { hook: true });
  await dismissNewProject(page);
  if (play) {
    await openPlay(page);
  } else {
    const design = page.getByRole("radio", { name: "Design", exact: true });
    if (!(await design.isChecked())) await design.click();
    await expect(design).toBeChecked();
  }
  await dismissNewProject(page);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const getScene = window.__tableScene;
        if (getScene === undefined) return -1;
        return getScene().items.filter((item) => item.kind === "cell" && item.zoneId === "board")
          .length;
      }),
    )
    .toBe(size * size);
  return project;
}

async function setTheme(page: Page, scheme: "light" | "dark"): Promise<void> {
  const label = scheme === "dark" ? "Dark" : "Light";
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
  await expect(page.getByRole("button", { name: `Theme: ${label}` })).toBeVisible();
}

async function checkSmallCells(page: Page): Promise<void> {
  const widths = await page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) return [];
    return getScene().items.flatMap((item) =>
      item.kind === "cell" && item.zoneId === "board" ? [item.box.width] : [],
    );
  });
  expect(widths.length).toBeGreaterThan(0);
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(28);
}

for (const size of [7, 11] as const) {
  test(`captures hex ${size} boards in both sizes and themes`, async ({ page }) => {
    for (const width of [1440, 1024]) {
      for (const scheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        const suffix = `${size}-${width}-${scheme}`;

        await loadHex(page, size, "empty", false);
        await setTheme(page, scheme);
        await page.screenshot({ path: `/tmp/hexa-empty-${suffix}.png`, fullPage: true });

        await loadHex(page, size, "progress", true);
        await setTheme(page, scheme);
        await expect(page.locator('[data-table-proxy="true"]').first()).toBeVisible();
        await checkSmallCells(page);
        await page.screenshot({ path: `/tmp/hexa-progress-${suffix}.png`, fullPage: true });

        await loadHex(page, size, "chain", true);
        await setTheme(page, scheme);
        await expect
          .poll(() =>
            page.evaluate(
              () => window.__tableScene?.().items.some((item) => item.kind === "mark") ?? false,
            ),
          )
          .toBe(true);
        await page.screenshot({ path: `/tmp/hexa-chain-${suffix}.png`, fullPage: true });

        await loadHex(page, size, "ended", true);
        await setTheme(page, scheme);
        const summary = page.getByRole("region", { name: "Game summary", exact: true });
        await expect(summary).toBeVisible();
        await expect(summary).toContainText("Chain complete");
        await expect(summary).toContainText("64");
        await expect(summary).toContainText("32");
        await expect(summary).toContainText("1st");
        await expect(summary).toContainText("2nd");
        await page.screenshot({ path: `/tmp/hexa-end-${suffix}.png`, fullPage: true });
        await expectNoDocumentScrolling(page);
      }
    }
  });
}

test("plays a hex cell and logs its authored name", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loadHex(page, 7, "progress", true);
  const target = page.locator('[data-table-proxy="true"][aria-label="Place counter on D4"]');
  await expect(target).toBeVisible();
  await target.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("log")).toContainText("Player 1 placed Blue counter on D4.");
});

test("hex cells follow arrow neighbours and Shift diagonals by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const project = await loadHex(page, 7, "progress", true);
  const definition = project.zoneDefinitions.find((zone) => zone.id === "board-def");
  if (definition === undefined) throw new Error("Missing fixture board");
  const first = page.locator('[data-table-proxy="true"][aria-label="Place counter on A7"]');
  await expect(first).toBeVisible();
  await first.focus();
  await page.keyboard.press("ArrowRight");
  const rightName = `Place counter on ${cellName(definition, { row: 0, column: 1 })}`;
  await expect(page.locator(`[data-table-proxy="true"][aria-label="${rightName}"]`)).toBeFocused();
  await page.keyboard.press("Shift+ArrowDown");
  const diagonalName = `Place counter on ${cellName(definition, { row: 1, column: 2 })}`;
  await expect(
    page.locator(`[data-table-proxy="true"][aria-label="${diagonalName}"]`),
  ).toBeFocused();
});
