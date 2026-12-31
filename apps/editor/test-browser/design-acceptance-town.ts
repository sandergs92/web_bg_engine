import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type {
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  ComponentDefinition,
  Project,
} from "@web-bg/engine";

import { formatTable } from "../src/design/sheet/paste.js";
import { mergeRules } from "../test/helpers.js";
import type { RuleSet } from "../test/helpers.js";
import {
  addCardFace,
  addPiece as addPieceDefinition,
  addZone,
  choose,
  choosePicture,
  chooseRadio,
  exportProject,
  fill,
  loadEmptyTable,
  properties,
  selectTree,
  setSwitch,
  tree,
} from "./design-acceptance-helpers.js";
import { canvasGeometry, designScene, importProject } from "./helpers.js";

export const townRules = JSON.parse(
  readFileSync(new URL("../src/samples/town-rules.json", import.meta.url), "utf8"),
) as RuleSet;

type Card = ComponentDefinition;
type Region = CardRegionDefinition;
type Face = CardFaceLayoutDefinition;
type Cell = { row: number; column: number };

const faceName = "Town card";
const landmarkFaceName = "Landmark";
const landmarkNames = ["Train Station", "Shopping Mall", "Amusement Park", "Radio Tower"];
const marketOrder = [
  "wheat-field",
  "ranch",
  "bakery",
  "cafe",
  "convenience-store",
  "forest",
  "stadium",
  "tv-station",
  "business-center",
  "cheese-factory",
  "furniture-factory",
  "mine",
  "family-restaurant",
  "apple-orchard",
  "fruit-vegetable-market",
] as const;

const townGhosts = [
  { x: 440, y: 20, width: 270, height: 100 },
  { x: 440, y: 160, width: 270, height: 100 },
  { x: 440, y: 300, width: 270, height: 100 },
];
const landmarkGhosts = [
  { x: 720, y: 20, width: 270, height: 100 },
  { x: 720, y: 160, width: 270, height: 100 },
  { x: 720, y: 300, width: 270, height: 100 },
];

function attribute(card: Card, id: string): string {
  const value = card.attributes.find((candidate) => candidate.id === id)?.defaultValue;
  return value === undefined || value === null ? "" : String(value);
}

function cardDefinitions(): Card[] {
  return Object.entries(townRules.cards ?? {}).map(([id, card]) => ({
    id,
    type: "card",
    name: townRules.ids[id] ?? id,
    size: { width: 90, height: 126 },
    quantity: null,
    states: [],
    attributes: structuredClone(card.attributes),
    icons: [],
    traits: [],
    keywords: [],
    clauses: structuredClone(card.clauses),
  })) as Card[];
}

function cardsByName(): Map<string, Card> {
  return new Map(cardDefinitions().map((card) => [card.name ?? "", card]));
}

function cardPasteText(): string {
  const cards = cardDefinitions();
  return formatTable([
    [
      "Name",
      "Copies",
      "Starts in",
      "Face",
      "Colour",
      "Symbol",
      "Rolls",
      "Low roll",
      "High roll",
      "Cost",
    ],
    ...cards.map((card) => [
      card.name ?? "",
      "0",
      "",
      landmarkNames.includes(card.name ?? "") ? landmarkFaceName : faceName,
      attribute(card, "colour"),
      attribute(card, "symbol"),
      attribute(card, "rolls"),
      attribute(card, "low"),
      attribute(card, "high"),
      attribute(card, "cost"),
    ]),
  ]);
}

async function openSheet(page: Page) {
  await page.getByRole("tab", { name: "Pieces", exact: true }).click();
  const grid = page.getByRole("grid", { name: "Pieces", exact: true });
  await expectVisible(grid);
  return grid;
}

async function expectVisible(locator: { waitFor(): Promise<void> }): Promise<void> {
  await locator.waitFor();
}

