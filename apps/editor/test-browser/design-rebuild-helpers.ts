import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import type {
  CardRegionDefinition,
  CardSide,
  ComponentDefinition,
  ComponentType,
  Project,
  ZoneDefinition,
} from "@web-bg/engine";

import { cellName } from "../src/cellNames.js";
import { outlineDetails } from "../src/design/edits/gridRules.js";

import { formatTable } from "../src/design/sheet/paste.js";
import {
  choose,
  choosePicture,
  chooseRadio,
  fill,
  properties,
  selectTree,
  setSwitch,
  tree,
} from "./design-acceptance-helpers.js";

const kindLabels: readonly { type: ComponentType; label: string }[] = [
  { type: "card", label: "Cards" },
  { type: "token", label: "Tokens" },
  { type: "die", label: "Dice" },
  { type: "board", label: "Boards" },
];

const shapeLabels = {
  pawn: "Pawn",
  meeple: "Meeple",
  cross: "Cross",
  ring: "Ring",
  disc: "Disc",
  square: "Square",
  cube: "Cube",
  cylinder: "Cylinder",
  crown: "Crown",
  custom: "Free shape",
} as const;

function label(value: string): string {
  return value[0]!.toUpperCase() + value.slice(1);
}

function attributeName(project: Project, id: string): string {
  for (const piece of project.componentDefinitions) {
    const attribute = piece.attributes.find((candidate) => candidate.id === id);
    if (attribute !== undefined) return attribute.name;
  }
  for (const attribute of [...project.attributes, ...(project.seatAttributes ?? [])]) {
    if (attribute.id === id) return attribute.name;
  }
  throw new Error(`Unknown attribute ${id}.`);
}

function regionButtons(page: Page): Locator {
  return page.locator("[class*='regionButton']");
}

async function openSheetKind(page: Page, kind: string): Promise<Locator> {
  await page.getByRole("tab", { name: "Pieces", exact: true }).click();
  const kinds = page.getByRole("radiogroup", { name: "Piece kind", exact: true });
  await kinds.getByText(new RegExp(`^${kind} \\(`)).click();
  const grid = page.getByRole("grid", { name: "Pieces", exact: true });
  await expect(grid).toBeVisible();
  return grid;
}

async function restoreNames(page: Page, original: Project): Promise<void> {
  for (const { type, label: kind } of kindLabels) {
    const pieces = original.componentDefinitions.filter(
      (piece) => piece.type === type && piece.name !== undefined,
    );
    if (pieces.length === 0) continue;
    const grid = await openSheetKind(page, kind);
    const text = formatTable([["Name"], ...pieces.map((piece) => [piece.name ?? ""])]);
    await page.evaluate((value) => navigator.clipboard.writeText(value), text);
    await grid.focus();
    await page.keyboard.press("Control+v");
    await expect(page.getByText("Paste problems", { exact: true })).toHaveCount(0);
  }
}

async function expandPieceGroups(page: Page): Promise<void> {
  const expand = tree(page).getByRole("button", { name: /^Expand / });
  for (let guard = 0; guard < 20 && (await expand.count()) > 0; guard += 1) {
    await expand.first().click();
  }
  if ((await expand.count()) > 0) throw new Error("Could not expand every piece group.");
}

async function restoreTokenLooks(page: Page, original: Project): Promise<void> {
  await expandPieceGroups(page);
  for (const piece of original.componentDefinitions) {
    if (piece.type !== "token" || piece.appearance?.kind !== "token") continue;
    if (piece.name === undefined) continue;
    await selectTree(page, piece.name);
    await choosePicture(page, shapeLabels[piece.appearance.shape]);
    await fill(page, "Colour", piece.appearance.color);
    if (piece.appearance.customShape !== null) {
      throw new Error(`Custom token shape ${piece.name} needs a pointer-exact rebuild.`);
    }
  }
}

