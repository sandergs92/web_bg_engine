import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import { loadEditor, openProjectMenu } from "./helpers.js";

function properties(page: Page) {
  return page.getByRole("complementary", { name: "Properties" });
}

function regionNumber(page: Page, label: string) {
  return properties(page).getByRole("textbox", { name: label, exact: true });
}

function regionButtons(page: Page) {
  return page.locator("[class*='regionButton']");
}

async function openFace(page: Page): Promise<void> {
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Standard card", exact: true })
    .click();
}

async function cardPoint(page: Page, x: number, y: number) {
  const canvas = page.getByRole("img", { name: "Standard card card face" });
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("Card canvas has no bounds.");
  const height = Math.min(560, bounds.height - 32);
  let width = (height * 63.5) / 88;
  let actualHeight = height;
  if (width > bounds.width - 32) {
    width = bounds.width - 32;
    actualHeight = (width * 88) / 63.5;
  }
  const scale = actualHeight / 88;
  return {
    x: bounds.x + (bounds.width - width) / 2 + x * scale,
    y: bounds.y + (bounds.height - actualHeight) / 2 + y * scale,
  };
}

async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
  await page.mouse.up();
}

test("adds every region kind with the shared handles", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const labels = ["Name", "Text", "Picture", "Symbol", "Value"];
  const initialCount = await regionButtons(page).count();
  for (const [index, label] of labels.entries()) {
    await page
      .getByRole("group", { name: "Add a region" })
      .getByRole("button", { name: label, exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: `Right edge of ${label} region`, exact: true }),
    ).toBeVisible();
    await page
      .getByRole("navigation", { name: "Design items" })
      .getByRole("button", { name: "Standard card", exact: true })
      .click();
    await expect(regionButtons(page)).toHaveCount(initialCount + index + 1);
  }
});

test("drags and resizes in half-millimetre steps and undoes each gesture", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const x = regionNumber(page, "X");
  const y = regionNumber(page, "Y");
  const width = regionNumber(page, "Width");
  await expect(x).toHaveValue("2");
  await expect(y).toHaveValue("2");
  await drag(page, point, 20, 20);
  await expect(x).not.toHaveValue("2");
  await expect(y).not.toHaveValue("2");
  await page.keyboard.press("Control+z");
  await expect(x).toHaveValue("2");
  await expect(y).toHaveValue("2");

  const right = page.getByRole("button", { name: "Right edge of Name region", exact: true });
  const handle = await right.boundingBox();
  if (handle === null) throw new Error("Resize handle has no bounds.");
  await drag(page, { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }, 20, 0);
  await expect(width).not.toHaveValue("59");
  await page.keyboard.press("Control+z");
  await expect(width).toHaveValue("59");
});

test("changes region order in the inspector", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const first = regionButtons(page).first();
  await expect(first).toHaveText("Name");
  await page.getByRole("button", { name: "Move region down", exact: true }).first().click();
  await expect(regionButtons(page).first()).toHaveText("Text");
  await page.keyboard.press("Control+z");
  await expect(regionButtons(page).first()).toHaveText("Name");
});

test("edits exact region numbers and selects the first face when opening", async ({ page }) => {
  await loadEditor(page);
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Design items" }).getByRole("button", {
      name: "Standard card",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(properties(page).getByText("Card face", { exact: true }).first()).toBeVisible();
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const x = regionNumber(page, "X");
  await x.fill("3.25");
  await expect(x).toHaveValue("3.25");
  await x.blur();
  await page.keyboard.press("Control+z");
  await expect(x).toHaveValue("2");
  await x.focus();
  await page.keyboard.press("ArrowUp");
  await expect(x).toHaveValue("2.5");
  await x.fill("1.234");
  await x.blur();
  await expect(
    properties(page).getByText("Use at most 2 decimal places.", { exact: true }),
  ).toBeVisible();
});

test("Escape cancels a card region drag without committing it", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const x = regionNumber(page, "X");
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 30, point.y + 20, { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(x).toHaveValue("2");
});

test("cancels on lost pointer capture and external project edits", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  const x = regionNumber(page, "X");
  await page.mouse.click(point.x, point.y);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 30, point.y + 20, { steps: 5 });
  await page.evaluate(() => {
    document
      .querySelector("canvas")
      ?.dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: 1, bubbles: true }));
  });
  await page.mouse.up();
  await expect(x).toHaveValue("2");

  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 30, point.y + 20, { steps: 5 });
  await x.fill("4");
  await page.mouse.up();
  await expect(x).toHaveValue("4");
});

