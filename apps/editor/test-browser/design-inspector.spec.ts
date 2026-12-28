import { expect, test } from "@playwright/test";
import { initializeGame } from "@web-bg/engine";

import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import { componentFrame } from "../src/tableGeometry.js";
import { canvasGeometry, center, clickCanvasPoint, loadEditor, openSample } from "./helpers.js";

async function selectTree(page: Parameters<typeof loadEditor>[0], name: string): Promise<void> {
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name, exact: true })
    .click();
}

test("zone edits reach the canvas and undo one step at a time", async ({ page }) => {
  await loadEditor(page);
  await selectTree(page, "stack");
  const properties = page.getByRole("complementary", { name: "Properties" });
  const canvas = page.locator("canvas").first();
  const before = await canvas.screenshot();
  const name = properties.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("Renamed stack");
  await name.blur();
  await expect(
    page.getByRole("navigation", { name: "Design items" }).getByRole("button", {
      name: "Renamed stack",
      exact: true,
    }),
  ).toBeVisible();
  expect((await canvas.screenshot()).equals(before)).toBe(false);

  await page.keyboard.press("Control+z");
  await expect(name).toHaveValue("stack");
  await expect(
    page.getByRole("navigation", { name: "Design items" }).getByRole("button", {
      name: "stack",
      exact: true,
    }),
  ).toBeVisible();

  await properties.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(properties.getByRole("textbox", { name: "Rows", exact: true })).toBeVisible();
  const width = properties.getByRole("textbox", { name: "Width", exact: true });
  await width.fill("250");
  await width.blur();
  await expect(width).toHaveValue("250");
  await page.keyboard.press("Control+z");
  await expect(width).toHaveValue("100");
});

test("a wrong number keeps its draft and leaves the project alone", async ({ page }) => {
  await loadEditor(page);
  await selectTree(page, "stack");
  const properties = page.getByRole("complementary", { name: "Properties" });
  const canvas = page.locator("canvas").first();
  const before = await canvas.screenshot();
  const width = properties.getByRole("textbox", { name: "Width", exact: true });
  await width.fill("not a number");
  await expect(width).toHaveValue("not a number");
  await expect(properties.getByText("Enter a valid number.", { exact: true })).toBeVisible();
  await width.blur();
  expect((await canvas.screenshot()).equals(before)).toBe(true);
  await selectTree(page, "pool");
  await selectTree(page, "stack");
  await expect(
    page.getByRole("complementary", { name: "Properties" }).getByRole("textbox", {
      name: "Width",
      exact: true,
    }),
  ).toHaveValue("100");
});

test("a placed piece links to its definition and shows its cell", async ({ page }) => {
  await loadEditor(page);
  const design = await canvasGeometry(page);
  const project = createDefaultProject();
  const state = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(), 42).state;
  await clickCanvasPoint(page, design, center(componentFrame(state, "die", design.viewport)));
  const properties = page.getByRole("complementary", { name: "Properties" });
  await expect(properties.getByRole("button", { name: "Die", exact: true })).toBeVisible();
  await expect(properties.getByRole("textbox", { name: "Row", exact: true })).toHaveValue("0");
  await clickCanvasPoint(page, design, center(componentFrame(state, "card", design.viewport)));
  const rank = properties.getByRole("textbox", { name: "Rank", exact: true });
  await rank.fill("9");
  await rank.blur();
  await expect(rank).toHaveValue("9");
  await properties.getByRole("button", { name: "Card", exact: true }).click();
  await expect(properties.getByText("Look", { exact: true })).toBeVisible();
});

test("several pieces show Mixed and apply a name to all of them", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  await tree.getByRole("button", { name: "Card", exact: true }).click();
  await tree.getByRole("button", { name: "Token", exact: true }).click({ modifiers: ["Shift"] });
  const properties = page.getByRole("complementary", { name: "Properties" });
  const name = properties.getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toHaveValue("");
  await expect(name).toHaveAttribute("placeholder", "Mixed");
  await name.fill("Shared name");
  await name.blur();
  await expect(name).toHaveValue("Shared name");
  await tree.getByRole("button", { name: "Shared name", exact: true }).first().click();
  await expect(properties.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(
    "Shared name",
  );
});

