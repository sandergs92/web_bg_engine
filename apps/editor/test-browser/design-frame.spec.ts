import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";

import { loadEditor } from "./helpers.js";

async function openRowMenu(tree: Locator, name: string): Promise<void> {
  const row = tree.getByRole("button", { name, exact: true });
  await row.hover();
  await tree.getByRole("button", { name: `Actions for ${name}`, exact: true }).click();
}

test("adds, renames, duplicates, immediately deletes and undoes a tree piece", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "Token", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Table", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await page.getByRole("button", { name: "Add piece", exact: true }).click();
  await page.getByRole("menuitem", { name: "Token", exact: true }).click();
  await expect(tree.getByRole("button", { name: "Token 2", exact: true })).toBeVisible();

  await openRowMenu(tree, "Token 2");
  await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
  const rename = page.getByRole("textbox", { name: "Rename Token 2", exact: true });
  await rename.fill("Browser token");
  await rename.press("Enter");
  await expect(tree.getByRole("button", { name: "Browser token", exact: true })).toBeVisible();

  await openRowMenu(tree, "Browser token");
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await expect(tree.getByRole("button", { name: "Browser token copy", exact: true })).toBeVisible();

  await openRowMenu(tree, "Browser token copy");
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await expect(tree.getByRole("button", { name: "Browser token copy", exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.keyboard.press("Control+z");
  await expect(tree.getByRole("button", { name: "Browser token copy", exact: true })).toBeVisible();
});

test("shift selects two pieces without leaving Table", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "Card", exact: true }).click();
  await tree.getByRole("button", { name: "Token", exact: true }).click({ modifiers: ["Shift"] });
  await expect(page.getByRole("tab", { name: "Table", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByText("2 pieces", { exact: true })).toBeVisible();
});

test("keeps the last selection and opens Pieces from Card faces", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await tree.getByRole("button", { name: "Token", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Pieces", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await tree.getByRole("button", { name: "stack", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Table", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByRole("tab", { name: "Pieces", exact: true }).click();
  await expect(tree.getByRole("button", { name: "Token", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("commits rename on blur and cancels only with Escape", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await openRowMenu(tree, "Token");
  await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
  const rename = page.getByRole("textbox", { name: "Rename Token", exact: true });
  await rename.fill("Blur token");
  await page.getByRole("textbox", { name: "Search", exact: true }).click();
  await expect(tree.getByRole("button", { name: "Blur token", exact: true })).toBeVisible();

  await openRowMenu(tree, "Blur token");
  await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
  const again = page.getByRole("textbox", { name: "Rename Blur token", exact: true });
  await again.fill("");
  await again.press("Enter");
  await expect(tree.getByText("The name cannot be empty.", { exact: true })).toBeVisible();
  await again.fill("Discard me");
  await again.press("Escape");
  await expect(tree.getByRole("button", { name: "Blur token", exact: true })).toBeVisible();
  await expect(tree.getByRole("button", { name: "Discard me", exact: true })).toHaveCount(0);
});

test("keeps an unfolded group header and folds it with arrow keys", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await openRowMenu(tree, "Card");
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  const group = tree.getByRole("button", {
    name: "Standard card, 2 cards",
    exact: true,
  });
  await expect(group).toBeVisible();
  await tree.getByRole("button", { name: /Expand Standard card, 2 cards/ }).click();
  await expect(group).toBeVisible();
  await expect(tree.getByRole("button", { name: "Piece copy", exact: true })).toHaveAttribute(
    "data-depth",
    "1",
  );

  await group.focus();
  await group.press("ArrowLeft");
  await expect(tree.getByRole("button", { name: "Piece copy", exact: true })).toHaveCount(0);
  await expect(group).toBeVisible();
  await group.press("ArrowRight");
  await expect(tree.getByRole("button", { name: "Piece copy", exact: true })).toBeVisible();
  await expect(group).toBeVisible();
});

test("asks before deleting something in use", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await openRowMenu(tree, "Standard card");
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Standard card?" });
  await expect(dialog).toContainText("Used by");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(tree.getByRole("button", { name: "Standard card", exact: true })).toBeVisible();
});

test("the Delete key removes the focused row and nothing else", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  for (let count = 0; count < 2; count += 1) {
    await page.getByRole("button", { name: "Add piece", exact: true }).click();
    await page.getByRole("menuitem", { name: "Token", exact: true }).click();
  }
  await expect(tree.getByRole("button", { name: "Token 3", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await tree.getByRole("button", { name: "Token 2", exact: true }).focus();
  await page.keyboard.press("Delete");
  await expect(tree.getByRole("button", { name: "Token 2", exact: true })).toHaveCount(0);
  await expect(tree.getByRole("button", { name: "Token 3", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("undo and redo take the chosen table layout along", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  const first = tree.getByRole("button", { name: "Default layout", exact: true });
  const second = tree.getByRole("button", { name: "Layout 2", exact: true });
  await page.getByRole("button", { name: "Add table layout", exact: true }).click();
  await page.getByRole("menuitem", { name: "Empty layout", exact: true }).click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+z");
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+Shift+z");
  await expect(second).toHaveAttribute("aria-pressed", "true");
});
