import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Point, Project } from "@web-bg/engine";
import { samples } from "../src/samples/index.js";
import { createDiceProject } from "../test/fixtures/diceProject.js";
import { createHexProject } from "../test/fixtures/hexProject.js";
import { templates } from "../src/templates/index.js";
import { hitTest } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import type { Box } from "../src/table/layout.js";
import { autoplay } from "./autoplay.js";
import { clearCanvasTexts, installCanvasTextRecorder } from "./canvasText.js";
import {
  canvasGeometry,
  clickCanvasPoint,
  designScene,
  expectNoDocumentScrolling,
  importProject,
  exposedDesignPoint,
  loadEditor,
  openDesign,
  openPlay,
  openProjectMenu,
  openSample,
  setPlayers,
} from "./helpers.js";
import {
  expectNoForbiddenPanels,
  properties,
  selectTree,
  tree,
} from "./design-acceptance-helpers.js";

test.use({ reducedMotion: "reduce" });
test.setTimeout(180_000);

test.beforeEach(async ({ page }) => {
  await installCanvasTextRecorder(page);
});

interface AuditRule {
  ids: string[];
  names: Readonly<Record<string, readonly string[]>>;
}

type NameMap = Map<string, Set<string>>;

interface VisibleEntry {
  text: string;
  kind: string;
  exact: boolean;
}

const engineWords = [
  "component move",
  "phase",
  "host component",
  "role granted",
  "derived value",
  "standing rule",
  "seat",
  "Apply",
];

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function collectIds(value: unknown, ids: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectIds(item, ids);
    return;
  }
  if (!record(value)) return;
  if (typeof value.id === "string" && value.id.length > 0) ids.add(value.id);
  for (const child of Object.values(value)) collectIds(child, ids);
}

function addName(names: NameMap, id: string, name: string): void {
  const current = names.get(id) ?? new Set<string>();
  current.add(name);
  names.set(id, current);
}

function collectNames(value: unknown, names: NameMap): void {
  if (Array.isArray(value)) {
    for (const item of value) collectNames(item, names);
    return;
  }
  if (!record(value)) return;
  if (typeof value.id === "string" && value.id.length > 0) {
    for (const key of ["name", "title", "label"] as const) {
      if (typeof value[key] === "string") addName(names, value.id, value[key]);
    }
  }
  for (const child of Object.values(value)) collectNames(child, names);
}

function auditRule(project: Project, seatCount: number): AuditRule {
  const ids = new Set<string>();
  const names: NameMap = new Map();
  collectIds(project, ids);
  collectNames(project, names);
  const typeNames = { board: "Board", card: "Card", token: "Token", die: "Die" } as const;
  for (const piece of project.componentDefinitions) {
    addName(names, piece.id, typeNames[piece.type]);
    if (piece.appearance?.kind === "card") addName(names, piece.id, piece.appearance.front.title);
  }
  for (const layout of project.layouts) {
    for (const zone of layout.zones) {
      const definition = project.zoneDefinitions.find(
        (candidate) => candidate.id === zone.definitionId,
      );
      if (definition !== undefined) addName(names, zone.id, definition.name);
    }
    for (const component of layout.components) {
      const definition = project.componentDefinitions.find(
        (candidate) => candidate.id === component.definitionId,
      );
      if (definition?.name !== undefined) addName(names, component.id, definition.name);
    }
  }
  const seatIds = Array.from({ length: seatCount }, (_, index) => `s${index + 1}`);
  for (const seatId of seatIds) ids.add(seatId);
  for (const id of [...ids]) {
    if (id.includes("::")) continue;
    for (const seatId of seatIds) ids.add(`${id}::${seatId}`);
  }
  const named: Record<string, readonly string[]> = {};
  for (const [id, values] of names) {
    named[id] = [...values];
    for (const seatId of seatIds) named[`${id}::${seatId}`] = [...values];
  }
  return { ids: [...ids], names: named };
}