async function pasteCards(page: Page): Promise<void> {
  const grid = await openSheet(page);
  await page.evaluate((text) => navigator.clipboard.writeText(text), cardPasteText());
  await grid.focus();
  await page.keyboard.press("Control+v");
  await page.getByText("Created 19 pieces.", { exact: true }).waitFor();
  await page.getByText("Paste problems", { exact: true }).waitFor({ state: "detached" });
}

async function sizeCards(page: Page): Promise<void> {
  const grid = await openSheet(page);
  await grid.getByRole("gridcell").first().click();
  await page.keyboard.press("Control+a");
  await properties(page).getByText("19 pieces", { exact: true }).waitFor();
  await fill(page, "Width", 90);
  await fill(page, "Height", 126);
}

async function expandCards(page: Page): Promise<void> {
  await page.waitForTimeout(100);
  const expand = tree(page).getByRole("button", { name: /^Expand / });
  for (const button of await expand.all()) await button.click();
}

async function addLandmarkStates(page: Page): Promise<void> {
  for (const name of landmarkNames) {
    await selectTree(page, name);
    await properties(page).getByRole("button", { name: "Add a state", exact: true }).click();
    await fill(page, "State 1", "Under construction");
    await properties(page).getByRole("button", { name: "Add a state", exact: true }).click();
    await fill(page, "State 2", "Built");
    await choosePicture(page, "Faded");
  }
}

async function addDice(page: Page): Promise<void> {
  for (const name of ["Die 1", "Die 2"]) {
    await addPieceDefinition(page, "Die", name);
    await fill(page, "Width", 28);
    await fill(page, "Height", 28);
    await fill(page, "Number of sides", 7);
    await fill(page, "Number of sides", 6);
  }
}

async function shape(page: Page, x: number, y: number, width: number, height: number) {
  await fill(page, "X", x);
  await fill(page, "Y", y);
  await fill(page, "Width", width);
  await fill(page, "Height", height);
}

async function shapeLast(page: Page, x: number, y: number, width: number, height: number) {
  for (const [label, value] of [
    ["X", x],
    ["Y", y],
    ["Width", width],
    ["Height", height],
  ] as const) {
    const field = properties(page).getByRole("textbox", { name: label, exact: true }).last();
    await field.fill(String(value));
    await field.blur();
  }
}

async function ghostShape(
  page: Page,
  index: number,
  rectangle: { x: number; y: number; width: number; height: number },
): Promise<void> {
  for (const [label, value] of [
    ["Width", rectangle.width],
    ["Height", rectangle.height],
    ["Y", rectangle.y],
    ["X", rectangle.x],
  ] as const) {
    const field = properties(page).getByRole("textbox", { name: label, exact: true }).nth(index);
    await field.fill(String(value));
    await field.blur();
  }
}

async function configureZones(page: Page): Promise<void> {
  await addZone(page, "Grid", "Market");
  await chooseRadio(page, "Who sees it", "Everybody");
  await setSwitch(page, "Per player", false);
  await choose(page, "In play", "Always");
  await shape(page, 20, 20, 400, 330);
  await fill(page, "Rows", 3);
  await fill(page, "Columns", 5);

  await addZone(page, "Pile", "Box");
  await chooseRadio(page, "Who sees it", "Nobody");
  await setSwitch(page, "Per player", false);
  await choose(page, "In play", "Never (a helper)");
  await shape(page, 130, 360, 100, 50);

  await addZone(page, "Group", "Dice");
  await chooseRadio(page, "Who sees it", "Everybody");
  await setSwitch(page, "Per player", false);
  await choose(page, "In play", "Always");
  await shape(page, 20, 360, 100, 50);

  await addZone(page, "Row", "Town");
  await chooseRadio(page, "Who sees it", "Everybody");
  await setSwitch(page, "Per player", true);
  await setSwitch(page, "Equal pieces on one pile", true);
  await choose(page, "In play", "Always");
  await shape(page, 20, 450, 470, 165);
  await setSwitch(page, "On the table", true);
  for (const [index, rectangle] of townGhosts.entries()) {
    await ghostShape(page, index, rectangle);
  }
  await shapeLast(page, 20, 450, 470, 165);

  await addZone(page, "Row", "Landmarks");
  await chooseRadio(page, "Who sees it", "Everybody");
  await setSwitch(page, "Per player", true);
  await choose(page, "In play", "Always");
  await shape(page, 20, 420, 300, 165);
  await setSwitch(page, "On the table", true);
  for (const [index, rectangle] of landmarkGhosts.entries()) {
    await ghostShape(page, index, rectangle);
  }
  await shapeLast(page, 510, 450, 470, 165);
}