async function restoreAttributeAudiences(page: Page, original: Project): Promise<void> {
  for (const { type, label: kind } of kindLabels) {
    const pieces = original.componentDefinitions.filter((piece) => piece.type === type);
    const attributes = new Map<string, ComponentDefinition["attributes"][number]>();
    for (const piece of pieces) {
      for (const attribute of piece.attributes) {
        if (attribute.audience !== undefined && !attributes.has(attribute.id)) {
          attributes.set(attribute.id, attribute);
        }
      }
    }
    for (const attribute of attributes.values()) {
      const audiences = new Set(
        pieces.map(
          (piece) => piece.attributes.find((candidate) => candidate.id === attribute.id)?.audience,
        ),
      );
      if (audiences.size !== 1) {
        throw new Error(`Attribute ${attribute.name} has different audiences on one column.`);
      }
      await openSheetKind(page, kind);
      await page
        .getByRole("button", { name: `Actions for ${attribute.name}`, exact: true })
        .first()
        .click();
      if (attribute.audience === "helper") {
        await page.getByRole("menuitem", { name: "Players see this: yes", exact: true }).click();
      } else {
        await page.getByRole("menuitem", { name: "Players see this: yes", exact: true }).click();
        await page
          .getByRole("button", { name: `Actions for ${attribute.name}`, exact: true })
          .first()
          .click();
        await page.getByRole("menuitem", { name: "Players see this: no", exact: true }).click();
      }
    }
  }
}

async function restoreStateSides(page: Page, original: Project): Promise<void> {
  await expandPieceGroups(page);
  for (const piece of original.componentDefinitions) {
    if (piece.name === undefined) continue;
    for (const [index, state] of piece.states.entries()) {
      if (state.side === undefined) continue;
      await selectTree(page, piece.name);
      if (state.side === "front") await choose(page, "Shows", "Back", index);
      await choose(page, "Shows", label(state.side), index);
      if (state.look !== undefined) {
        await properties(page)
          .getByRole("button", { name: label(state.look), exact: true })
          .nth(index)
          .click();
      }
    }
  }
}

async function setZoneShape(
  page: Page,
  zone: ZoneDefinition,
  shape: { x: number; y: number; width: number; height: number },
  last: boolean,
): Promise<void> {
  if (zone.shape.kind !== "rectangle") return;
  for (const [label, value] of [
    ["X", shape.x],
    ["Y", shape.y],
    ["Width", shape.width],
    ["Height", shape.height],
  ] as const) {
    const fields = properties(page).getByRole("textbox", { name: label, exact: true });
    const field = last ? fields.last() : fields.first();
    await field.fill(String(value));
    await field.blur();
  }
}

async function restoreZoneVisibility(page: Page, original: Project): Promise<void> {
  const maximum = original.seatRange?.maximum;
  if (
    maximum !== undefined &&
    original.zoneDefinitions.some((zone) => zone.otherPlaces !== undefined)
  ) {
    await selectTree(page, "Project");
    await fill(page, "Width", original.table.width);
    await fill(page, "Height", original.table.height);
    await fill(page, "To", maximum);
  }
  for (const zone of original.zoneDefinitions) {
    await selectTree(page, zone.name);
    if (zone.shownInPlay !== undefined) {
      if (zone.shownInPlay === true) await choose(page, "In play", "Never (a helper)");
      const value =
        zone.shownInPlay === false
          ? "Never (a helper)"
          : zone.shownInPlay === "whenNotEmpty"
            ? "Only when something is in it"
            : "Always";
      await choose(page, "In play", value);
    }
    if (zone.stackEqual !== undefined) {
      await setSwitch(page, "Equal pieces on one pile", zone.stackEqual);
    }
    if (zone.topVisible === true) {
      await setSwitch(page, "Everybody sees the top piece", true);
    }
    if (zone.otherPlaces !== undefined) {
      if (zone.shape.kind === "rectangle") {
        await setZoneShape(
          page,
          zone,
          {
            ...zone.shape,
            x: 20,
            y: Math.max(zone.shape.y, zone.shape.height + 8),
            width: Math.min(zone.shape.width, 300),
          },
          false,
        );
      }
      await setSwitch(page, "On the table", true);
      for (const [index, rectangle] of zone.otherPlaces.entries()) {
        for (const [label, value] of [
          ["Width", rectangle.width],
          ["Height", rectangle.height],
          ["Y", rectangle.y],
          ["X", rectangle.x],
        ] as const) {
          const field = properties(page)
            .getByRole("textbox", { name: label, exact: true })
            .nth(index);
          await field.fill(String(value));
          await field.blur();
        }
      }
      await setZoneShape(page, zone, zone.shape, true);
    }
  }
}