function escaped(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wholeWord(text: string, word: string, ignoreCase = false): boolean {
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])${escaped(word)}(?![\\p{L}\\p{N}_])`,
    ignoreCase ? "iu" : "u",
  );
  return pattern.test(text);
}

/** Only the complete name registered for this ID excuses a match, never another name containing it. */
function allowedId(id: string, rule: AuditRule, text: string): boolean {
  return rule.names[id]?.some((name) => wholeWord(text, name, true)) ?? false;
}

async function visibleEntries(page: Page): Promise<VisibleEntry[]> {
  return page.evaluate(() => {
    const entries: { text: string; kind: string; exact: boolean }[] = [
      { text: document.body.innerText, kind: "visible text", exact: false },
    ];
    for (const element of document.querySelectorAll("*")) {
      if (element.getClientRects().length === 0) continue;
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") continue;
      for (const attribute of ["aria-label", "title", "alt"] as const) {
        const value = element.getAttribute(attribute);
        if (value !== null && value.length > 0) {
          entries.push({ text: value, kind: attribute, exact: true });
        }
      }
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        if (element.value.length > 0) {
          entries.push({ text: element.value, kind: "input value", exact: true });
        }
      }
      if (element.children.length === 0) {
        const text = element.textContent?.trim();
        if (text !== undefined && text.length > 0) {
          entries.push({ text, kind: "element text", exact: true });
        }
      }
    }
    for (const text of window.__canvasTexts ?? []) {
      if (text.length > 0) entries.push({ text, kind: "canvas text", exact: true });
    }
    return entries;
  });
}

async function audit(page: Page, rule: AuditRule, place: string): Promise<void> {
  const entries = await visibleEntries(page);
  await clearCanvasTexts(page);
  for (const entry of entries) {
    if (entry.exact) {
      for (const id of rule.ids) {
        if (!wholeWord(entry.text, id) || allowedId(id, rule, entry.text)) continue;
        throw new Error(
          `ID ${JSON.stringify(id)} in ${entry.kind} ${JSON.stringify(entry.text)} at ${place}.`,
        );
      }
    }
    for (const word of engineWords) {
      if (!wholeWord(entry.text, word, true)) continue;
      throw new Error(
        `Engine word ${JSON.stringify(word)} in ${entry.kind} ` +
          `${JSON.stringify(entry.text)} at ${place}.`,
      );
    }
  }
}

async function openLogDetails(page: Page, rule: AuditRule, place: string): Promise<void> {
  await page.getByRole("tab", { name: "Log", exact: true }).click();
  const details = page.locator('[aria-label^="Details for "]:visible').first();
  if ((await details.count()) === 0) return;
  await details.click();
  await audit(page, rule, `${place}, log details`);
}

async function inspectPanels(page: Page, rule: AuditRule, place: string): Promise<void> {
  await page.getByRole("tab", { name: "Log", exact: true }).click();
  for (const name of ["Table", "Rules"]) {
    const tab = page.getByRole("tab", { name, exact: true });
    if ((await tab.count()) === 0) continue;
    await tab.click();
    await audit(page, rule, `${place}, ${name} tab`);
  }
  await page.getByRole("tab", { name: "Log", exact: true }).click();
  const viewMenu = page.getByRole("button", { name: "Whose view to show", exact: true });
  if ((await viewMenu.count()) > 0) {
    await viewMenu.click();
    await audit(page, rule, `${place}, player view menu`);
    await page.getByRole("menuitem", { name: "Follow whoever's turn it is", exact: true }).click();
  }
}

function exposedPoint(
  scene: Scene,
  box: Box,
  matches: (item: SceneItem | null) => boolean,
): Point | null {
  for (const x of [0.5, 0.2, 0.8, 0.1, 0.9, 0.35, 0.65]) {
    for (const y of [0.5, 0.2, 0.8, 0.1, 0.9]) {
      const point = { x: box.x + box.width * x, y: box.y + box.height * y };
      if (matches(hitTest(scene, point))) return point;
    }
  }
  return null;
}

async function hoverItems(
  page: Page,
  kind: "piece" | "zone",
  rule: AuditRule,
  place: string,
): Promise<void> {
  const scene = await page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    return getScene();
  });
  const canvas = page.getByRole("img", { name: "Game table" });
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("The game table has no bounds.");
  const candidates = scene.items.filter((item) => {
    if (!("box" in item)) return false;
    if (kind === "zone") return item.kind === "zone" || item.kind === "label";
    return item.kind === "piece" && item.piece.componentId !== null && item.piece.back === null;
  });
  let hovered = 0;
  for (const item of candidates) {
    if (!("box" in item)) continue;
    const point =
      item.kind === "label"
        ? { x: item.box.x + item.box.width / 2, y: item.box.y + item.box.height / 2 }
        : exposedPoint(scene, item.box, (candidate) => candidate?.id === item.id);
    if (point === null) continue;
    await page.mouse.move(bounds.x + point.x, bounds.y + point.y);
    await page.waitForTimeout(450);
    if ((await page.getByRole("tooltip").count()) === 0) continue;
    hovered += 1;
    await audit(page, rule, `${place}, ${kind} tooltip ${hovered}`);
    if (hovered === 3) break;
  }
  expect(hovered).toBeGreaterThan(0);
}

function seatCounts(project: Project): number[] {
  if (project.seatRange === undefined) return [2];
  const { minimum, maximum } = project.seatRange;
  return Array.from({ length: maximum - minimum + 1 }, (_, index) => minimum + index);
}

for (const sample of samples) {
  const project = sample.load();
  for (const seatCount of seatCounts(project)) {
    test(`${sample.name}, ${seatCount} players: no internal IDs or engine words`, async ({
      page,
    }) => {
      const rule = auditRule(project, seatCount);
      const place = `${sample.name}, ${seatCount} players`;
      await loadEditor(page);
      await openSample(page, sample.name);
      await openPlay(page);
      if (seatCounts(project).length > 1) await setPlayers(page, seatCount);
      await expectNoDocumentScrolling(page);
      await audit(page, rule, `${place}, start`);
      await openLogDetails(page, rule, `${place}, start`);
      const result = await autoplay(page, {
        maxMoves: 25,
        seed: 42,
        onStep: async (current, moves) => audit(current, rule, `${place}, move ${moves}`),
      });
      await audit(page, rule, `${place}, after play (${result.moves} moves)`);
      await inspectPanels(page, rule, place);
      await hoverItems(page, "piece", rule, place);
      await hoverItems(page, "zone", rule, place);
      await expectNoDocumentScrolling(page);
    });
  }
}

interface DesignCase {
  name: string;
  project: Project;
}

const designCases: DesignCase[] = [
  ...samples.map((sample) => ({
    name: sample.name,
    project: sample.load(),
  })),
  ...templates
    .filter((template) => template.id !== "empty-table")
    .map((template) => ({
      name: template.name,
      project: template.load(),
    })),
];

async function openDesignCase(page: Page, item: DesignCase): Promise<void> {
  await loadEditor(page, { fixture: false });
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await dialog.waitFor({ state: "visible", timeout: 3000 });
  await dialog.getByRole("button", { name: item.name, exact: true }).click();
  const discard = page.getByRole("dialog", { name: "Discard your changes?", exact: true });
  if ((await discard.count()) > 0) {
    await discard.getByRole("button", { name: "Discard and open", exact: true }).click();
  }
  await expect(
    page.getByRole("button", { name: `Project: ${item.name}`, exact: true }),
  ).toBeVisible();
  await openDesign(page);
}

async function closeTransient(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  const dialog = page.getByRole("dialog").last();
  if ((await dialog.count()) === 0 || !(await dialog.isVisible())) return;
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
  if ((await close.count()) > 0) await close.click();
  else if ((await cancel.count()) > 0) await cancel.click();
}

async function auditMenus(page: Page, rule: AuditRule, place: string): Promise<void> {
  const selector =
    'button[aria-haspopup="menu"]:visible, [role="combobox"]:visible, ' +
    '[aria-haspopup="listbox"]:visible';
  const count = await page.locator(selector).count();
  for (let index = 0; index < count; index += 1) {
    const target = page.locator(selector).nth(index);
    if (!(await target.isVisible())) continue;
    await target.click({ force: true, timeout: 5000 });
    await page.waitForTimeout(40);
    await audit(page, rule, `${place}, menu ${index + 1}`);
    await closeTransient(page);
  }
}

async function auditDialogs(
  page: Page,
  project: Project,
  rule: AuditRule,
  place: string,
): Promise<void> {
  await openProjectMenu(page);
  await page.getByRole("menuitem", { name: "New project…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await dialog.waitFor({ state: "visible" });
  await audit(page, rule, `${place}, New project dialog`);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  const zoneName = project.zoneDefinitions[0]?.name;
  if (zoneName !== undefined) {
    await selectTree(page, zoneName);
    const row = tree(page).getByRole("button", { name: zoneName, exact: true });
    await row.dblclick();
    await audit(page, rule, `${place}, rename dialog`);
    await page.keyboard.press("Escape");
  }
}

const kindLabels = {
  card: "Cards",
  token: "Tokens",
  die: "Dice",
  board: "Boards",
} as const;

async function selectSheetPiece(
  page: Page,
  project: Project,
  rowIndex: number,
  shift: boolean,
  rule: AuditRule,
  place: string,
): Promise<void> {
  const type = project.componentDefinitions.some((piece) => piece.type === "card")
    ? "card"
    : project.componentDefinitions[0]!.type;
  const pieces = project.componentDefinitions.filter((piece) => piece.type === type);
  if (pieces[rowIndex] === undefined) return;
  await page.getByRole("tab", { name: "Pieces", exact: true }).click();
  const kinds = page.getByRole("radiogroup", { name: "Piece kind", exact: true });
  await kinds.getByText(new RegExp(`^${kindLabels[type]} \\(`)).click();
  const grid = page.getByRole("grid", { name: "Pieces", exact: true });
  const cell = grid.getByRole("gridcell", {
    name: new RegExp(`^Name, row ${rowIndex + 1}:`),
  });
  await cell.click(shift ? { modifiers: ["Shift"] } : {});
  await audit(page, rule, `${place}, ${shift ? "several" : "one"} piece selection`);
}

async function selectPlaced(page: Page, rule: AuditRule, place: string): Promise<void> {
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await page.getByRole("img", { name: "Game table", exact: true }).waitFor();
  const scene = await designScene(page);
  const candidates = scene.items.filter((item) => item.kind === "piece").reverse();
  for (const candidate of candidates) {
    if (candidate.kind !== "piece" || candidate.piece.componentId === null) continue;
    const id = candidate.piece.componentId;
    let point: Point | null = null;
    try {
      point = exposedDesignPoint(
        scene,
        candidate.box,
        (item) => item?.kind === "piece" && item.piece.componentId === id,
      );
    } catch {
      continue;
    }
    await clickCanvasPoint(page, await canvasGeometry(page), point);
    await audit(page, rule, `${place}, placed piece selection`);
    return;
  }
  throw new Error(`${place}: no exposed placed piece was available.`);
}

async function selectCardFaceAndRegion(
  page: Page,
  project: Project,
  rule: AuditRule,
  place: string,
): Promise<void> {
  const face = project.cardLayouts?.[0];
  if (face === undefined) return;
  await selectTree(page, face.name);
  await audit(page, rule, `${place}, card face selection`);
  const region = properties(page).locator("[class*='regionButton']").first();
  if ((await region.count()) === 0) return;
  await region.click();
  await audit(page, rule, `${place}, region selection`);
}

async function auditDesignTooltips(page: Page, rule: AuditRule, place: string): Promise<void> {
  for (const name of ["Select (V)", "Draw a zone (R)", "Draw a free shape (P)"]) {
    const button = page.getByRole("button", { name, exact: true });
    await button.hover();
    await page.waitForTimeout(450);
    if ((await page.getByRole("tooltip").count()) > 0) {
      await audit(page, rule, `${place}, ${name} tooltip`);
    }
  }
}

async function auditDesignCase(page: Page, item: DesignCase): Promise<void> {
  const project = item.project;
  const seatCount = Math.max(2, project.seatRange?.maximum ?? 2);
  const rule = auditRule(project, seatCount);
  const place = `${item.name}, Design`;
  await openDesignCase(page, item);
  await audit(page, rule, `${place}, start`);
  await auditMenus(page, rule, place);
  await auditDialogs(page, project, rule, place);

  await selectTree(page, "Project");
  await audit(page, rule, `${place}, project selection`);
  await selectSheetPiece(page, project, 0, false, rule, place);
  await auditMenus(page, rule, place);
  await selectSheetPiece(page, project, 1, true, rule, place);

  const zone = project.zoneDefinitions[0];
  if (zone !== undefined) {
    await selectTree(page, zone.name);
    await audit(page, rule, `${place}, zone selection`);
  }
  const layout = project.layouts[0];
  if (layout !== undefined) {
    await selectTree(page, layout.name);
    await audit(page, rule, `${place}, layout selection`);
  }
  await selectPlaced(page, rule, place);
  await selectCardFaceAndRegion(page, project, rule, place);

  for (const surface of ["Table", "Pieces", "Card faces"]) {
    await page.getByRole("tab", { name: surface, exact: true }).click();
    await audit(page, rule, `${place}, ${surface} surface`);
    await auditMenus(page, rule, `${place}, ${surface} surface`);
  }
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await auditDesignTooltips(page, rule, place);
  await expectNoDocumentScrolling(page);
  await expectNoForbiddenPanels(page);
}

for (const item of designCases) {
  test(`${item.name}: Design hides IDs in every surface and selection`, async ({ page }) => {
    await auditDesignCase(page, item);
  });
}

async function openDiceFixture(page: Page, project: Project): Promise<void> {
  await loadEditor(page, { fixture: false });
  await importProject(page, project, { hook: true });
  const dialog = page.getByRole("dialog", { name: "New project" });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  }
  await expect(
    page.getByRole("button", { name: `Project: ${project.name}`, exact: true }),
  ).toBeVisible();
}

test("Grid cell fields and the leave-out mode hide internal IDs", async ({ page }) => {
  const project = createHexProject(7, "progress");
  const rule = auditRule(project, 2);
  await openDiceFixture(page, project);
  await openDesign(page);
  await selectTree(page, "Board");
  await audit(page, rule, "Hex fixture, grid cell fields");
  await auditMenus(page, rule, "Hex fixture, grid cell fields");
  await page.getByRole("button", { name: "Leave out cells", exact: true }).click();
  await audit(page, rule, "Hex fixture, leave-out cell keyboard proxies");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expectNoForbiddenPanels(page);
});

test("Dice fixture sheets and choices hide internal IDs", async ({ page }) => {
  const project = createDiceProject();
  const rule = auditRule(project, 2);
  await openDiceFixture(page, project);
  await openPlay(page);
  await audit(page, rule, "Dice fixture, Play start");
  const point = await page.evaluate(() => {
    const item = window
      .__tableScene?.()
      .items.find(
        (candidate) =>
          candidate.kind === "sheetCell" &&
          candidate.rowId === "fours" &&
          candidate.seatId === "s1",
      );
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Game table"]');
    if (item?.kind !== "sheetCell" || canvas === null) return null;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: bounds.x + item.box.x + item.box.width / 2,
      y: bounds.y + item.box.y + item.box.height / 2,
    };
  });
  if (point !== null) {
    await page.mouse.move(point.x, point.y);
    await page.waitForTimeout(450);
    if ((await page.getByRole("tooltip").count()) > 0) {
      await audit(page, rule, "Dice fixture, sheet tooltip");
    }
  }
  await auditMenus(page, rule, "Dice fixture, Play menus");
  await openDesign(page);
  await selectTree(page, "Score sheet");
  await audit(page, rule, "Dice fixture, sheet selection");
  await auditMenus(page, rule, "Dice fixture, Design menus");
  await expectNoDocumentScrolling(page);
});
