import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type {
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  ComponentDefinition,
  Project,
  ZoneDefinition,
} from "@web-bg/engine";

import { formatTable } from "../src/design/sheet/paste.js";
import { clickDesignPiece, designScene, importProject, loadEditor } from "./helpers.js";
import { captureProject, compareProjects } from "./design-acceptance-proof.js";
import {
  addCardFace,
  addZone,
  choose,
  choosePicture,
  chooseRadio,
  drag,
  exportProject,
  fill,
  loadEmptyTable,
  properties,
  selectTree,
  setSwitch,
  tree,
} from "./design-acceptance-helpers.js";

export const regicideSample = JSON.parse(
  readFileSync(new URL("../src/samples/regicide.json", import.meta.url), "utf8"),
) as Project;

type Card = ComponentDefinition;
type Region = CardRegionDefinition;
type Face = CardFaceLayoutDefinition;

const cards = regicideSample.componentDefinitions.filter((piece) => piece.type === "card");

function attributeValue(piece: Card, name: string): string {
  return String(piece.attributes.find((attribute) => attribute.name === name)?.defaultValue ?? "");
}

function sampleFaceName(piece: Card): string {
  if (piece.appearance?.kind !== "card") return "Automatic";
  const id = piece.appearance.front.layoutId;
  return regicideSample.cardLayouts?.find((face) => face.id === id)?.name ?? "Automatic";
}

function sampleCardText(piece: Card): string {
  return piece.appearance?.kind === "card" ? piece.appearance.front.text : "";
}

function cardPasteText(): string {
  return formatTable([
    ["Name", "Suit", "Rank", "Value", "Attack", "Health", "Text", "card face"],
    ...cards.map((piece) => [
      piece.name ?? "",
      attributeValue(piece, "Suit"),
      attributeValue(piece, "Rank"),
      attributeValue(piece, "Value"),
      attributeValue(piece, "Attack"),
      attributeValue(piece, "Health"),
      sampleCardText(piece),
      sampleFaceName(piece),
    ]),
  ]);
}

function zoneKind(zone: ZoneDefinition): string {
  if (zone.type === "stack") return "Pile";
  if (zone.type === "pool") return "Group";
  if (zone.type === "row") return "Row";
  if (zone.type === "grid") return "Grid";
  if (zone.type === "track") return "Track";
  return "Hand";
}

function visibilityName(zone: ZoneDefinition): string {
  if (zone.visibility === "hidden-from-all") return "Nobody";
  if (zone.visibility === "owner-only") return "Its player";
  return "Everybody";
}

function shownName(zone: ZoneDefinition): string {
  if (zone.shownInPlay === false) return "Never (a helper)";
  if (zone.shownInPlay === "whenNotEmpty") return "Only when something is in it";
  return "Always";
}

async function openSheet(page: Page) {
  await page.getByRole("tab", { name: "Pieces", exact: true }).click();
  const grid = page.getByRole("grid", { name: "Pieces", exact: true });
  await expect(grid).toBeVisible();
  return grid;
}

async function pasteCards(page: Page): Promise<void> {
  const grid = await openSheet(page);
  await page.evaluate((text) => navigator.clipboard.writeText(text), cardPasteText());
  await grid.focus();
  await page.keyboard.press("Control+v");
  await expect(page.getByText("Cards (54)", { exact: true })).toBeVisible();
  await expect(page.getByText("Created 54 pieces.", { exact: true })).toBeVisible();
  await expect(page.getByText("Paste problems", { exact: true })).toHaveCount(0);
}

async function selectAllCards(page: Page): Promise<void> {
  const grid = await openSheet(page);
  await grid.getByRole("gridcell").first().click();
  await page.keyboard.press("Control+a");
  await expect(properties(page).getByText("54 pieces", { exact: true })).toBeVisible();
}

async function setBackFace(page: Page): Promise<void> {
  await selectAllCards(page);
  await choose(page, "Back card face", "Card back");
}

async function deleteAutomaticFaces(page: Page): Promise<void> {
  for (const name of ["Automatic card face", "Automatic back"]) {
    const row = tree(page).getByRole("button", { name, exact: true });
    if ((await row.count()) === 0) continue;
    await row.hover();
    await tree(page)
      .getByRole("button", { name: `Actions for ${name}`, exact: true })
      .click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("dialog");
    if ((await dialog.count()) > 0) {
      throw new Error(`The automatic face ${name} is still in use.`);
    }
  }
}