async function chooseProjectPicture(page: Page, field: string, assetName: string): Promise<void> {
  const group = properties(page).getByRole("group", { name: field, exact: true });
  await group.getByRole("button", { name: "Project pictures", exact: true }).click();
  await page.getByRole("menuitem", { name: assetName, exact: true }).click();
}

function assetName(project: Project, image: string): string {
  if (!image.startsWith("asset:")) {
    throw new Error(`Picture ${image} is not a project asset and cannot be reused by name.`);
  }
  const id = image.slice("asset:".length);
  const asset = project.assets?.find((candidate) => candidate.id === id);
  if (asset === undefined) throw new Error(`Missing project picture ${id}.`);
  return asset.name;
}

async function restoreProjectPictures(page: Page, original: Project): Promise<void> {
  for (const piece of original.componentDefinitions) {
    if (piece.name === undefined) continue;
    if (piece.appearance?.kind === "board" && piece.appearance.image !== "") {
      await selectTree(page, piece.name);
      await chooseProjectPicture(page, "Picture", assetName(original, piece.appearance.image));
    }
    if (piece.appearance?.kind !== "card") continue;
    for (const side of ["front", "back"] as const) {
      const image = piece.appearance[side].image;
      if (image === null || image === "") continue;
      await selectTree(page, piece.name);
      await chooseProjectPicture(
        page,
        side === "front" ? "Picture on the front" : "Picture on the back",
        assetName(original, image),
      );
    }
  }
}

async function chooseSide(page: Page, side: CardSide): Promise<void> {
  const name = side === "front" ? "Front" : "Back";
  const group = page.getByRole("radiogroup", { name: "Card side", exact: true });
  await group.getByText(name, { exact: true }).click();
  await expect(group.getByRole("radio", { name, exact: true })).toBeChecked();
}

async function restorePaper(page: Page, original: Project): Promise<void> {
  for (const face of original.cardLayouts ?? []) {
    for (const side of ["front", "back"] as const) {
      const users = original.componentDefinitions.filter(
        (piece) => piece.appearance?.kind === "card" && piece.appearance[side].layoutId === face.id,
      );
      if (users.length === 0) continue;
      const styles = users.map((piece) =>
        piece.appearance?.kind === "card" ? piece.appearance[side].style : undefined,
      );
      const first = styles[0];
      if (styles.some((style) => JSON.stringify(style) !== JSON.stringify(first))) {
        throw new Error(`Cards with different paper on ${face.name} ${side} need grouped editing.`);
      }
      if (first === undefined) continue;
      await selectTree(page, face.name);
      await chooseSide(page, side);
      await fill(page, "Background", first.background);
      await fill(page, "Second colour", first.accent);
      await choosePicture(page, label(first.pattern));
    }
  }
}

