import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Expression, Project } from "@web-bg/engine";
import { createDiceProject } from "../test/fixtures/diceProject.js";
import { expectNoDocumentScrolling, importProject, loadEditor, openPlay } from "./helpers.js";

test.setTimeout(120_000);

function addSelectionAction(
  project: Project,
  id: string,
  label: string,
  selectLabel: string,
  of: Expression,
  initial: string[],
  minimum = 1,
): Project {
  const next = structuredClone(project);
  next.coreActions.push({
    id,
    name: label,
    condition: { kind: "literal", value: true },
    cost: { kind: "literal", value: null },
    effectTemplateId: "roll-others-effect",
    sourceId: "source-rulebook",
    moves: [
      {
        type: `custom.${id}`,
        label,
        payload: {},
        select: {
          field: "dice",
          of,
          minimum: { kind: "literal", value: minimum },
          maximum: { kind: "literal", value: 5 },
          initial: { kind: "literal", value: initial },
          label: selectLabel,
        },
      },
    ],
    budgetExempt: true,
  });
  return next;
}

async function dismissNewProject(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "New project" });
  if ((await dialog.count()) === 0) return;
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .click({ force: true, timeout: 1000 })
    .catch(() => undefined);
  await expect(dialog).toHaveCount(0);
}

async function loadDice(page: Page, project: Project = createDiceProject()): Promise<void> {
  await loadEditor(page, { fixture: false });
  await importProject(page, project, { hook: true });
  await expect(
    page.getByRole("button", { name: "Project: Dice fixture", exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(100);
  await dismissNewProject(page);
  await openPlay(page);
  await dismissNewProject(page);
  await expect(page.getByRole("checkbox").first()).toBeVisible();
}

async function setTheme(page: Page, scheme: "light" | "dark"): Promise<void> {
  const label = scheme === "dark" ? "Dark" : "Light";
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
  await expect(page.getByRole("button", { name: `Theme: ${label}`, exact: true })).toBeVisible();
}

async function roll(page: Page, label: "Roll" | "Roll the others"): Promise<void> {
  await page
    .getByRole("region", { name: "Actions", exact: true })
    .getByRole("button", { name: label, exact: true })
    .click();
}

async function piecePoint(page: Page, id: string): Promise<{ x: number; y: number }> {
  const point = await page.evaluate((componentId) => {
    const getScene = window.__tableScene;
    if (getScene === undefined) return null;
    const item = getScene().items.find(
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
  if (point === null) throw new Error(`Missing visible piece ${id}.`);
  return point;
}

test("captures dice before, after and in the log at both sizes and themes", async ({ page }) => {
  for (const width of [1440, 1024]) {
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await loadDice(page);
      await setTheme(page, scheme);
      const suffix = `${width}-${scheme}`;
      await page.screenshot({ path: `/tmp/dice-before-${suffix}.png`, fullPage: true });
      await roll(page, "Roll");
      await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(2);
      await page.screenshot({ path: `/tmp/dice-after-${suffix}.png`, fullPage: true });
      await roll(page, "Roll the others");
      await expect(page.getByRole("log")).toContainText("Player 1 rolled");
      await page.screenshot({ path: `/tmp/dice-log-${suffix}.png`, fullPage: true });
      await expectNoDocumentScrolling(page);
    }
  }
});

test("choices work by keyboard and pointer during a roll, and dice have tooltips", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await loadDice(page);
  const first = page.getByRole("checkbox", { name: "Roll: Die 1", exact: true });
  const third = page.getByRole("checkbox", { name: "Roll: Die 3", exact: true });
  const button = page.getByRole("button", { name: "Roll the others", exact: true });
  await first.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("region", { name: "Actions", exact: true })).toContainText(
    "Roll: 1 of 5 chosen.",
  );
  await expect(first).toHaveAttribute("aria-checked", "false");
  await expect(button).toBeDisabled();
  await third.focus();
  await page.keyboard.press("Space");
  await expect(third).toHaveAttribute("aria-checked", "true");
  await expect(button).toBeEnabled();
  const seats = page.getByLabel("Players");
  await seats.getByRole("button").nth(1).click();
  await seats.getByRole("button").nth(0).click();
  await expect(third).toHaveAttribute("aria-checked", "true");
  await roll(page, "Roll");
  const log = page.getByRole("log");
  await expect(log).not.toContainText("Player 1 rolled");
  const firstPoint = await piecePoint(page, "die-1");
  await page.mouse.move(firstPoint.x, firstPoint.y);
  await page.waitForTimeout(450);
  await expect(page.getByRole("tooltip")).toHaveText("Die 1");
  const point = await piecePoint(page, "die-5");
  await page.mouse.click(point.x, point.y);
  await expect(page.getByRole("checkbox", { name: "Roll: Die 5", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(log).toContainText("Player 1 rolled");
  await page.waitForTimeout(700);
  await expect(log).toContainText("Player 1 rolled");
  await page.mouse.move(point.x, point.y);
  await expect(page.getByRole("tooltip")).toHaveText(/^Die 5: [1-6]$/);
  await roll(page, "Roll the others");
  await expect(page.getByRole("log")).toContainText("Player 1 rolled");
  await expectNoDocumentScrolling(page);
});

test("reduced motion shows the roll result without waiting", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loadDice(page);
  await roll(page, "Roll");
  await expect(page.getByRole("log")).toContainText("Player 1 rolled");
});

test("keeps unsent choices with their viewer in no-phase games", async ({ page }) => {
  await loadDice(page);
  const first = page.getByRole("checkbox", { name: "Roll: Die 1", exact: true });
  const button = page.getByRole("button", { name: "Roll the others", exact: true });
  await first.focus();
  await page.keyboard.press("Space");
  await expect(first).toHaveAttribute("aria-checked", "false");
  await expect(button).toBeDisabled();
  const seats = page.getByLabel("Players");
  await seats.getByRole("button").nth(1).click();
  await expect(first).toHaveAttribute("aria-checked", "true");
  await expect(button).toBeEnabled();
  await seats.getByRole("button").nth(0).click();
  await expect(first).toHaveAttribute("aria-checked", "false");
  await expect(button).toBeDisabled();
});

test("activates one overlapping selection move at a time", async ({ page }) => {
  const project = addSelectionAction(
    createDiceProject(),
    "roll-again",
    "Roll again",
    "Again",
    { kind: "components", zoneId: { kind: "literal", value: "dice" } },
    ["die-3"],
  );
  await loadDice(page, project);
  const firstButton = page.getByRole("button", { name: "Roll the others", exact: true });
  const secondButton = page.getByRole("button", { name: "Roll again", exact: true });
  await expect(firstButton).toHaveAttribute("aria-pressed", "true");
  await expect(secondButton).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("checkbox", { name: "Roll: Die 1", exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Again: Die 1", exact: true })).toHaveCount(0);
  await secondButton.click();
  await expect(secondButton).toHaveAttribute("aria-pressed", "true");
  await expect(firstButton).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("checkbox", { name: "Again: Die 1", exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Roll: Die 1", exact: true })).toHaveCount(0);
  const againFirst = page.getByRole("checkbox", { name: "Again: Die 1", exact: true });
  await againFirst.focus();
  await page.keyboard.press("Space");
  await expect(againFirst).toHaveAttribute("aria-checked", "true");
  await secondButton.click();
  await expect(page.getByRole("log")).toContainText("Player 1 rolled");
});

test("keeps non-overlapping selection moves side by side", async ({ page }) => {
  const project = createDiceProject();
  const firstSelect = project.coreActions.find((action) => action.id === "roll-others")!.moves[0]!
    .select!;
  firstSelect.of = { kind: "literal", value: ["die-1", "die-2"] };
  const next = addSelectionAction(
    project,
    "roll-again",
    "Roll again",
    "Again",
    { kind: "literal", value: ["die-3", "die-4"] },
    ["die-3"],
  );
  await loadDice(page, next);
  await expect(page.getByRole("checkbox", { name: "Roll: Die 1", exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Again: Die 3", exact: true })).toBeVisible();
  expect(
    await page
      .getByRole("button", { name: "Roll the others", exact: true })
      .getAttribute("aria-pressed"),
  ).toBeNull();
  expect(
    await page
      .getByRole("button", { name: "Roll again", exact: true })
      .getAttribute("aria-pressed"),
  ).toBeNull();
});

test("holds prompt text until the roll motion ends", async ({ page }) => {
  const project = createDiceProject();
  const template = project.effectTemplates.find((candidate) => candidate.id === "roll-all-effect")!;
  const rollEffect = template.compiled;
  template.compiled = {
    kind: "sequence",
    nodes: [
      rollEffect,
      {
        kind: "prompt",
        seatId: { kind: "literal", value: "s1" },
        prompt: "Choose an option",
        required: true,
        options: [{ type: "custom.answer", payload: {} }],
      },
    ],
  };
  await loadDice(page, project);
  await roll(page, "Roll");
  const actions = page.getByRole("region", { name: "Actions", exact: true });
  await expect(actions).not.toContainText("Choose an option");
  await page.waitForTimeout(750);
  await expect(actions).toContainText("Choose an option");
});

test("numbers prompt dice using only the redacted visible pieces", async ({ page }) => {
  const project = createDiceProject();
  project.zoneDefinitions.push({
    id: "secret-def",
    name: "Secret",
    type: "stack",
    shape: { kind: "rectangle", x: 20, y: 350, width: 100, height: 40 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "hidden-from-all",
    owner: null,
    adjacency: [],
  });
  const layout = project.layouts[0]!;
  layout.zones.push({
    id: "secret",
    definitionId: "secret-def",
    seatId: null,
    componentIds: ["secret-die"],
  });
  layout.components.unshift({
    ...layout.components[0]!,
    id: "secret-die",
    zoneId: "secret",
    cell: null,
    position: 0,
  });
  project.effectTemplates.push({
    id: "ask-effect",
    name: "Ask",
    textPattern: "",
    parameters: {},
    workspace: {},
    compiled: {
      kind: "prompt",
      seatId: { kind: "literal", value: "s1" },
      prompt: "Choose an option",
      required: true,
      options: [{ type: "custom.answer", payload: {} }],
    },
    sourceId: "source-rulebook",
  });
  project.coreActions.push({
    id: "ask",
    name: "Ask",
    condition: { kind: "literal", value: true },
    cost: { kind: "literal", value: null },
    effectTemplateId: "ask-effect",
    sourceId: "source-rulebook",
    moves: [{ type: "custom.ask", label: "Ask", payload: {} }],
    budgetExempt: true,
  });
  await loadDice(page, project);
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const point = await piecePoint(page, "die-1");
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(450);
  await expect(page.getByRole("tooltip")).toHaveText("Die 1");
});
