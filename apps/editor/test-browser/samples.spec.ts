import { expect, test } from "@playwright/test";

test("loads samples, asks before losing edits, and resets the selections", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173");
  const topBar = page.getByLabel("Editor top bar");
  const project = topBar.getByLabel("Project", { exact: true });
  const items = page.getByRole("navigation", { name: "Design items" });
  await expect(topBar.getByLabel("Seats")).toHaveCount(0);

  await project.selectOption({ label: "Regicide" });
  await expect(topBar.getByRole("heading", { name: "Regicide" })).toBeVisible();
  await expect(topBar.getByLabel("Seats")).toHaveValue("2");

  // Select something that is not the first item, then edit the project name.
  const buttons = items.locator("button[draggable=true]");
  await buttons.nth(3).click();
  await expect(buttons.nth(3)).toHaveAttribute("aria-pressed", "true");
  await items.getByRole("button", { name: "Project", exact: true }).click();
  const name = page.locator("#project-name");
  await name.fill("Edited name");
  await name.blur();
  await expect(topBar.getByRole("heading", { name: "Edited name" })).toBeVisible();

  await project.selectOption({ label: "Tic-tac-toe" });
  const confirmation = page.getByRole("group", { name: "Confirm project load" });
  await expect(confirmation).toContainText("Load Tic-tac-toe?");
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(topBar.getByRole("heading", { name: "Edited name" })).toBeVisible();

  await project.selectOption({ label: "Tic-tac-toe" });
  await confirmation.getByRole("button", { name: "Load project" }).click();
  await expect(topBar.getByRole("heading", { name: "Tic-tac-toe" })).toBeVisible();
  await expect(topBar.getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect(buttons.first()).toHaveAttribute("aria-pressed", "true");

  await project.selectOption({ label: "Regicide" });
  await expect(confirmation).toHaveCount(0);
  await topBar.getByLabel("Seats").selectOption("4");
  await topBar.getByRole("button", { name: "Switch to play" }).click();
  await expect(page.getByText("Player 4").first()).toBeAttached();
  await expect(topBar.getByRole("button", { name: "New game" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