async function setRegionStyle(
  page: Page,
  original: Project,
  region: CardRegionDefinition,
): Promise<void> {
  const style = region.style;
  if (style === undefined) return;
  if (style.color !== undefined) await fill(page, "Fixed colour", style.color);
  if (style.size !== undefined) {
    const exact = properties(page).getByRole("textbox", {
      name: "Text size, exact",
      exact: true,
    });
    await exact.fill(String(style.size));
    await exact.blur();
    await expect(exact).toHaveValue(String(style.size));
  }
  if (style.weight === "bold") {
    await setSwitch(page, "Bold", false);
    await setSwitch(page, "Bold", true);
  }
  if (style.weight === "regular") {
    await setSwitch(page, "Bold", true);
    await setSwitch(page, "Bold", false);
  }
  if (style.align !== undefined) {
    if (style.align === "center") await chooseRadio(page, "Horizontal", "Left");
    await chooseRadio(page, "Horizontal", label(style.align === "center" ? "centre" : style.align));
  }
  if (style.valign !== undefined) {
    if (style.valign === "middle") await chooseRadio(page, "Vertical", "Top");
    await chooseRadio(page, "Vertical", label(style.valign));
  }
  if (style.rotate === 180) await setSwitch(page, "Upside down", true);
  if (style.rotate === 0) {
    await setSwitch(page, "Upside down", true);
    await setSwitch(page, "Upside down", false);
  }
  if (style.fill === true) await setSwitch(page, "Fill the region", true);
  if (style.colorBy !== undefined) {
    await chooseRadio(page, "Colour mode", "By a value");
    const name = attributeName(original, style.colorBy);
    const fieldIndex = region.kind === "field" ? 1 : 0;
    const field = properties(page)
      .getByRole("combobox", { name: "Attribute", exact: true })
      .nth(fieldIndex);
    const firstAttribute = original.componentDefinitions.flatMap((piece) => piece.attributes)[0];
    if (firstAttribute?.name === name) {
      await expect(field).toHaveValue(name);
    } else {
      await choose(page, "Attribute", name, fieldIndex);
    }
  }
}

async function restoreRegions(page: Page, original: Project): Promise<void> {
  for (const face of original.cardLayouts ?? []) {
    for (const [index, region] of face.regions.entries()) {
      if (region.style === undefined) continue;
      await selectTree(page, face.name);
      await regionButtons(page).nth(index).click();
      await setRegionStyle(page, original, region);
    }
  }
}

async function setValueStyle(
  page: Page,
  original: Project,
  value: string,
  style: { text?: string; symbol?: string; color?: string },
): Promise<void> {
  if (style.text !== undefined && style.symbol !== undefined) {
    throw new Error(`Value ${value} has both text and a symbol, which the editor cannot combine.`);
  }
  if (Object.keys(style).length === 0) {
    throw new Error(`Value ${value} has an empty style, which the editor cannot preserve.`);
  }
  await properties(page)
    .getByRole("button", { name: `Appearance of ${value}`, exact: true })
    .first()
    .click();
  if (style.text !== undefined) {
    const text = page.getByRole("textbox", { name: "Text", exact: true }).last();
    await text.fill(style.text);
    await text.blur();
  }
  if (style.symbol !== undefined) {
    const name = style.symbol.startsWith("asset:")
      ? assetName(original, style.symbol)
      : label(style.symbol);
    await page.getByRole("button", { name, exact: true }).last().click();
  }
  await page.keyboard.press("Escape");
  if (style.color !== undefined) {
    await properties(page)
      .getByRole("button", { name: `Colour of ${value}`, exact: true })
      .first()
      .click();
    const colour = page.getByRole("textbox", { name: "Colour", exact: true }).last();
    await colour.fill(style.color);
    await colour.blur();
    await page.keyboard.press("Escape");
  }
}

async function restoreValueStyles(page: Page, original: Project): Promise<void> {
  for (const face of original.cardLayouts ?? []) {
    for (const [attributeId, values] of Object.entries(face.valueStyles ?? {})) {
      const index = face.regions.findIndex(
        (region) =>
          region.fieldAttributeId === attributeId || region.style?.colorBy === attributeId,
      );
      if (index < 0) {
        throw new Error(`No region on ${face.name} exposes attribute ${attributeId}.`);
      }
      await selectTree(page, face.name);
      await regionButtons(page).nth(index).click();
      for (const [value, style] of Object.entries(values)) {
        await setValueStyle(page, original, value, style);
      }
    }
  }
}