test("starts an automatic face as real regions in one undo step", async ({ page }) => {
  await loadEditor(page);
  const project = createDefaultProject();
  const face = project.cardLayouts?.find((candidate) => candidate.id === "card-layout-standard");
  if (face === undefined) throw new Error("Missing face");
  face.regions = [];
  const piece = project.componentDefinitions.find((candidate) => candidate.id === "card");
  if (piece?.appearance?.kind !== "card") throw new Error("Missing card");
  piece.appearance.front.fields = {};
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "Import…", exact: true }).click();
  await page.locator('input[accept=".json"]').setInputFiles({
    name: "automatic.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await openFace(page);
  const automatic = page.getByText("Automatic: add a region to design your own", { exact: true });
  await expect(automatic).toBeVisible();
  await page.getByRole("button", { name: "Start from this", exact: true }).click();
  await expect(automatic).toHaveCount(0);
  await expect(regionButtons(page).first()).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(automatic).toBeVisible();
});

test("steps through the cards that use a face", async ({ page }) => {
  await loadEditor(page);
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "Regicide", exact: true }).click();
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Number card", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Card faces surface" }).getByText("Used by 40 cards", {
      exact: true,
    }),
  ).toBeVisible();
  const canvas = page.getByRole("img", { name: "Number card card face" });
  const before = await canvas.screenshot();
  await page.getByRole("button", { name: "Next card", exact: true }).click();
  const after = await canvas.screenshot();
  expect(after.equals(before)).toBe(false);
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Card back", exact: true })
    .click();
  await expect(page.getByRole("radio", { name: "Back", exact: true })).toBeChecked();
  await expect(page.getByRole("img", { name: "Card back card face" })).toBeVisible();
});

test("changes a region kind and deletes it", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const initialCount = await regionButtons(page).count();
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  await properties(page).getByRole("button", { name: "Text", exact: true }).click();
  await properties(page).getByRole("button", { name: "Value", exact: true }).click();
  await expect(
    properties(page).getByRole("combobox", { name: "Attribute", exact: true }),
  ).toBeVisible();
  await properties(page).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(regionButtons(page)).toHaveCount(initialCount - 1);
  await expect(properties(page).getByText("Card face", { exact: true }).first()).toBeVisible();
});

test("resets text defaults and shows both value lists for different attributes", async ({
  page,
}) => {
  await loadEditor(page);
  await openFace(page);
  await properties(page).getByRole("button", { name: "Value: Rank", exact: true }).click();
  await properties(page).getByRole("switch", { name: "Bold", exact: true }).click();
  const reset = properties(page).getByRole("button", { name: "Reset", exact: true });
  await expect(reset).toBeEnabled();
  await reset.click();
  await expect(reset).toBeDisabled();
  await properties(page).getByText("By a value", { exact: true }).click();
  await expect(properties(page).getByText("Show values as", { exact: true })).toHaveCount(1);
  const attributes = properties(page).getByRole("combobox", { name: "Attribute", exact: true });
  await attributes.last().click();
  await page.getByRole("option", { name: "Active", exact: true }).click();
  await expect(properties(page).getByText("Show values as", { exact: true })).toHaveCount(2);
});

test("outlines a region when its list row is hovered", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  await regionButtons(page).first().hover();
  await expect(page.locator("[class*='shapeOutline']").first()).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page.locator("[class*='shapeOutline']")).toHaveCount(0);
});

test("suppresses global delete and duplicate during a handle resize", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const right = page.getByRole("button", { name: "Right edge of Name region", exact: true });
  const bounds = await right.boundingBox();
  if (bounds === null) throw new Error("Resize handle has no bounds.");
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 20, bounds.y + bounds.height / 2, {
    steps: 5,
  });
  await page.keyboard.press("Control+d");
  await page.keyboard.press("Delete");
  await page.mouse.up();
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Standard card", exact: true })
    .click();
  await expect(regionButtons(page)).toHaveCount(7);
});

test("sets a fixed region colour and undoes it", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const color = properties(page).getByRole("textbox", { name: "Fixed colour", exact: true });
  await color.fill("#123456");
  await color.blur();
  await expect(color).toHaveValue("#123456");
  await page.keyboard.press("Control+z");
  await expect(color).not.toHaveValue("#123456");
});

test("slides text size as one undo step", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const slider = properties(page).getByRole("slider", { name: "Text size", exact: true });
  await expect(slider).toHaveAttribute("aria-valuenow", "6");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "6.5");
  await page.keyboard.press("Control+z");
  await expect(slider).toHaveAttribute("aria-valuenow", "6");
});

test("edits an exact text size beside the slider", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const point = await cardPoint(page, 30, 6);
  await page.mouse.click(point.x, point.y);
  const exact = properties(page).getByRole("textbox", {
    name: "Text size, exact",
    exact: true,
  });
  const slider = properties(page).getByRole("slider", { name: "Text size", exact: true });
  await expect(exact).toHaveValue("6");
  await exact.fill("5.2");
  await exact.blur();
  await expect(exact).toHaveValue("5.2");
  await expect(slider).toHaveAttribute("aria-valuenow", "5.2");
  await page.keyboard.press("Control+z");
  await expect(exact).toHaveValue("6");
});

