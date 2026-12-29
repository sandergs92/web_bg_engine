import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";

import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import { loadEditor, openPlay, startDeal } from "./helpers.js";

async function importProject(page: Page, project: Project): Promise<void> {
  await page.evaluate(async (next) => {
    await window.__openTestProject!(next);
  }, project);
  await expect(
    page.getByRole("button", { name: "Project: Two layouts", exact: true }),
  ).toBeVisible();
}

test("Layout selects the chosen table and Play keeps the deal number", async ({ page }) => {
  await loadEditor(page);
  await expect(page.getByRole("combobox", { name: "Layout", exact: true })).toHaveCount(0);
  const project = createDefaultProject();
  project.name = "Two layouts";
  const second = structuredClone(project.layouts[0]!);
  second.id = "layout-two";
  second.name = "Second layout";
  project.layouts.push(second);
  await importProject(page, project);

  const layout = page.getByRole("combobox", { name: "Layout", exact: true });
  await expect(layout).toHaveValue("Default layout");
  await layout.click();
  await page.getByRole("option", { name: "Second layout", exact: true }).click();
  await expect(layout).toHaveValue("Second layout");

  await openPlay(page);
  await startDeal(page, 42);
  const pickup = page.getByRole("button", { name: "Pick up Token", exact: true }).first();
  await pickup.focus();
  await page.keyboard.press("Enter");
  const target = page.getByRole("button", { name: "Move Token to stack", exact: true });
  await target.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();

  await layout.click();
  await page.getByRole("option", { name: "Default layout", exact: true }).click();
  await expect(layout).toHaveValue("Default layout");
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Debug", exact: true }).click();
  await page.getByRole("switch", { name: "See everything", exact: true }).check();
  await expect(page.getByText("Deal number: 42", { exact: true })).toBeVisible();
});