async function configureOtherPlaces(page: Page): Promise<void> {
  await selectTree(page, "Town");
  for (const [index, rectangle] of townGhosts.entries()) {
    await ghostShape(page, index, rectangle);
  }
  await shapeLast(page, 20, 450, 470, 165);
  await selectTree(page, "Landmarks");
  for (const [index, rectangle] of landmarkGhosts.entries()) {
    await ghostShape(page, index, rectangle);
  }
  await shapeLast(page, 510, 450, 470, 165);
}

function zoneId(project: Project, name: string): string {
  const definition = project.zoneDefinitions.find((zone) => zone.name === name);
  const instance = project.layouts[0]?.zones.find((zone) => zone.definitionId === definition?.id);
  if (instance === undefined) throw new Error(`Missing zone ${name}.`);
  return instance.id;
}

async function placeDefinition(
  page: Page,
  name: string,
  targetZone: string,
  cell?: Cell,
): Promise<void> {
  const geometry = await canvasGeometry(page);
  const scene = await designScene(page);
  const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === targetZone);
  if (zone?.kind !== "zone") throw new Error(`Missing Design zone ${targetZone}.`);
  const target =
    cell === undefined
      ? zone
      : scene.items.find(
          (item) =>
            item.kind === "cell" &&
            item.zoneId === targetZone &&
            item.cell.row === cell.row &&
            item.cell.column === cell.column,
        );
  if (target === undefined) throw new Error(`Missing target ${targetZone}.`);
  const point = {
    x: geometry.bounds.x + target.box.x + target.box.width / 2,
    y: geometry.bounds.y + target.box.y + target.box.height / 2,
  };
  const before = zone.count;
  const dropped = await page.evaluate(
    ({ pieceName, clientX, clientY }) => {
      const rows = Array.from(document.querySelectorAll('nav[aria-label="Design items"] button'));
      const row = rows.find((element) => element.getAttribute("aria-label") === pieceName);
      const canvas = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Game table"]');
      if (row === undefined || canvas === null) return false;
      const transfer = new DataTransfer();
      row.dispatchEvent(
        new DragEvent("dragstart", {
          bubbles: true,
          cancelable: true,
          dataTransfer: transfer,
        }),
      );
      for (const type of ["dragover", "drop"]) {
        canvas.dispatchEvent(
          new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
            clientX,
            clientY,
          }),
        );
      }
      return true;
    },
    { pieceName: name, clientX: point.x, clientY: point.y },
  );
  if (!dropped) throw new Error(`Could not drag ${name} from the tree.`);
  await page.waitForFunction(
    ({ zoneId: id, count }) => {
      const getScene = window.__tableScene;
      const current = getScene?.().items.find((item) => item.kind === "zone" && item.zoneId === id);
      return current?.kind === "zone" && current.count === count;
    },
    { zoneId: targetZone, count: before + 1 },
  );
}

