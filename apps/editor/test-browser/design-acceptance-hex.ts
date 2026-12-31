import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";

import { mergeRules } from "../test/helpers.js";
import type { RuleSet } from "../test/helpers.js";
import {
  addPiece as addPieceDefinition,
  addZone,
  choose,
  choosePicture,
  chooseRadio,
  exportProject,
  fill,
  loadEmptyTable,
  selectTree,
  setSwitch,
  tree,
} from "./design-acceptance-helpers.js";
import { importProject } from "./helpers.js";

export const hexRules = JSON.parse(
  readFileSync(new URL("../src/samples/hex-rules.json", import.meta.url), "utf8"),
) as RuleSet;

const boards = [
  { name: "Board 7 by 7", size: 7 },
  { name: "Board 11 by 11", size: 11 },
] as const;

const counters = [
  { name: "Red counter", colour: "#C2272D", player: "Player 1" },
  { name: "Blue counter", colour: "#2457C5", player: "Player 2" },
] as const;

async function shape(page: Page, x: number, y: number, width: number, height: number) {
  await fill(page, "X", x);
  await fill(page, "Y", y);
  await fill(page, "Width", width);
  await fill(page, "Height", height);
}

async function openLayout(page: Page, name: string): Promise<void> {
  const layout = page.getByRole("combobox", { name: "Layout", exact: true });
  await layout.click();
  await page.getByRole("option", { name, exact: true }).click();
  await expect(layout).toHaveValue(name);
}

async function configureBoard(page: Page, name: string, size: number): Promise<void> {
  await addZone(page, "Grid", name);
  await shape(page, 20, 20, 420, 250);
  await chooseRadio(page, "Shape", "Six-sided");
  await choose(page, "Outline", "Slanted board");
  await fill(page, "Rows", size);
  await fill(page, "Columns", size);
  await fill(page, "Top", "#C2272D");
  await fill(page, "Bottom", "#C2272D");
  await fill(page, "Left", "#2457C5");
  await fill(page, "Right", "#2457C5");
  await choose(page, "Names of the cells", "Letters and numbers");
  await choose(page, "Row labels", "Numbers");
  await choose(page, "Column labels", "Letters");
  await choose(page, "Row 1 stands", "At the bottom");
}

async function addCounter(
  page: Page,
  name: string,
  colour: string,
  player: string,
  copies: number,
): Promise<void> {
  await addPieceDefinition(page, "Token", name);
  await choosePicture(page, "Disc");
  await fill(page, "Colour", colour);
  await fill(page, "Width", 40);
  await fill(page, "Height", 40);
  await selectTree(page, name);
  await fill(page, "Copies", copies);
  await choose(page, "Starts in", "Supply");
  await choose(page, "Player", player);
}

async function duplicateLayout(page: Page): Promise<void> {
  const row = tree(page).getByRole("button", { name: "7 by 7", exact: true });
  await row.hover();
  await tree(page).getByRole("button", { name: "Actions for 7 by 7", exact: true }).click();
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await openLayout(page, "7 by 7 copy");
  await selectTree(page, "7 by 7 copy");
  await fill(page, "Name", "11 by 11");
}

async function leaveZone(page: Page, name: string): Promise<void> {
  await selectTree(page, name);
  const row = tree(page).getByRole("button", { name, exact: true });
  await row.hover();
  await tree(page)
    .getByRole("button", { name: `Actions for ${name}`, exact: true })
    .click();
  await page.getByRole("menuitem", { name: /^Not in this layout/ }).click();
}

/** Build both layouts in Design, merge the handwritten rules, and finish the supply presentation. */
export async function buildHex(page: Page): Promise<Project> {
  await loadEmptyTable(page);
  await selectTree(page, "Project");
  await fill(page, "Name", "Hex");
  await fill(page, "Description", "Two players connect opposite sides with red and blue counters.");
  await fill(page, "From", 2);
  await fill(page, "To", 2);
  await fill(page, "Width", 460);
  await fill(page, "Height", 350);
  await selectTree(page, "Table layout");
  await fill(page, "Name", "7 by 7");

  for (const board of boards) await configureBoard(page, board.name, board.size);
  await addZone(page, "Group", "Supply");
  await setSwitch(page, "Per player", true);
  await choose(page, "In play", "Always");
  await shape(page, 20, 290, 420, 40);

  for (const counter of counters) {
    await addCounter(page, counter.name, counter.colour, counter.player, 25);
  }
  await duplicateLayout(page);
  for (const counter of counters) {
    await selectTree(page, counter.name);
    await fill(page, "Copies", 61);
  }
  await leaveZone(page, "Board 7 by 7");
  await openLayout(page, "7 by 7");
  await leaveZone(page, "Board 11 by 11");

  const table = await exportProject(page);
  const merged = mergeRules(table, hexRules);
  await importProject(page, merged);
  await selectTree(page, "Supply");
  await choosePicture(page, "Pile");
  await choose(page, "In play", "Always");
  return exportProject(page);
}