test("lists values from other card faces under On other cards", async ({ page }) => {
  await loadEditor(page);
  const project = createDefaultProject();
  const original = project.componentDefinitions.find((piece) => piece.id === "card");
  if (original?.appearance?.kind !== "card") throw new Error("Missing original card");
  const copy = structuredClone(original);
  copy.id = "other-card";
  copy.name = "Other card";
  copy.appearance.front.layoutId = "other-face";
  copy.appearance.front.fields = {};
  const rank = copy.attributes.find((attribute) => attribute.id === "rank");
  if (rank === undefined) throw new Error("Missing rank");
  rank.defaultValue = 8;
  project.componentDefinitions.push(copy);
  project.cardLayouts?.push({ id: "other-face", name: "Other face", regions: [] });
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "Import…", exact: true }).click();
  await page.locator('input[accept=".json"]').setInputFiles({
    name: "other-face.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await openFace(page);
  await properties(page).getByRole("button", { name: "Value: Rank", exact: true }).click();
  await properties(page).getByText("By a value", { exact: true }).click();
  await expect(properties(page).getByText("On other cards", { exact: true })).toBeVisible();
  await expect(properties(page).getByText("8", { exact: true })).toBeVisible();
  await properties(page).getByRole("button", { name: "Appearance of 8", exact: true }).click();
  const text = page.getByRole("textbox", { name: "Text", exact: true }).last();
  await text.fill("Eight");
  await text.blur();
  await expect(text).toHaveValue("Eight");
});

test("sets a value symbol and colour on the canvas and undoes", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const canvas = page.getByRole("img", { name: "Standard card card face" });
  const before = await canvas.screenshot();
  await properties(page).getByRole("button", { name: "Value: Rank", exact: true }).click();
  const row = properties(page).getByText("7", { exact: true }).locator("..");
  await row.getByRole("button", { name: "Appearance of 7", exact: true }).click();
  const text = page.getByRole("textbox", { name: "Text", exact: true });
  await text.fill("Seven");
  await text.blur();
  await expect(text).toHaveValue("Seven");
  await page.getByRole("button", { name: "star", exact: true }).click();
  await row.getByRole("button", { name: "Colour of 7", exact: true }).click();
  const color = page.getByRole("textbox", { name: "Colour", exact: true });
  await color.fill("#123456");
  await color.blur();
  await expect(color).toHaveValue("#123456");
  expect((await canvas.screenshot()).equals(before)).toBe(false);
  await page.keyboard.press("Control+z");
  await expect(color).toHaveValue("");
});

test("shows value rows under Colour By", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  await properties(page).getByRole("button", { name: "Value: Rank", exact: true }).click();
  await properties(page).getByText("By a value", { exact: true }).click();
  await expect(
    properties(page).getByRole("combobox", { name: "Attribute", exact: true }),
  ).toHaveCount(2);
  await expect(properties(page).getByText("7", { exact: true })).toBeVisible();
  await expect(
    properties(page).getByText("For all regions of this card face", { exact: true }),
  ).toBeVisible();
});

test("offers own paper and the picture symbol picker in Piece Look", async ({ page }) => {
  await loadEditor(page);
  await page.getByRole("tab", { name: "Pieces", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Design items" })
    .getByRole("button", { name: "Card", exact: true })
    .click();
  await properties(page).getByText("Its own", { exact: true }).first().click();
  await expect(properties(page).getByText("Background", { exact: true })).toBeVisible();
  await properties(page).getByText("Like its card face", { exact: true }).first().click();
  await expect(properties(page).getByText("Background", { exact: true })).toHaveCount(0);
  await properties(page).getByRole("button", { name: "Star", exact: true }).first().click();
  await expect(
    properties(page).getByRole("button", { name: "Remove symbol star", exact: true }),
  ).toBeVisible();
});

test("edits the card face name and paper", async ({ page }) => {
  await loadEditor(page);
  await openFace(page);
  const name = page.locator("#card-face-name");
  await name.fill("Renamed face");
  await name.blur();
  await expect(
    page.getByRole("navigation", { name: "Design items" }).getByRole("button", {
      name: "Renamed face",
      exact: true,
    }),
  ).toBeVisible();
  await page.keyboard.press("Control+z");
  const background = properties(page).getByRole("textbox", { name: "Background", exact: true });
  await background.fill("#123456");
  await background.blur();
  await expect(background).toHaveValue("#123456");
  await page.keyboard.press("Control+z");
  await expect(background).not.toHaveValue("#123456");
});

test("offers front and back in the surface bar", async ({ page }) => {
  await loadEditor(page);
  await page.getByRole("tab", { name: "Card faces", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Front", exact: true })).toBeChecked();
  await page.getByText("Back", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Back", exact: true })).toBeChecked();
});
