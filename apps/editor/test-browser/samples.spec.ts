import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";
import {
  loadEditor,
  openDesign,
  openPlay,
  openProjectMenu,
  openSample,
  setPlayers,
} from "./helpers.js";

async function expandFirstFoldedGroup(items: Locator): Promise<void> {
  const expand = items.getByRole("button", { name: /^Expand / }).first();
  if ((await expand.count()) > 0) await expand.click();
}

test("loads samples, asks before losing edits, and resets the selections", async ({ page }) => {
  await loadEditor(page);
  const topBar = page.getByRole("banner", { name: "Editor top bar" });
  const items = page.getByRole("navigation", { name: "Design items" });
  await expect(topBar.getByRole("combobox", { name: "Players" })).toHaveCount(0);

  await openSample(page, "Regicide");
  await expect(
    topBar.getByRole("button", { name: "Project: Regicide", exact: true }),
  ).toBeVisible();
  await openPlay(page);
  await setPlayers(page, 2);
  await openDesign(page);
  await expandFirstFoldedGroup(items);

  const buttons = items.locator("button[draggable=true]");
  await buttons.nth(3).click();
  await expect(buttons.nth(3)).toHaveAttribute("aria-pressed", "true");
  await items.getByRole("button", { name: "Project", exact: true }).click();
  const name = page.locator("#project-name");
  await name.fill("Edited name");
  await name.blur();
  await expect(
    topBar.getByRole("button", { name: "Project: Edited name", exact: true }),
  ).toBeVisible();

  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "Tic-tac-toe", exact: true }).click();
  let confirmation = page.getByRole("dialog", { name: "Discard your changes?" });
  await expect(confirmation).toContainText("Edited name");
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(
    topBar.getByRole("button", { name: "Project: Edited name", exact: true }),
  ).toBeVisible();

  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "Tic-tac-toe", exact: true }).click();
  confirmation = page.getByRole("dialog", { name: "Discard your changes?" });
  await confirmation.getByRole("button", { name: "Discard and open" }).click();
  await expect(
    topBar.getByRole("button", { name: "Project: Tic-tac-toe", exact: true }),
  ).toBeVisible();
  await expect(topBar.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  await expandFirstFoldedGroup(items);
  await expect(buttons.first()).toHaveAttribute("aria-pressed", "true");

  await openSample(page, "Regicide");
  await openPlay(page);
  await setPlayers(page, 4);
  await expect(page.getByText("Player 4").first()).toBeAttached();
  await expect(topBar.getByRole("button", { name: "New game", exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