async function restoreCardSymbols(page: Page, original: Project): Promise<void> {
  await expandPieceGroups(page);
  for (const piece of original.componentDefinitions) {
    if (piece.appearance?.kind !== "card") continue;
    const pieceName = piece.name ?? "Card";
    for (const side of ["front", "back"] as const) {
      const icons = piece.appearance[side].icons.flatMap((id) => {
        const icon = piece.icons.find((candidate) => candidate.id === id);
        return icon?.picture === undefined ? [] : [{ icon, id }];
      });
      if (icons.length === 0) continue;
      await selectTree(page, pieceName);
      const group = properties(page)
        .getByText(side === "front" ? "Symbols" : "Back symbols", { exact: true })
        .locator("..");
      for (const [index, { icon }] of icons.entries()) {
        if (icon.picture === undefined) continue;
        const asset = original.assets?.find(
          (candidate) => `asset:${candidate.id}` === icon.picture,
        );
        if (asset === undefined) throw new Error(`Missing symbol picture ${icon.picture}.`);
        const button = group
          .getByRole("button", {
            name: asset.name,
            exact: true,
          })
          .nth(index);
        await button.click();
        await page
          .getByRole("group", { name: "Your pictures", exact: true })
          .getByRole("button", { name: asset.name, exact: true })
          .click();
        await page.keyboard.press("Escape");
      }
    }
  }
}

async function restorePictureColours(page: Page, original: Project): Promise<void> {
  const coloured = (original.assets ?? []).filter((asset) => asset.oneColour === true);
  if (coloured.length === 0) return;
  const card = original.componentDefinitions.find((piece) => piece.type === "card");
  if (card === undefined) throw new Error("A card is needed to edit picture colours.");
  await selectTree(page, card.name ?? "Card");
  await properties(page).getByRole("button", { name: "Add a symbol", exact: true }).click();
  for (const asset of coloured) {
    await page.getByRole("button", { name: `${asset.name} options`, exact: true }).click();
    await page
      .getByRole("menu", { name: `${asset.name} options`, exact: true })
      .getByRole("menuitem", { name: "In one colour", exact: true })
      .click();
  }
  await page.keyboard.press("Escape");
}

function derivedName(project: Project, id: string): string {
  const value = project.derivedValues.find((candidate) => candidate.id === id);
  if (value === undefined) throw new Error(`Unknown derived value ${id}.`);
  return value.name;
}

function actionName(project: Project, id: string): string {
  const action = project.coreActions.find((candidate) => candidate.id === id);
  if (action === undefined) throw new Error(`Unknown action ${id}.`);
  return action.name;
}

async function chooseSheetOption(
  page: Page,
  label: string,
  option: string,
  optionValue: string,
): Promise<void> {
  const field = properties(page).getByRole("combobox", { name: label, exact: true }).first();
  await field.click();
  await page.locator(`[role="option"][value="${optionValue}"]:visible`).last().click();
  await expect(field).toHaveValue(option);
}

async function restoreSheets(page: Page, original: Project): Promise<void> {
  for (const sheet of original.sheets ?? []) {
    await selectTree(page, sheet.name);
    if (sheet.shownInPlay === false) await choose(page, "In play", "Never");
    if (sheet.shownInPlay === true) await choose(page, "In play", "Always");
    for (const [index, row] of sheet.rows.entries()) {
      const number = index + 1;
      await properties(page)
        .getByRole("button", { name: `Open row ${number}`, exact: true })
        .click();
      await fill(page, `Row ${number} label`, row.label);
      await choose(page, "Kind", label(row.kind));
      if (row.kind === "heading") continue;
      if (row.valueId !== undefined) {
        await chooseSheetOption(
          page,
          "Shows",
          `${derivedName(original, row.valueId)} (value)`,
          `value:${row.valueId}`,
        );
      } else if (row.attributeId !== undefined) {
        await chooseSheetOption(
          page,
          "Shows",
          `${attributeName(original, row.attributeId)} (player attribute)`,
          `attribute:${row.attributeId}`,
        );
      }
      if (row.previewId !== undefined) {
        await chooseSheetOption(
          page,
          "While empty shows",
          derivedName(original, row.previewId),
          row.previewId,
        );
      }
      if (row.actionId !== undefined) {
        await chooseSheetOption(
          page,
          "A click plays",
          actionName(original, row.actionId),
          row.actionId,
        );
      }
    }
  }
}