async function placeCards(page: Page, table: Project): Promise<void> {
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  const market = zoneId(table, "Market");
  const box = zoneId(table, "Box");
  const dice = zoneId(table, "Dice");
  const cards = cardsByName();
  await expandCards(page);
  for (const [index, id] of marketOrder.entries()) {
    const card = cards.get(townRules.ids[id] ?? id);
    if (card === undefined) throw new Error(`Missing card ${id}.`);
    const colour = attribute(card, "colour");
    const count = colour === "purple" ? 4 : 6;
    const cell = { row: Math.floor(index / 5), column: index % 5 };
    for (let copy = 0; copy < count; copy += 1) {
      await placeDefinition(page, card.name ?? id, market, cell);
    }
  }
  for (const name of ["Wheat Field", "Bakery", ...landmarkNames]) {
    const count = landmarkNames.includes(name) ? 4 : 4;
    for (let copy = 0; copy < count; copy += 1) {
      await placeDefinition(page, name, box);
    }
  }
  for (const name of ["Die 1", "Die 2"]) {
    await placeDefinition(page, name, dice);
  }
}

function regionButton(region: Region): string {
  if (region.kind === "field") return "Value";
  if (region.kind === "title") return "Name";
  if (region.kind === "text") return "Text";
  if (region.kind === "image") return "Picture";
  return "Symbol";
}

async function setTextSize(page: Page, value: number): Promise<void> {
  const exact = properties(page).getByRole("textbox", { name: "Text size, exact", exact: true });
  await exact.fill(String(value));
  await exact.blur();
}

async function setRegion(page: Page, region: Region): Promise<void> {
  if (region.kind === "field") {
    const attributeName =
      region.fieldAttributeId === "rolls"
        ? "Rolls"
        : region.fieldAttributeId === "cost"
          ? "Cost"
          : "Symbol";
    await choose(page, "Attribute", attributeName);
  }
  await fill(page, "X", region.x);
  await fill(page, "Y", region.y);
  await fill(page, "Width", region.width);
  await fill(page, "Height", region.height);
  if (region.style?.size !== undefined) await setTextSize(page, region.style.size);
  await setSwitch(page, "Bold", region.style?.weight === "bold");
  await setSwitch(page, "Fill the region", region.style?.fill === true);
  if (region.style?.align !== undefined) {
    const label = region.style.align === "center" ? "Centre" : region.style.align;
    await chooseRadio(page, "Horizontal", label[0]!.toUpperCase() + label.slice(1));
  }
  if (region.style?.valign !== undefined) {
    const label = region.style.valign === "middle" ? "Middle" : region.style.valign;
    await chooseRadio(page, "Vertical", label[0]!.toUpperCase() + label.slice(1));
  }
}

async function setColourMode(page: Page): Promise<void> {
  await chooseRadio(page, "Colour mode", "By a value");
  await page.waitForTimeout(100);
}

const face: Face = {
  id: "town-card",
  name: faceName,
  regions: [
    {
      id: "roll",
      kind: "field",
      x: 2,
      y: 1,
      width: 86,
      height: 24,
      fieldAttributeId: "rolls",
      style: {
        size: 16,
        weight: "bold",
        align: "center",
        valign: "middle",
        colorBy: "colour",
        fill: true,
      },
    },
    {
      id: "name",
      kind: "title",
      x: 2,
      y: 26,
      width: 86,
      height: 18,
      fieldAttributeId: null,
      style: { size: 10, weight: "bold", align: "center", valign: "middle" },
    },
    {
      id: "symbol",
      kind: "field",
      x: 2,
      y: 45,
      width: 24,
      height: 12,
      fieldAttributeId: "symbol",
      style: { size: 12, align: "center", valign: "middle" },
    },
    {
      id: "cost",
      kind: "field",
      x: 64,
      y: 45,
      width: 24,
      height: 12,
      fieldAttributeId: "cost",
      style: { size: 12, weight: "bold", align: "center", valign: "middle" },
    },
    {
      id: "rules",
      kind: "text",
      x: 2,
      y: 58,
      width: 86,
      height: 64,
      fieldAttributeId: null,
      style: { size: 3.4, align: "left", valign: "top" },
    },
  ],
};

