import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Expression, Project } from "@web-bg/engine";
import { createDiceProject } from "../test/fixtures/diceProject.js";
import { expectNoDocumentScrolling, loadEditor, openPlay, setPlayers } from "./helpers.js";

test.setTimeout(240_000);

async function dismissNewProject(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "New project" });
  const visible = await dialog.waitFor({ state: "visible", timeout: 750 }).then(
    () => true,
    () => false,
  );
  if (!visible) return;
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .click({ force: true, timeout: 1000 })
    .catch(() => undefined);
  await expect(dialog).toHaveCount(0);
}

async function setTheme(page: Page, scheme: "light" | "dark"): Promise<void> {
  const label = scheme === "dark" ? "Dark" : "Light";
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
  await expect(page.getByRole("button", { name: `Theme: ${label}`, exact: true })).toBeVisible();
}

function sheetProject(players: number): Project {
  const project = createDiceProject();
  if (players === 4) project.seatRange = { minimum: 2, maximum: 4 };
  return project;
}

async function loadSheet(page: Page, players: number, project?: Project): Promise<void> {
  await loadEditor(page, { fixture: false });
  await page.waitForFunction(() => typeof window.__openTestProject === "function");
  await page.evaluate(
    async (project) => {
      await window.__openTestProject!(project);
    },
    project ?? sheetProject(players),
  );
  await expect(
    page.getByRole("button", { name: "Project: Dice fixture", exact: true }),
  ).toBeVisible();
  await dismissNewProject(page);
  await openPlay(page);
  await dismissNewProject(page);
  if (players === 4) await setPlayers(page, 4);
  await page.waitForFunction(() =>
    window.__tableScene?.().items.some((item) => item.kind === "sheetCell"),
  );
}

async function cellPoint(page: Page, row: string, seat: string): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(
    ({ rowId, seatId }) => {
      const item = window
        .__tableScene?.()
        .items.find(
          (candidate) =>
            candidate.kind === "sheetCell" &&
            candidate.rowId === rowId &&
            candidate.seatId === seatId,
        );
      const canvas = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Game table"]');
      if (item?.kind !== "sheetCell" || canvas === null) return null;
      const bounds = canvas.getBoundingClientRect();
      return {
        x: bounds.x + item.box.x + item.box.width / 2,
        y: bounds.y + item.box.y + item.box.height / 2,
      };
    },
    { rowId: row, seatId: seat },
  );
  if (point === null) throw new Error(`Missing sheet cell ${row}/${seat}`);
  return point;
}

async function piecePoint(page: Page, id: string): Promise<{ x: number; y: number }> {
  const point = await page.evaluate((componentId) => {
    const item = window
      .__tableScene?.()
      .items.find(
        (candidate) => candidate.kind === "piece" && candidate.piece.componentId === componentId,
      );
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Game table"]');
    if (item?.kind !== "piece" || canvas === null) return null;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: bounds.x + item.box.x + item.box.width / 2,
      y: bounds.y + item.box.y + item.box.height / 2,
    };
  }, id);
  if (point === null) throw new Error(`Missing piece ${id}`);
  return point;
}

async function clickCell(page: Page, row: string, seat: string): Promise<void> {
  const point = await cellPoint(page, row, seat);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(40);
}

test("captures preview and filled sheets at both sizes, themes and player counts", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [1440, 1024]) {
    for (const scheme of ["light", "dark"] as const) {
      for (const players of [2, 4]) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
        await loadSheet(page, players);
        await setTheme(page, scheme);
        const suffix = `${width}-${scheme}-${players}`;
        await page.screenshot({ path: `/tmp/sheet-preview-${suffix}.png`, fullPage: true });
        for (let index = 0; index < players; index += 1) {
          if (index > 0) await page.getByLabel("Players").getByRole("button").nth(index).click();
          for (const row of ["ones", "twos", "fours", "sixes"]) {
            await clickCell(page, row, `s${index + 1}`);
          }
        }
        await page.waitForTimeout(100);
        await page.screenshot({ path: `/tmp/sheet-filled-${suffix}.png`, fullPage: true });
        await expect(page.getByRole("button", { name: "Score Fours", exact: true })).toHaveCount(0);
        await expectNoDocumentScrolling(page);
      }
    }
  }
});