function regionButton(region: Region): string {
  if (region.kind === "field") return "Value";
  if (region.kind === "title") return "Name";
  if (region.kind === "text") return "Text";
  if (region.kind === "image") return "Picture";
  return "Symbol";
}

function attributeName(id: string): string {
  for (const piece of cards) {
    const attribute = piece.attributes.find((candidate) => candidate.id === id);
    if (attribute !== undefined) return attribute.name;
  }
  throw new Error(`Unknown sample attribute ${id}.`);
}

function regionAttributeName(region: Region): string {
  return region.fieldAttributeId === null ? "" : attributeName(region.fieldAttributeId);
}

function regionButtons(page: Page) {
  return page.locator("[class*='regionButton']");
}

async function cardPoint(page: Page, faceName: string, x: number, y: number) {
  const canvas = page.getByRole("img", { name: `${faceName} card face`, exact: true });
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("The card face canvas has no bounds.");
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

async function dragFirstRegion(page: Page, faceName: string): Promise<void> {
  const point = await cardPoint(page, faceName, 10, 6);
  const before = await properties(page)
    .getByRole("textbox", { name: "X", exact: true })
    .inputValue();
  await drag(page, point, { x: point.x + 20, y: point.y + 20 });
  await expect
    .poll(async () =>
      properties(page).getByRole("textbox", { name: "X", exact: true }).inputValue(),
    )
    .not.toBe(before);
  const handle = page.getByRole("button", { name: "Right edge of Value region", exact: true });
  const box = await handle.boundingBox();
  if (box === null) throw new Error("The region resize handle has no bounds.");
  const oldWidth = await properties(page)
    .getByRole("textbox", { name: "Width", exact: true })
    .inputValue();
  await drag(
    page,
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    { x: box.x + box.width / 2 + 20, y: box.y + box.height / 2 },
  );
  await expect
    .poll(async () =>
      properties(page).getByRole("textbox", { name: "Width", exact: true }).inputValue(),
    )
    .not.toBe(oldWidth);
}

async function setTextSize(page: Page, value: number): Promise<void> {
  const exact = properties(page).getByRole("textbox", { name: "Text size, exact", exact: true });
  await exact.fill(String(value));
  await exact.blur();
  await expect(exact).toHaveValue(String(value));
}

async function setRegion(page: Page, region: Region, dragFirst: boolean, faceName: string) {
  if (dragFirst) await dragFirstRegion(page, faceName);
  if (region.kind === "field") await choose(page, "Attribute", regionAttributeName(region));
  await fill(page, "X", 0);
  await fill(page, "Y", 0);
  await fill(page, "Width", region.width);
  await fill(page, "Height", region.height);
  await fill(page, "X", region.x);
  await fill(page, "Y", region.y);
  if (region.style?.size !== undefined) await setTextSize(page, region.style.size);
  await setSwitch(page, "Bold", region.style?.weight === "bold");
  if (region.style?.align !== undefined) {
    const label = region.style.align === "center" ? "Centre" : region.style.align;
    await chooseRadio(page, "Horizontal", label[0]!.toUpperCase() + label.slice(1));
  }
  if (region.style?.valign !== undefined) {
    const label = region.style.valign === "middle" ? "Middle" : region.style.valign;
    await chooseRadio(page, "Vertical", label[0]!.toUpperCase() + label.slice(1));
  }
  await setSwitch(page, "Upside down", region.style?.rotate === 180);
  if (region.style?.colorBy !== undefined) {
    await chooseRadio(page, "Colour mode", "By a value");
    const colourAttribute = properties(page)
      .getByRole("combobox", { name: "Attribute", exact: true })
      .nth(1);
    await expect(colourAttribute).toHaveValue(attributeName(region.style.colorBy));
  }
}

async function buildFace(page: Page, face: Face): Promise<void> {
  await selectTree(page, face.name);
  for (const [index, region] of face.regions.entries()) {
    if (index > 0) await selectTree(page, face.name);
    await page
      .getByRole("group", { name: "Add a region", exact: true })
      .getByRole("button", { name: regionButton(region), exact: true })
      .click();
    await setRegion(page, region, face.name === "Number card" && index === 0, face.name);
  }
}

async function setPaper(page: Page, face: Face, side: "front" | "back"): Promise<void> {
  const users = cards.filter((piece) => {
    if (piece.appearance?.kind !== "card") return false;
    const id = piece.appearance[side].layoutId;
    return regicideSample.cardLayouts?.find((candidate) => candidate.id === id)?.name === face.name;
  });
  const example = users[0];
  if (example?.appearance?.kind !== "card") return;
  await selectTree(page, face.name);
  const sideName = side === "back" ? "Back" : "Front";
  const sideGroup = page.getByRole("radiogroup", { name: "Card side", exact: true });
  await sideGroup.getByText(sideName, { exact: true }).click();
  await expect(sideGroup.getByRole("radio", { name: sideName, exact: true })).toBeChecked();
  const style = example.appearance[side].style;
  if (style === undefined) return;
  await fill(page, "Background", style.background);
  await fill(page, "Second colour", style.accent);
  const pattern =
    style.pattern === "plain" ? "Plain" : style.pattern[0]!.toUpperCase() + style.pattern.slice(1);
  await choosePicture(page, pattern);
}

async function setValueStyles(page: Page, face: Face): Promise<void> {
  if (face.valueStyles === undefined) return;
  await selectTree(page, face.name);
  await regionButtons(page).first().click();
  const suits = face.valueStyles.suit;
  if (suits !== undefined) {
    for (const [suit, style] of Object.entries(suits)) {
      await properties(page)
        .getByRole("button", { name: `Appearance of ${suit}`, exact: true })
        .first()
        .click();
      if (style.symbol !== undefined) {
        const name = `${style.symbol[0]!.toUpperCase()}${style.symbol.slice(1)}`;
        await page.getByRole("button", { name, exact: true }).last().click();
      }
      await page.keyboard.press("Escape");
      await properties(page)
        .getByRole("button", { name: `Colour of ${suit}`, exact: true })
        .first()
        .click();
      if (style.color !== undefined) {
        const colour = page.getByRole("textbox", { name: "Colour", exact: true }).last();
        await colour.fill(style.color);
        await colour.blur();
      }
      await page.keyboard.press("Escape");
    }
  }
  const ranks = face.valueStyles.rank;
  if (ranks !== undefined) {
    for (const [rank, style] of Object.entries(ranks)) {
      await properties(page)
        .getByRole("button", { name: `Appearance of ${rank}`, exact: true })
        .first()
        .click();
      if (style.text !== undefined) {
        const text = page.getByRole("textbox", { name: "Text", exact: true }).last();
        await text.fill(style.text);
        await text.blur();
      }
      await page.keyboard.press("Escape");
    }
  }
}

async function addJesterSymbol(page: Page): Promise<void> {
  const grid = await openSheet(page);
  const scroller = grid.locator("..");
  await scroller.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  const names = grid.getByRole("gridcell", { name: /^Name, row \d+: Jester$/ });
  await expect(names).toHaveCount(2);
  await names.first().click();
  await page.keyboard.press("Shift+ArrowDown");
  await expect(properties(page).getByText("2 pieces", { exact: true })).toBeVisible();
  await properties(page).getByRole("button", { name: "Add a symbol", exact: true }).click();
  await page
    .getByRole("group", { name: "Symbols", exact: true })
    .getByRole("button", { name: "Star", exact: true })
    .click();
}

async function exerciseFaceDownState(page: Page): Promise<void> {
  await selectAllCards(page);
  await properties(page).getByRole("button", { name: "Add a state", exact: true }).click();
  await fill(page, "State 1", "Face down");
  await choose(page, "Shows", "Back");

  const current = await exportProject(page);
  const castleDefinition = current.zoneDefinitions.find((zone) => zone.name === "Castle deck");
  const castleInstance = current.layouts[0]?.zones.find(
    (zone) => zone.definitionId === castleDefinition?.id,
  );
  if (castleInstance === undefined) throw new Error("The Castle deck layout zone is missing.");
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  const scene = await designScene(page);
  const castle = scene.items.find(
    (item) => item.kind === "zone" && item.zoneId === castleInstance.id,
  );
  if (castle?.kind !== "zone") throw new Error("The Castle deck is missing from the Design scene.");
  const top = scene.items
    .filter((item) => item.kind === "piece" && item.piece.zoneId === castleInstance.id)
    .at(-1);
  if (top?.kind !== "piece" || top.piece.componentId === null) {
    throw new Error("No placed card is available for the Face down check.");
  }
  await clickDesignPiece(page, top.piece.componentId);
  await choose(page, "State", "Face down");
  await expect
    .poll(async () => {
      const current = await designScene(page);
      const piece = current.items.find(
        (item) => item.kind === "piece" && item.piece.componentId === top.piece.componentId,
      );
      return piece?.kind === "piece" ? piece.piece.face : null;
    })
    .toBe("back");
  await choose(page, "State", "Front");

  await selectAllCards(page);
  await properties(page)
    .getByRole("button", { name: "Remove state Face down", exact: true })
    .click();
}

export async function buildRegicideZones(page: Page): Promise<void> {
  await loadEmptyTable(page);
  await selectTree(page, "Project");
  await fill(page, "From", 1);
  await fill(page, "To", 4);
  await fill(page, "Width", regicideSample.table.width);
  await fill(page, "Height", regicideSample.table.height);

  for (const zone of regicideSample.zoneDefinitions) {
    await addZone(page, zoneKind(zone), zone.name);
    await chooseRadio(page, "Who sees it", visibilityName(zone));
    await setSwitch(page, "Per player", zone.perSeat);
    await choose(page, "In play", shownName(zone));
    if (zone.shape.kind === "rectangle") {
      await fill(page, "X", zone.shape.x);
      await fill(page, "Y", zone.shape.y);
      await fill(page, "Width", zone.shape.width);
      await fill(page, "Height", zone.shape.height);
    }
  }
}

export async function buildRegicideCards(page: Page): Promise<void> {
  for (const face of regicideSample.cardLayouts ?? []) await addCardFace(page, face.name);
  await pasteCards(page);
  await setBackFace(page);
  await deleteAutomaticFaces(page);
}

export async function buildRegicide(page: Page): Promise<Project> {
  await buildRegicideZones(page);
  await buildRegicideCards(page);
  await addJesterSymbol(page);
  await exerciseFaceDownState(page);
  const faceOrder = ["Number card", "Jester card", "Card back", "Enemy card"];
  for (const name of faceOrder) {
    const face = regicideSample.cardLayouts?.find((candidate) => candidate.name === name);
    if (face === undefined) throw new Error(`Missing sample card face ${name}.`);
    await buildFace(page, face);
    await setPaper(page, face, "front");
    await setPaper(page, face, "back");
    await setValueStyles(page, face);
  }
  return exportProject(page);
}

function escaped(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Compare a face-down card made in Design with the same state prepared in the sample. */
export async function checkFaceDownPicture(page: Page): Promise<void> {
  await loadEditor(page);
  await importProject(page, regicideSample);
  const layout = regicideSample.layouts[0];
  if (layout === undefined) throw new Error("The Regicide layout is missing.");
  const tavern = layout.zones.find(
    (zone) =>
      regicideSample.zoneDefinitions.find((definition) => definition.id === zone.definitionId)
        ?.name === "Tavern deck",
  );
  const instanceId = tavern?.componentIds.at(-1);
  if (instanceId === undefined) throw new Error("The Tavern deck has no top card.");
  const instance = layout.components.find((component) => component.id === instanceId);
  const definition = regicideSample.componentDefinitions.find(
    (candidate) => candidate.id === instance?.definitionId,
  );
  if (definition?.name === undefined) throw new Error("The top card has no name.");

  const grid = await openSheet(page);
  const scroller = grid.locator("..");
  await scroller.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await grid
    .getByRole("gridcell", {
      name: new RegExp(`^Name, row \\d+: ${escaped(definition.name)}$`),
    })
    .click();
  await properties(page).getByRole("button", { name: "Add a state", exact: true }).click();
  await fill(page, "State 1", "Face down");
  await choose(page, "Shows", "Back");
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await clickDesignPiece(page, instanceId);
  await choose(page, "State", "Face down");
  const built = await exportProject(page);
  const builtDefinition = built.componentDefinitions.find(
    (candidate) => candidate.name === definition.name,
  );
  const builtState = builtDefinition?.states.find((state) => state.name === "Face down");
  if (builtState === undefined) throw new Error("The face-down state was not created.");

  const reference = structuredClone(regicideSample);
  const referenceDefinition = reference.componentDefinitions.find(
    (candidate) => candidate.name === definition.name,
  );
  if (referenceDefinition === undefined) throw new Error("The sample card is missing.");
  referenceDefinition.states.push(structuredClone(builtState));
  const referenceInstance = reference.layouts[0]?.components.find(
    (component) => component.id === instanceId,
  );
  if (referenceInstance === undefined) throw new Error("The sample placed card is missing.");
  referenceInstance.state = builtState.id;

  const builtPictures = await captureProject(page);
  await importProject(page, reference);
  const referencePictures = await captureProject(page);
  await compareProjects(page, builtPictures, referencePictures, "design-face-down");
}
