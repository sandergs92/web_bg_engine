import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Point, Project } from "@web-bg/engine";
import { samples } from "../src/samples/index.js";
import { hitTest } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import type { Box } from "../src/table/layout.js";
import { autoplay } from "./autoplay.js";
import {
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
  openSample,
  setPlayers,
} from "./helpers.js";

test.use({ reducedMotion: "reduce" });
test.setTimeout(180_000);

interface AuditRule {
  ids: string[];
  names: string[];
}

interface VisibleEntry {
  text: string;
  kind: string;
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

function collectNames(value: unknown, names: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectNames(item, names);
    return;
  }
  if (!record(value)) return;
  for (const key of ["name", "title", "label"] as const) {
    if (typeof value[key] === "string") names.add(value[key]);
  }
  for (const child of Object.values(value)) collectNames(child, names);
}

function auditRule(project: Project, seatCount: number): AuditRule {
  const ids = new Set<string>();
  const names = new Set<string>(["Board", "Card", "Token", "Die"]);
  collectIds(project, ids);
  collectNames(project, names);
  const seatIds = Array.from({ length: seatCount }, (_, index) => `s${index + 1}`);
  for (const seatId of seatIds) ids.add(seatId);
  for (const id of [...ids]) {
    if (id.includes("::")) continue;
    for (const seatId of seatIds) ids.add(`${id}::${seatId}`);
  }
  return { ids: [...ids], names: [...names] };
}

function escaped(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wholeWord(text: string, word: string): boolean {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])${escaped(word)}(?![\\p{L}\\p{N}_])`, "iu");
  return pattern.test(text);
}

function allowedId(id: string, names: readonly string[]): boolean {
  const ordinaryWord = /^[A-Za-z]+$/.test(id);
  return names.some(
    (name) => wholeWord(name, id) && (ordinaryWord || name.toLowerCase() === id.toLowerCase()),
  );
}

async function visibleEntries(page: Page): Promise<VisibleEntry[]> {
  return page.evaluate(() => {
    const entries: { text: string; kind: string }[] = [
      { text: document.body.innerText, kind: "visible text" },
    ];
    for (const element of document.querySelectorAll("*")) {
      if (element.getClientRects().length === 0) continue;
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") continue;
      for (const attribute of ["aria-label", "title", "alt"] as const) {
        const value = element.getAttribute(attribute);
        if (value !== null && value.length > 0) entries.push({ text: value, kind: attribute });
      }
    }
    return entries;
  });
}

async function audit(page: Page, rule: AuditRule, place: string): Promise<void> {
  const entries = await visibleEntries(page);
  for (const entry of entries) {
    for (const id of rule.ids) {
      if (!wholeWord(entry.text, id) || allowedId(id, rule.names)) continue;
      throw new Error(
        `ID ${JSON.stringify(id)} in ${entry.kind} ${JSON.stringify(entry.text)} at ${place}.`,
      );
    }
    for (const word of engineWords) {
      if (!wholeWord(entry.text, word)) continue;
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
