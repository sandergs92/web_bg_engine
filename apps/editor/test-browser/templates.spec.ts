import { expect, test } from "@playwright/test";

import { exportProject } from "./design-acceptance-helpers.js";
import { loadEditor, openProjectMenu } from "./helpers.js";

test("the first visit opens the template dialog over an empty table", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173");
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Project: Empty table", exact: true }),
  ).toBeVisible();
  const drawings = dialog.locator("[data-template-drawing='true']");
  await expect(drawings).toHaveCount(3);
  const sampleDrawings = dialog.locator("[data-sample-drawing='true']");
  await expect(sampleDrawings).toHaveCount(5);
  for (const drawing of [...(await drawings.all()), ...(await sampleDrawings.all())]) {
    const bounds = await drawing.boundingBox();
    expect(bounds?.width).toBe(240);
  }
  const title = dialog.getByText("New project", { exact: true });
  await expect(title).toBeVisible();
  await expect(title).toHaveCSS("font-weight", "700");
  await expect(dialog.getByRole("button", { name: "Tic-tac-toe", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Regicide", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Yacht dice", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Hex", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Dice town", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Project: Empty table", exact: true }),
  ).toBeVisible();
});

test("opening a template assigns a fresh project ID", async ({ page }) => {
  await loadEditor(page);
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "New project…", exact: true }).click();
  await page
    .getByRole("dialog", { name: "New project", exact: true })
    .getByRole("button", { name: "Empty table", exact: true })
    .click();
  const first = await exportProject(page);
  expect(first.id).toMatch(/^project-[a-z0-9]{8}$/);

  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "New project…", exact: true }).click();
  await page
    .getByRole("dialog", { name: "New project", exact: true })
    .getByRole("button", { name: "Empty table", exact: true })
    .click();
  const second = await exportProject(page);
  expect(second.id).toMatch(/^project-[a-z0-9]{8}$/);
  expect(second.id).not.toBe(first.id);
});

test("the project menu offers templates and warns with Export before replacing edits", async ({
  page,
}) => {
  await loadEditor(page);
  await page.getByRole("button", { name: "Project", exact: true }).click();
  await page.locator("#project-name").fill("Edited deck");
  await page.locator("#project-name").blur();
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "New project…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByRole("button", { name: "Board game", exact: true }).click();
  const warning = page.getByRole("dialog", { name: "Discard your changes?" });
  await expect(warning).toContainText("Edited deck");
  await expect(warning.getByRole("button", { name: "Export", exact: true })).toBeVisible();
  await warning.getByRole("button", { name: "Keep editing", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Project: Edited deck", exact: true }),
  ).toBeVisible();
});
