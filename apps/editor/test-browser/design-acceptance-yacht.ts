import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Project, SheetRow } from "@web-bg/engine";

import { mergeRules } from "../test/helpers.js";
import type { RuleSet } from "../test/helpers.js";
import {
  addPiece as addPieceDefinition,
  addZone,
  choose,
  chooseRadio,
  exportProject,
  fill,
  loadEmptyTable,
  properties,
  selectTree,
  setSwitch,
} from "./design-acceptance-helpers.js";
import { importProject } from "./helpers.js";

export const yachtRules = JSON.parse(
  readFileSync(new URL("../src/samples/yacht-rules.json", import.meta.url), "utf8"),
) as RuleSet;

interface RowSpec {
  kind: SheetRow["kind"];
  label: string;
  attribute?: string;
  preview?: string;
  action?: string;
  value?: string;
}

const upper = [
  ["ones", "Ones"],
  ["twos", "Twos"],
  ["threes", "Threes"],
  ["fours", "Fours"],
  ["fives", "Fives"],
  ["sixes", "Sixes"],
] as const;

const lower = [
  ["threeKind", "Three of a kind"],
  ["fourKind", "Four of a kind"],
  ["fullHouse", "Full house"],
  ["smallStraight", "Small straight"],
  ["largeStraight", "Large straight"],
  ["fiveKind", "Five of a kind"],
  ["chance", "Chance"],
] as const;

export const yachtRows: RowSpec[] = [
  { kind: "heading", label: "Upper section" },
  ...upper.map(([attribute, label]) => ({
    kind: "line" as const,
    label,
    attribute,
    preview: `${attribute}Now`,
    action: `score-${attribute}`,
  })),
  { kind: "total", label: "Upper bonus", value: "upperBonus" },
  { kind: "total", label: "Upper total", value: "upperTotal" },
  { kind: "heading", label: "Lower section" },
  ...lower.map(([attribute, label]) => ({
    kind: "line" as const,
    label,
    attribute,
    preview: `${attribute}Now`,
    action: `score-${attribute}`,
  })),
  { kind: "total", label: "Lower total", value: "lowerTotal" },
  { kind: "total", label: "Extra fives", value: "extraPoints" },
  { kind: "total", label: "Grand total", value: "grandTotal" },
];

const zones = [
  {
    name: "Rolled",
    kind: "Group",
    visibility: "Everybody",
    inPlay: "Always",
    shape: { x: 20, y: 20, width: 252, height: 172 },
  },
  {
    name: "Kept",
    kind: "Group",
    visibility: "Everybody",
    inPlay: "Always",
    shape: { x: 20, y: 208, width: 252, height: 172 },
  },
  {
    name: "Start dice",
    kind: "Group",
    visibility: "Nobody",
    inPlay: "Never (a helper)",
    shape: { x: 20, y: 390, width: 60, height: 50 },
  },
] as const;

async function chooseOption(page: Page, label: string, value: string): Promise<void> {
  const field = properties(page).getByRole("combobox", { name: label, exact: true });
  await field.click();
  await page.locator(`[role="option"][value="${value}"]:visible`).last().click();
}

async function openRow(page: Page, index: number): Promise<void> {
  await properties(page)
    .getByRole("button", { name: `Open row ${index + 1}`, exact: true })
    .click();
}

async function addStartingPiece(page: Page, zone: string, piece: string): Promise<void> {
  await selectTree(page, zone);
  await properties(page).getByRole("combobox", { name: "Add a piece", exact: true }).click();
  await page.getByRole("option", { name: piece, exact: true }).click();
}

async function buildTable(page: Page): Promise<void> {
  await loadEmptyTable(page);
  await selectTree(page, "Project");
  await fill(page, "Name", "Yacht dice");
  await fill(page, "Description", "Five dice and a score sheet for one to four players.");
  await fill(page, "From", 1);
  await fill(page, "To", 4);
  await fill(page, "Width", 530);
  await fill(page, "Height", 460);

  for (const zone of zones) {
    await addZone(page, zone.kind, zone.name);
    await chooseRadio(page, "Who sees it", zone.visibility);
    await setSwitch(page, "Per player", false);
    await choose(page, "In play", zone.inPlay);
    await fill(page, "X", zone.shape.x);
    await fill(page, "Y", zone.shape.y);
    await fill(page, "Width", zone.shape.width);
    await fill(page, "Height", zone.shape.height);
  }

  for (const name of ["Die 1", "Die 2", "Die 3", "Die 4", "Die 5", "Start die"]) {
    await addPieceDefinition(page, "Die", name);
    await fill(page, "Width", 40.5);
    await fill(page, "Height", 40.5);
    await fill(page, "Number of sides", 7);
    await fill(page, "Number of sides", 6);
  }
  for (const name of ["Die 1", "Die 2", "Die 3", "Die 4", "Die 5"]) {
    await addStartingPiece(page, "Rolled", name);
  }
  await addStartingPiece(page, "Start dice", "Start die");

  await selectTree(page, "Table layout");
  await fill(page, "Name", "Yacht dice table");
  await selectTree(page, "Project");
  await page.getByRole("button", { name: "Add score sheet", exact: true }).click();
  await page.getByRole("menuitem", { name: "Score sheet", exact: true }).click();
  await fill(page, "Name", "Score sheet");
  await fill(page, "X", 278);
  await fill(page, "Y", 20);
  await fill(page, "Width", 232);
  await fill(page, "Height", 360);

  for (let count = 0; count < 4; count += 1) {
    await properties(page).getByRole("button", { name: "Delete row", exact: true }).click();
  }
  await properties(page).getByRole("button", { name: "Paste rows", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Paste rows", exact: true });
  await dialog
    .getByRole("textbox", { name: "Row labels", exact: true })
    .fill(yachtRows.map((row) => row.label).join("\n"));
  await dialog.getByRole("button", { name: "Paste rows", exact: true }).click();
  await expectRowCount(page, yachtRows.length);

  for (const [index, row] of yachtRows.entries()) {
    if (row.kind === "line") continue;
    await openRow(page, index);
    await choose(page, "Kind", row.kind === "heading" ? "Heading" : "Total");
  }
}

async function expectRowCount(page: Page, count: number): Promise<void> {
  await properties(page)
    .getByRole("button", { name: `Open row ${count}`, exact: true })
    .waitFor();
}

async function setRowLinks(page: Page): Promise<void> {
  for (const [index, row] of yachtRows.entries()) {
    if (row.kind === "heading") continue;
    await openRow(page, index);
    if (row.attribute !== undefined) {
      await chooseOption(page, "Shows", `attribute:${row.attribute}`);
      await chooseOption(page, "While empty shows", row.preview!);
      await chooseOption(page, "A click plays", row.action!);
    } else if (row.value !== undefined) {
      await chooseOption(page, "Shows", `value:${row.value}`);
    }
  }
}

/** Build the table, merge the handwritten rules, then link every score row in Design. */
export async function buildYacht(page: Page): Promise<Project> {
  await buildTable(page);
  const table = await exportProject(page);
  const merged = mergeRules(table, yachtRules);
  await importProject(page, merged);
  await selectTree(page, "Score sheet");
  await setRowLinks(page);
  return exportProject(page);
}
