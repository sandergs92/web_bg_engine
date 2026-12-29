import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";

import { loadEditor, openProjectMenu } from "./helpers.js";

export function properties(page: Page): Locator {
  return page.getByRole("complementary", { name: "Properties" });
}

export function tree(page: Page): Locator {
  return page.getByRole("navigation", { name: "Design items" });
}

export async function loadEmptyTable(page: Page): Promise<void> {
  page.setDefaultTimeout(15_000);
  await loadEditor(page, { fixture: false });
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await dialog.getByRole("button", { name: "Empty table", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Project: Empty table", exact: true }),
  ).toBeVisible();
}

export async function selectTree(page: Page, name: string): Promise<void> {
  await tree(page).getByRole("button", { name, exact: true }).click();
}

export async function fill(page: Page, label: string, value: string | number): Promise<void> {
  const field = properties(page).getByRole("textbox", { name: label, exact: true }).first();
  await field.fill(String(value));
  await field.blur();
}

export async function choose(page: Page, label: string, value: string, index = 0): Promise<void> {
  const field = properties(page).getByRole("combobox", { name: label, exact: true }).nth(index);
  await field.click();
  await page.getByRole("option", { name: value, exact: true }).click();
  await expect(field).toHaveValue(value);
}

export async function chooseRadio(page: Page, label: string, value: string): Promise<void> {
  const group = properties(page).getByRole("radiogroup", { name: label, exact: true });
  await group.getByText(value, { exact: true }).click();
  const field = group.getByRole("radio", { name: value, exact: true });
  await expect(field).toBeChecked();
}

export async function setSwitch(page: Page, label: string, checked: boolean): Promise<void> {
  const field = properties(page).getByRole("switch", { name: label, exact: true });
  if ((await field.isChecked()) !== checked) await field.click();
  if (checked) await expect(field).toBeChecked();
  else await expect(field).not.toBeChecked();
}

export async function choosePicture(page: Page, label: string): Promise<void> {
  await properties(page).getByRole("button", { name: label, exact: true }).first().click();
}

export async function addZone(page: Page, kind: string, name: string): Promise<void> {
  await tree(page).getByRole("button", { name: "Add zone", exact: true }).click();
  await page.getByRole("menuitem", { name: kind, exact: true }).click();
  await fill(page, "Name", name);
}

export async function addPiece(page: Page, kind: string, name: string): Promise<void> {
  await tree(page).getByRole("button", { name: "Add piece", exact: true }).click();
  await page.getByRole("menuitem", { name: kind, exact: true }).click();
  await fill(page, "Name", name);
}

export async function addCardFace(page: Page, name: string): Promise<void> {
  await tree(page).getByRole("button", { name: "Add card face", exact: true }).click();
  await page.getByRole("menuitem", { name: "Card face", exact: true }).click();
  await fill(page, "Name", name);
}

export async function exportProject(page: Page): Promise<Project> {
  await openProjectMenu(page);
  const downloaded = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export", exact: true }).click();
  const download = await downloaded;
  const path = await download.path();
  if (path === null) throw new Error("The exported project has no download path.");
  return JSON.parse(readFileSync(path, "utf8")) as Project;
}

export async function importProject(page: Page, project: Project): Promise<void> {
  await openProjectMenu(page);
  await page.locator('input[accept=".json"]').setInputFiles({
    name: `${project.name}.json`,
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await page.waitForTimeout(100);
  const discard = page.getByRole("dialog", { name: "Discard your changes?", exact: true });
  if ((await discard.count()) > 0) {
    await discard.getByRole("button", { name: "Discard and open", exact: true }).click();
  }
  await expect(
    page.getByRole("button", { name: `Project: ${project.name}`, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("dialog", { name: "New project", exact: true })).toHaveCount(0);
}

export async function setTheme(page: Page, scheme: "light" | "dark"): Promise<void> {
  const label = scheme === "dark" ? "Dark" : "Light";
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
  await expect(page.getByRole("button", { name: `Theme: ${label}`, exact: true })).toBeVisible();
}

export async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

export async function expectNoForbiddenPanels(page: Page): Promise<void> {
  const advanced = page.getByRole("button", { name: "Advanced", exact: true });
  for (const control of await advanced.all()) {
    expect(await control.getAttribute("aria-expanded")).not.toBe("true");
  }
  await expect(page.getByRole("dialog", { name: "Debug", exact: true })).toHaveCount(0);
  await expect(page.getByText("See everything", { exact: true })).toHaveCount(0);
}
