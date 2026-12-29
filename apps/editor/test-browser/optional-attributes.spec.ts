import { expect, test } from "@playwright/test";

import { exportProject, properties, selectTree } from "./design-acceptance-helpers.js";
import { loadEditor } from "./helpers.js";

test.use({ reducedMotion: "reduce" });

test("optional columns and empty inspector numbers store null", async ({ page }) => {
  await loadEditor(page);
  await page
    .getByRole("radiogroup", { name: "Design or Play" })
    .getByText("Design", { exact: true })
    .click();
  await page.getByRole("tab", { name: "Pieces", exact: true }).click();
  await page.getByText("Cards (1)", { exact: true }).click();

  await page.getByRole("button", { name: "Actions for Rank", exact: true }).click();
  await page.getByRole("menuitem", { name: "May be empty", exact: true }).click();
  await page.getByRole("button", { name: "Actions for Rank", exact: true }).click();
  await expect(
    page.getByRole("menuitem", { name: "May be empty", exact: true }).locator("svg"),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");

  await selectTree(page, "Card");
  const rank = properties(page).getByRole("textbox", { name: "Rank", exact: true });
  await expect(rank).toBeVisible();
  await rank.fill("3");
  await expect(rank).toHaveValue("3");
  await rank.fill("");

  const project = await exportProject(page);
  const definition = project.componentDefinitions
    .find((piece) => piece.id === "card")
    ?.attributes.find((attribute) => attribute.id === "rank");
  expect(definition?.optional).toBe(true);
  expect(definition?.defaultValue).toBeNull();

  const pieces = page.getByRole("tab", { name: "Pieces", exact: true });
  if ((await pieces.getAttribute("aria-selected")) !== "true") await pieces.click();
  await expect(page.getByRole("gridcell", { name: "Rank, row 1: ", exact: true })).toBeVisible();
});