test("a new card can be given a face, paper and symbols", async ({ page }) => {
  await loadEditor(page);
  await page.getByRole("button", { name: "Add piece", exact: true }).click();
  await page.getByRole("menuitem", { name: "Card", exact: true }).click();
  const properties = page.getByRole("complementary", { name: "Properties" });
  const face = properties.getByRole("combobox", { name: "Card face", exact: true });
  await expect(face).toHaveValue("Automatic");
  const title = properties.getByRole("textbox", { name: "Title", exact: true });
  await title.fill("Typed title");
  await title.blur();
  await expect(title).toHaveValue("Typed title");
  const second = properties.getByRole("textbox", { name: "Second colour", exact: true }).first();
  await second.fill("#FF0000");
  await second.blur();
  await expect(second).toHaveValue("#FF0000");
  await expect(
    properties.getByRole("textbox", { name: "Background", exact: true }).first(),
  ).toHaveValue("#FFFFFF");
  const add = properties.getByRole("combobox", { name: "Add a symbol", exact: true });
  await add.click();
  await page.getByRole("option", { name: "Heart", exact: true }).click();
  await expect(
    properties
      .getByText("Symbols", { exact: true })
      .locator("..")
      .getByText("heart", { exact: true }),
  ).toBeVisible();
  const backTitle = properties.getByRole("textbox", { name: "Back title", exact: true });
  await backTitle.fill("Back title");
  await backTitle.blur();
  await expect(backTitle).toHaveValue("Back title");
  const backText = properties.getByRole("textbox", { name: "Back text", exact: true });
  await backText.fill("Back text");
  await backText.blur();
  await expect(backText).toHaveValue("Back text");
  const addBack = properties.getByRole("combobox", { name: "Add a back symbol", exact: true });
  await addBack.click();
  await page.getByRole("option", { name: "Heart", exact: true }).click();
  await expect(
    properties
      .getByText("Back symbols", { exact: true })
      .locator("..")
      .getByText("heart", { exact: true }),
  ).toBeVisible();
  await face.click();
  await page.getByRole("option", { name: "Standard card", exact: true }).click();
  await expect(face).toHaveValue("Standard card");
  const backFace = properties.getByRole("combobox", { name: "Back card face", exact: true });
  await expect(backFace).toHaveValue("Automatic");
  await backFace.click();
  await page.getByRole("option", { name: "Standard card", exact: true }).click();
  await expect(backFace).toHaveValue("Standard card");
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
});

test("an invalid title does not leak into another selection", async ({ page }) => {
  await loadEditor(page);
  await selectTree(page, "stack");
  const properties = page.getByRole("complementary", { name: "Properties" });
  const name = properties.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("");
  await expect(properties.getByText("The name cannot be empty.", { exact: true })).toBeVisible();
  await selectTree(page, "pool");
  await expect(name).toHaveValue("pool");
  await expect(properties.getByText("The name cannot be empty.", { exact: true })).toHaveCount(0);
  await selectTree(page, "stack");
  await expect(name).toHaveValue("stack");
});