const gridSideLabels = {
  top: "Top",
  bottom: "Bottom",
  left: "Left",
  right: "Right",
} as const;

const outlineLabels = {
  slanted: "Slanted board",
  triangle: "Triangle",
  hexagon: "Hexagon",
  rectangle: "Rectangle",
} as const;

async function restoreGridCells(page: Page, original: Project): Promise<void> {
  for (const zone of original.zoneDefinitions) {
    if (zone.type !== "grid" || zone.grid === undefined) continue;
    await selectTree(page, zone.name);
    const grid = zone.grid;
    if (grid.cells !== undefined) {
      await chooseRadio(page, "Shape", grid.cells === "hex" ? "Six-sided" : "Square");
    }
    const details = outlineDetails(grid);
    if (grid.cells === "hex" && details.kind !== "own") {
      await choose(page, "Outline", outlineLabels[details.kind]);
      if (details.kind === "slanted") {
        await fill(page, "Rows", details.rows);
        await fill(page, "Columns", details.columns);
      } else if (details.kind === "triangle") {
        await fill(page, "Rows", details.rows);
      } else if (details.kind === "hexagon") {
        await fill(page, "Cells per side", details.side);
      } else {
        await fill(page, "Rows", details.rows);
        await fill(page, "Cells per row", details.cellsPerRow);
      }
    } else {
      await fill(page, "Rows", grid.rows);
      await fill(page, "Columns", grid.columns);
    }
    for (const side of ["top", "bottom", "left", "right"] as const) {
      const colour = zone.sides?.[side];
      if (colour !== undefined) await fill(page, gridSideLabels[side], colour);
    }
    if (zone.cellNames !== undefined) {
      await choose(page, "Names of the cells", "Letters and numbers");
      await choose(page, "Row labels", label(zone.cellNames.rows));
      await choose(page, "Column labels", label(zone.cellNames.columns));
      await choose(
        page,
        zone.cellNames.rows === "letters" ? "Row A stands" : "Row 1 stands",
        zone.cellNames.fromBottom === true ? "At the bottom" : "At the top",
      );
    }
    if (details.kind !== "own" || (grid.missing?.length ?? 0) === 0) continue;
    await page.getByRole("button", { name: "Leave out cells", exact: true }).click();
    for (const cell of grid.missing ?? []) {
      const proxy = page.getByRole("button", {
        name: `Leave out ${cellName(zone, cell)}`,
        exact: true,
      });
      await proxy.focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByRole("button", {
          name: `Bring back ${cellName(zone, cell)}`,
          exact: true,
        }),
      ).toHaveAttribute("aria-pressed", "true");
    }
    await page.getByRole("button", { name: "Done", exact: true }).click();
  }
}

export async function rebuildPresentation(page: Page, original: Project): Promise<void> {
  await restoreNames(page, original);
  await restoreTokenLooks(page, original);
  await restoreAttributeAudiences(page, original);
  await restoreStateSides(page, original);
  await restoreZoneVisibility(page, original);
  await restoreGridCells(page, original);
  await restoreProjectPictures(page, original);
  await restoreCardSymbols(page, original);
  await restorePictureColours(page, original);
  await restorePaper(page, original);
  await restoreRegions(page, original);
  await restoreValueStyles(page, original);
  await restoreSheets(page, original);
}
