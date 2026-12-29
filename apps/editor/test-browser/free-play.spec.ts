// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import { Buffer } from "node:buffer";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";
import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import { loadEditor, openPlay, openProjectMenu } from "./helpers.js";
import { canvasTexts, clearCanvasTexts, installCanvasTextRecorder } from "./canvasText.js";

test.use({ reducedMotion: "reduce" });
test.setTimeout(180_000);

function freePlayProject(): Project {
  const project = createDefaultProject();
  project.name = "Free play proof";
  const card = project.componentDefinitions.find((candidate) => candidate.type === "card")!;
  card.name = "Hidden card name";
  delete card.appearance;
  project.cardLayouts = [];
  const layout = project.layouts[0]!;
  layout.components = layout.components.filter((component) => component.id !== "card");
  layout.components.push(
    {
      id: "hidden-bottom",
      definitionId: card.id,
      zoneId: "stack",
      position: 0,
      cell: null,
      state: null,
      owner: null,
      attributes: [],
      childZoneIds: [],
    },
    {
      id: "hidden-top",
      definitionId: card.id,
      zoneId: "stack",
      position: 1,
      cell: null,
      state: null,
      owner: null,
      attributes: [],
      childZoneIds: [],
    },
  );
  layout.zones.find((zone) => zone.id === "hand")!.componentIds = [];
  layout.zones.find((zone) => zone.id === "stack")!.componentIds = ["hidden-bottom", "hidden-top"];
  const stack = project.zoneDefinitions.find((zone) => zone.id === "stack")!;
  stack.visibility = "hidden-from-all";
  stack.name = "Draw pile";
  return project;
}

async function importProject(page: Page, project: Project): Promise<void> {
  await openProjectMenu(page);
  await page.locator('input[accept=".json"]').setInputFiles({
    name: "free-play.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(
    page.getByRole("button", { name: "Project: Free play proof", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
}

test("free play keeps hidden pile identities private and bundles Inter", async ({ page }) => {
  await installCanvasTextRecorder(page);
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!/^https?:/.test(url)) return;
    if (new URL(url).origin !== "http://127.0.0.1:4173") externalRequests.push(url);
  });
  await loadEditor(page);
  await importProject(page, freePlayProject());
  await openPlay(page);
  await clearCanvasTexts(page);
  await expect(page.getByText("Free play", { exact: true })).toBeVisible();
  await expect(page.getByText("Move any piece.", { exact: true })).toBeVisible();
  await expect(page.getByText("to act", { exact: true })).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.fonts.check('400 16px "Inter Variable"')))
    .toBe(true);

  const privateData = await page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    return { dom: document.body.innerHTML, scene: JSON.stringify(getScene()) };
  });
  for (const hidden of ["hidden-top", "hidden-bottom", "Hidden card name"]) {
    expect(privateData.dom).not.toContain(hidden);
    expect(privateData.scene).not.toContain(hidden);
  }
  for (const text of await canvasTexts(page)) expect(text).not.toContain("Hidden card name");

  const draw = page.getByRole("button", { name: "Draw from Draw pile", exact: true });
  await expect(draw).toBeVisible();
  await draw.focus();
  await expect(page.getByRole("tooltip")).toContainText("Press S to shuffle");
  await page.keyboard.press("s");
  const canvas = page.getByRole("img", { name: "Game table" });
  const canvasBox = await canvas.boundingBox();
  const drawBox = await draw.boundingBox();
  const poolBox = await page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    const zone = getScene().items.find((item) => item.kind === "zone" && item.zoneId === "pool");
    if (zone?.kind !== "zone") throw new Error("The pool zone is unavailable.");
    return zone.box;
  });
  if (canvasBox === null || drawBox === null) throw new Error("The table has no bounds.");
  await page.mouse.move(drawBox.x + drawBox.width / 2, drawBox.y + drawBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    canvasBox.x + poolBox.x + poolBox.width / 2,
    canvasBox.y + poolBox.y + poolBox.height / 2,
    { steps: 8 },
  );
  await page.mouse.up();
  await expect(page.getByRole("button", { name: /Hidden card name/ }).first()).toBeVisible();
  const remainingDraw = await draw.boundingBox();
  if (remainingDraw === null) throw new Error("The remaining draw proxy has no bounds.");
  await page.mouse.click(
    remainingDraw.x + remainingDraw.width / 2,
    remainingDraw.y + remainingDraw.height / 2,
  );
  await expect(page.getByRole("button", { name: /Hidden card name/ }).first()).toBeVisible();
  expect(externalRequests).toEqual([]);
});
