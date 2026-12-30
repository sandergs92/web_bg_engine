import { expect, test } from "@playwright/test";

import { autoplay } from "./autoplay.js";
import {
  clickDesignPiece,
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
  openSample,
  setPlayers,
  startDeal,
} from "./helpers.js";

test.use({ reducedMotion: "reduce" });
test.setTimeout(240_000);

test("plays a whole two-player game by clicking, with undo and reload", async ({ page }) => {
  await loadEditor(page);
  await openSample(page, "Yacht dice");
  await openPlay(page);
  await setPlayers(page, 2);
  await startDeal(page, 42);
  await page.getByRole("button", { name: "Roll the dice", exact: true }).click();
  await clickDesignPiece(page, "die-1");
  await clickDesignPiece(page, "die-2");
  const third = page.getByRole("checkbox", { name: "Keep: Die 3", exact: true });
  await third.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Roll the other dice", exact: true }).click();

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByRole("banner", { name: "Editor top bar" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Project: Yacht dice", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Play sidebar" })).toBeVisible();

  const result = await autoplay(page, { maxMoves: 500, seed: 43 });
  expect(result.ended).toBe(true);
  const summary = page.getByRole("region", { name: "Game summary", exact: true });
  await expect(summary).toBeVisible();
  await expect(summary).toContainText("Player");
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  const scoreboard = page.getByRole("region", { name: "Scoreboard", exact: true });
  await expect(scoreboard).toBeVisible();
  await expect(scoreboard).toContainText("Rank");
  await expectNoDocumentScrolling(page);
});
