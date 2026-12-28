import { expect, test } from "@playwright/test";

import { clickDesignPiece, clickDesignZone, designScene, loadEditor } from "./helpers.js";

test("selects placed pieces and several zones with the real mouse", async ({ page }) => {
  await loadEditor(page);
  await clickDesignPiece(page, "die");
  const properties = page.getByRole("complementary", { name: "Properties" });
  await expect(properties.getByRole("textbox", { name: "Row", exact: true })).toHaveValue("0");

  await clickDesignZone(page, "stack");
  await expect(properties.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(
    "stack",
  );
  await clickDesignZone(page, "grid", true);
  await expect(properties.getByText("Several zones selected.", { exact: true })).toBeVisible();
  const tree = page.getByRole("navigation", { name: "Design items" });
  await expect(tree.getByRole("button", { name: "stack", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(tree.getByRole("button", { name: "grid", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("selects zones from the tree with the keyboard alone", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  const pool = tree.getByRole("button", { name: "pool", exact: true });
  const stack = tree.getByRole("button", { name: "stack", exact: true });
  await pool.focus();
  await pool.press("Enter");
  await expect(
    page.getByRole("complementary", { name: "Properties" }).getByRole("textbox", {
      name: "Name",
      exact: true,
    }),
  ).toHaveValue("pool");
  await stack.focus();
  await stack.press("Shift+Enter");
  await expect(
    page
      .getByRole("complementary", { name: "Properties" })
      .getByText("Several zones selected.", { exact: true }),
  ).toBeVisible();
});

test("chooses which player's zone copies the Design stage shows", async ({ page }) => {
  await loadEditor(page);
  const select = page.getByRole("combobox", { name: "Zones shown", exact: true });
  await expect(select).toHaveValue("Player 1's zones");
  await select.click();
  await page.getByRole("option", { name: "Player 2's zones", exact: true }).click();
  const scene = await designScene(page);
  expect(scene.items.some((item) => item.kind === "zone" && item.zoneId === "hand::s2")).toBe(true);
  expect(scene.items.some((item) => item.kind === "zone" && item.zoneId === "hand::s1")).toBe(
    false,
  );
});