test("reaches a sheet action by keyboard and plays it without a duplicate button", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loadSheet(page, 2);
  const action = page.getByRole("button", { name: "Fours: 4, choose", exact: true });
  await expect(action).toBeVisible();
  await action.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() =>
    window
      .__tableScene?.()
      .items.some(
        (item) =>
          item.kind === "sheetCell" &&
          item.rowId === "fours" &&
          item.seatId === "s1" &&
          item.text === "4" &&
          !item.preview,
      ),
  );
  await expect(page.getByRole("button", { name: "Score Fours", exact: true })).toHaveCount(0);
});

function rollValueProject(): Project {
  const project = sheetProject(2);
  const condition: Expression = {
    kind: "neq",
    args: [
      { kind: "componentState", componentId: { kind: "literal", value: "die-1" } },
      { kind: "literal", value: null },
    ],
  };
  project.derivedValues.push({
    id: "roll-value",
    name: "Roll value",
    formula: {
      kind: "if",
      condition,
      then: { kind: "literal", value: 1 },
      else: { kind: "literal", value: 0 },
    },
    sourceId: "source-rulebook",
    perSeat: true,
  });
  project.sheets![0]!.rows.push({
    id: "roll-value",
    kind: "line",
    label: "Roll value",
    valueId: "roll-value",
    actionId: "score-fours",
  });
  return project;
}

test("freezes sheet values and accessible names during dice motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await loadSheet(page, 2, rollValueProject());
  await expect(
    page.getByRole("button", { name: "Roll value: 0, choose", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("region", { name: "Actions", exact: true })
    .getByRole("button", { name: "Roll", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Roll value: 0, choose", exact: true }),
  ).toBeVisible();
  const during = await page.evaluate(() =>
    window
      .__tableScene?.()
      .items.find(
        (item) => item.kind === "sheetCell" && item.rowId === "roll-value" && item.seatId === "s1",
      ),
  );
  expect(during?.kind === "sheetCell" ? during.text : null).toBe("0");
  await page.waitForTimeout(750);
  await expect(
    page.getByRole("button", { name: "Roll value: 1, choose", exact: true }),
  ).toBeVisible();
});

function selectionSheetProject(): Project {
  const project = sheetProject(2);
  project.sheets![0]!.rows.push({
    id: "roll-selection",
    kind: "line",
    label: "Roll selection",
    valueId: "ones",
    actionId: "roll-others",
  });
  return project;
}

test("uses the current sheet selection and keeps an invalid choice button", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loadSheet(page, 2, selectionSheetProject());
  const button = page.getByRole("button", { name: "Roll the others", exact: true });
  await expect(button).toHaveCount(0);
  const first = page.getByRole("checkbox", { name: "Roll: Die 1", exact: true });
  await first.focus();
  await page.keyboard.press("Space");
  await expect(button).toBeVisible();
  await expect(button).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Roll selection, choose", exact: true }),
  ).toHaveCount(0);
  const third = page.getByRole("checkbox", { name: "Roll: Die 3", exact: true });
  await third.focus();
  await page.keyboard.press("Space");
  await expect(button).toHaveCount(0);
  const action = page.getByRole("button", { name: "Roll selection, choose", exact: true });
  await expect(action).toBeVisible();
  const point = await cellPoint(page, "roll-selection", "s1");
  await page.mouse.click(point.x, point.y);
  const firstPoint = await piecePoint(page, "die-1");
  await page.mouse.move(firstPoint.x, firstPoint.y);
  await page.waitForTimeout(450);
  await expect(page.getByRole("tooltip")).toHaveText("Die 1");
  const thirdPoint = await piecePoint(page, "die-3");
  await page.mouse.move(thirdPoint.x, thirdPoint.y);
  await expect(page.getByRole("tooltip")).toHaveText(/^Die 3: [1-6]$/);
});

test("keeps a sheet action button when its row is too short", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const project = sheetProject(2);
  project.sheets![0]!.shape.height = 10;
  await loadSheet(page, 2, project);
  await expect(page.getByRole("button", { name: "Score Fours", exact: true })).toBeVisible();
});

test("keeps a sheet action button after its cell leaves the canvas", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loadSheet(page, 2);
  for (let index = 0; index < 10; index += 1) {
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  }
  await expect(page.getByRole("button", { name: "Score Fours", exact: true })).toBeVisible();
});
