import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Move } from "@web-bg/engine";

import type { SavedWorkspace } from "../src/autosave.js";
import { loadEditor, openPlay, openSample } from "./helpers.js";

const mainKey = "web-bg-editor.workspace";
const brokenKey = "web-bg-editor.workspace.broken";

async function putRaw(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(
    async ({ key: storageKey, value: stored }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("keyval-store");
        request.onupgradeneeded = () => request.result.createObjectStore("keyval");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction("keyval", "readwrite");
        transaction.objectStore("keyval").put(stored, storageKey);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
      database.close();
    },
    { key, value },
  );
}

async function rawValue(page: Page, key: string): Promise<unknown> {
  return page.evaluate(async (storageKey) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("keyval-store");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise<unknown>((resolve, reject) => {
      const request = database
        .transaction("keyval", "readonly")
        .objectStore("keyval")
        .get(storageKey);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return value;
  }, key);
}

async function boardPieceCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    return getScene().items.filter((item) => item.kind === "piece" && item.piece.zoneId === "board")
      .length;
  });
}

test("restores the project, Play mode, moves, and Play undo after reload", async ({ page }) => {
  await loadEditor(page);
  await openSample(page, "Tic-tac-toe");
  await page.getByRole("button", { name: /^Project:/ }).click();
  await page.getByRole("menuitem", { name: "Rename…", exact: true }).click();
  await page.getByLabel("Project name", { exact: true }).fill("Autosaved game");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await openPlay(page);
  const first = page.getByRole("button", {
    name: "Place a mark: row 1, column 1",
    exact: true,
  });
  await first.focus();
  await page.keyboard.press("Enter");
  const second = page.getByRole("button", {
    name: "Place a mark: row 1, column 2",
    exact: true,
  });
  await second.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => boardPieceCount(page)).toBe(2);
  await page.waitForTimeout(700);

  await page.reload();
  await expect(page.getByRole("banner", { name: "Editor top bar" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Project: Autosaved game", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Play sidebar" })).toBeVisible();
  await expect.poll(() => boardPieceCount(page)).toBe(2);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect.poll(() => boardPieceCount(page)).toBe(1);
});

test("keeps the project when the saved running game cannot continue", async ({ page }) => {
  await loadEditor(page);
  await openSample(page, "Tic-tac-toe");
  await openPlay(page);
  const first = page.getByRole("button", {
    name: "Place a mark: row 1, column 1",
    exact: true,
  });
  await first.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => boardPieceCount(page)).toBe(1);
  await page.waitForTimeout(700);
  const saved = (await rawValue(page, mainKey)) as SavedWorkspace;
  const badMove: Move = {
    id: "bad-move",
    type: "component.move",
    actor: "s1",
    payload: {
      componentId: "missing-piece",
      toZoneId: "board",
      position: null,
      cell: null,
    },
  };
  saved.moves = [badMove];
  await putRaw(page, mainKey, saved);
  await page.reload();
  await expect(
    page.getByText("Your project is here, but the running game could not be continued.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Project: Tic-tac-toe", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Your saved project could not be opened.", { exact: true }),
  ).toHaveCount(0);
});

test("damaged saved data falls back with a notice and is kept separately", async ({ page }) => {
  await loadEditor(page);
  await putRaw(page, mainKey, "damaged workspace");
  await page.reload();
  await expect(
    page.getByText("Your saved project could not be opened.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("banner", { name: "Editor top bar" })).toBeVisible();
  expect(await rawValue(page, brokenKey)).toBe("damaged workspace");
});