const landmarkFace: Face = {
  id: "landmark",
  name: landmarkFaceName,
  regions: [
    {
      id: "cost",
      kind: "field",
      x: 2,
      y: 1,
      width: 86,
      height: 24,
      fieldAttributeId: "cost",
      style: {
        size: 16,
        weight: "bold",
        align: "center",
        valign: "middle",
        fill: true,
        color: "#1B1E27",
      },
    },
    {
      id: "name",
      kind: "title",
      x: 2,
      y: 26,
      width: 86,
      height: 18,
      fieldAttributeId: null,
      style: { size: 10, weight: "bold", align: "center", valign: "middle" },
    },
    {
      id: "symbol",
      kind: "field",
      x: 2,
      y: 45,
      width: 24,
      height: 12,
      fieldAttributeId: "symbol",
      style: { size: 12, align: "center", valign: "middle" },
    },
    {
      id: "rules",
      kind: "text",
      x: 2,
      y: 58,
      width: 86,
      height: 64,
      fieldAttributeId: null,
      style: { size: 3.4, align: "left", valign: "top" },
    },
  ],
};

async function setColourValues(page: Page): Promise<void> {
  const colours: Record<string, string> = {
    blue: "#2457C5",
    red: "#C2272D",
    green: "#2B7A2B",
    purple: "#6F3CC3",
    landmark: "#5A6072",
  };
  for (const [name, colour] of Object.entries(colours)) {
    await properties(page)
      .getByRole("button", { name: `Colour of ${name}`, exact: true })
      .first()
      .click();
    const field = page.getByRole("textbox", { name: "Colour", exact: true }).last();
    await field.fill(colour);
    await field.blur();
    await page.keyboard.press("Escape");
  }
}

async function buildFace(page: Page, face: Face): Promise<void> {
  await setPaper(page, face);
  await selectTree(page, face.name);
  await page
    .getByRole("group", { name: "Add a region", exact: true })
    .getByRole("button", { name: regionButton(face.regions[0]!), exact: true })
    .click();
  await setRegion(page, face.regions[0]!);
  if (face.name === faceName) {
    await setColourMode(page);
    await setColourValues(page);
  }
  for (const region of face.regions.slice(1)) {
    await selectTree(page, face.name);
    await page
      .getByRole("group", { name: "Add a region", exact: true })
      .getByRole("button", { name: regionButton(region), exact: true })
      .click();
    await setRegion(page, region);
  }
}

async function setPaper(page: Page, face: Face): Promise<void> {
  await selectTree(page, face.name);
  await fill(page, "Background", "#FFFFFF");
  await fill(page, "Second colour", face.name === landmarkFaceName ? "#1B1E27" : "#D9DCE4");
  await choosePicture(page, "Plain");
}

/** Build the table and cards in Design, then merge the handwritten rules. */
export async function buildTown(page: Page): Promise<Project> {
  await loadEmptyTable(page);
  await selectTree(page, "Project");
  await fill(page, "Name", "Dice town");
  await fill(page, "Description", "Build a town and finish four landmarks first.");
  await fill(page, "From", 2);
  await fill(page, "To", 4);
  await fill(page, "Width", 1000);
  await fill(page, "Height", 650);
  await selectTree(page, "Table layout");
  await fill(page, "Name", "Dice town table");
  await configureZones(page);
  await addCardFace(page, faceName);
  await addCardFace(page, landmarkFaceName);
  await pasteCards(page);
  await sizeCards(page);
  await expandCards(page);
  await addLandmarkStates(page);
  await addDice(page);
  const table = await exportProject(page);
  await placeCards(page, table);
  const builtTable = await exportProject(page);
  const merged = mergeRules(builtTable, townRules);
  await importProject(page, merged, { hook: true });
  await configureOtherPlaces(page);
  await buildFace(page, face);
  await buildFace(page, landmarkFace);
  return exportProject(page);
}