test("per-player starting rows and the player select work independently", async ({ page }) => {
  await loadEditor(page);
  await openSample(page, "Tic-tac-toe");
  await selectTree(page, "Supply");
  const properties = page.getByRole("complementary", { name: "Properties" });
  const first = properties.getByText("Player 1", { exact: true }).locator("..");
  const second = properties.getByText("Player 2", { exact: true }).locator("..");
  await expect(first.getByText("X", { exact: true })).toBeVisible();
  await expect(first.getByText("5", { exact: true })).toBeVisible();
  await expect(second.getByText("O", { exact: true })).toBeVisible();
  await expect(second.getByText("5", { exact: true })).toBeVisible();
  await first.getByRole("button", { name: "Remove one X for Player 1", exact: true }).click();
  await expect(first.getByText("4", { exact: true })).toBeVisible();
  await first.getByRole("button", { name: "Add one X for Player 1", exact: true }).click();
  await expect(first.getByText("5", { exact: true })).toBeVisible();
  await second.getByRole("button", { name: "Remove one O for Player 2", exact: true }).click();
  await expect(second.getByText("4", { exact: true })).toBeVisible();
  await second.getByRole("button", { name: "Add one O for Player 2", exact: true }).click();
  await expect(second.getByText("5", { exact: true })).toBeVisible();
  await selectTree(page, "X");
  await expect(properties.getByRole("combobox", { name: "Player", exact: true })).toHaveValue(
    "Player 1",
  );
});

test("starting pieces get cells and a full grid says why", async ({ page }) => {
  await loadEditor(page);
  await selectTree(page, "stack");
  const properties = page.getByRole("complementary", { name: "Properties" });
  const add = properties.getByRole("combobox", { name: "Add a piece", exact: true });
  for (let count = 0; count < 2; count += 1) {
    await add.click();
    await page.getByRole("option", { name: "Token", exact: true }).click();
  }
  await properties.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(properties.getByRole("textbox", { name: "Rows", exact: true })).toBeVisible();
  const rows = properties.getByRole("textbox", { name: "Rows", exact: true });
  await rows.fill("1");
  await rows.blur();
  const columns = properties.getByRole("textbox", { name: "Columns", exact: true });
  await columns.fill("1");
  await columns.blur();
  await expect(properties.getByText(/no free cell left for/)).toBeVisible();
});

test("own symbols stay outside Advanced and their names remain inside", async ({ page }) => {
  await loadEditor(page);
  await selectTree(page, "Card");
  const properties = page.getByRole("complementary", { name: "Properties" });
  await expect(
    properties
      .getByText("Symbols", { exact: true })
      .locator("..")
      .getByText("Own symbol", { exact: true }),
  ).toBeVisible();
  await expect(
    properties
      .getByText("Symbols", { exact: true })
      .locator("..")
      .getByText("icon-sword", { exact: true }),
  ).toHaveCount(0);
  const add = properties.getByRole("combobox", { name: "Add a symbol", exact: true });
  await add.click();
  await expect(page.getByRole("option", { name: "Heart", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "Own symbol", exact: true })).toBeVisible();
  await properties.getByRole("button", { name: "Advanced", exact: true }).click();
  await expect(properties.getByText("icon-sword", { exact: true })).toBeVisible();
});

test("placed JSON attributes are edited in Advanced", async ({ page }) => {
  await loadEditor(page);
  const design = await canvasGeometry(page);
  const project = createDefaultProject();
  const state = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(), 42).state;
  await clickCanvasPoint(page, design, center(componentFrame(state, "card", design.viewport)));
  const properties = page.getByRole("complementary", { name: "Properties" });
  await expect(
    properties
      .getByText("Own values", { exact: true })
      .locator("..")
      .getByText("Note", { exact: true }),
  ).toHaveCount(0);
  await properties.getByRole("button", { name: "Advanced", exact: true }).click();
  await expect(properties.getByText("Note", { exact: true })).toBeVisible();
});

test("multiple pieces join states by name and share edits", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  const properties = page.getByRole("complementary", { name: "Properties" });
  async function addState(piece: string, name: string): Promise<void> {
    await tree.getByRole("button", { name: piece, exact: true }).click();
    await properties.getByRole("button", { name: "Add a state", exact: true }).click();
    const field = properties.getByRole("textbox", { name: "State 1", exact: true });
    await field.fill(name);
    await field.blur();
  }
  await addState("Token", "Token state");
  await addState("Card", "Card state");
  await tree.getByRole("button", { name: "Token", exact: true }).click();
  await tree.getByRole("button", { name: "Card", exact: true }).click({ modifiers: ["Shift"] });
  await expect(properties.getByText("on 1 of 2", { exact: true })).toHaveCount(2);
  const row = (name: string) =>
    properties.locator(`input[value="${name}"]`).locator("..").locator("..").locator("..");
  await row("Token state").getByRole("button", { name: "Give to all", exact: true }).click();
  await expect(properties.getByText("on 1 of 2", { exact: true })).toHaveCount(1);
  const shared = properties.getByRole("textbox", { name: "State 1", exact: true });
  await shared.fill("Shared state");
  await shared.blur();
  await expect(properties.locator('input[value="Shared state"]')).toHaveCount(1);
  const sharedRow = row("Shared state");
  const shows = sharedRow.getByRole("combobox", { name: "Shows", exact: true });
  await shows.click();
  await page.getByRole("option", { name: "Back", exact: true }).click();
  await expect(shows).toHaveValue("Back");
  await sharedRow.getByRole("button", { name: "Remove state Shared state", exact: true }).click();
  await expect(properties.locator('input[value="Shared state"]')).toHaveCount(0);
});

test("multiple cards add and remove symbols by name", async ({ page }) => {
  await loadEditor(page);
  const tree = page.getByRole("navigation", { name: "Design items" });
  const properties = page.getByRole("complementary", { name: "Properties" });
  await tree.getByRole("button", { name: "Card", exact: true }).click();
  await tree.getByRole("button", { name: "Card", exact: true }).hover();
  await tree.getByRole("button", { name: "Actions for Card", exact: true }).click();
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await properties.getByRole("button", { name: "Remove own symbol", exact: true }).click();
  await tree.getByRole("button", { name: "Standard card, 2 cards", exact: true }).click();
  await expect(properties.getByText("on 1 of 2", { exact: true })).toBeVisible();
  await properties.getByRole("button", { name: "Give to all", exact: true }).click();
  await expect(properties.getByText("on 1 of 2", { exact: true })).toHaveCount(0);
  await properties.getByRole("button", { name: "Remove own symbol", exact: true }).click();
  await expect(properties.getByText("Own symbol", { exact: true })).toHaveCount(0);
  const add = properties.getByRole("combobox", { name: "Add a symbol", exact: true });
  await add.click();
  await page.getByRole("option", { name: "Heart", exact: true }).click();
  await expect(
    properties
      .getByText("Symbols", { exact: true })
      .locator("..")
      .getByText("heart", { exact: true }),
  ).toBeVisible();
  await properties.getByRole("button", { name: "Remove symbol heart", exact: true }).click();
  await expect(
    properties
      .getByText("Symbols", { exact: true })
      .locator("..")
      .getByText("heart", { exact: true }),
  ).toHaveCount(0);
});

test("Sits on moves a zone to and from a placed piece without moving it", async ({ page }) => {
  await loadEditor(page);
  await selectTree(page, "board-pool");
  const properties = page.getByRole("complementary", { name: "Properties" });
  const x = properties.getByRole("textbox", { name: "X", exact: true });
  const y = properties.getByRole("textbox", { name: "Y", exact: true });
  const width = properties.getByRole("textbox", { name: "Width", exact: true });
  const height = properties.getByRole("textbox", { name: "Height", exact: true });
  const geometry = async () => ({
    x: await x.inputValue(),
    y: await y.inputValue(),
    width: await width.inputValue(),
    height: await height.inputValue(),
  });
  const before = await geometry();
  const sits = properties.getByRole("combobox", { name: "Sits on", exact: true });
  await sits.click();
  await page.getByRole("option", { name: "The table", exact: true }).click();
  await expect(sits).toHaveValue("The table");
  expect(await geometry()).toEqual({ x: "35.2", y: "33.2", width: "96", height: "96" });
  await sits.click();
  await page.getByRole("option", { name: "Board", exact: true }).click();
  await expect(sits).toHaveValue("Board");
  expect(await geometry()).toEqual(before);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
});
