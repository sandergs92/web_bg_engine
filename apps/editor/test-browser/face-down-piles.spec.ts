import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Project } from "@web-bg/engine";
import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import {
  canvasGeometry,
  clientPoint,
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
} from "./helpers.js";

function literal(value: unknown) {
  return { kind: "literal" as const, value };
}

function faceDownProject(): Project {
  const project = createDefaultProject();
  project.name = "Face-down grid proof";
  const grid = project.zoneDefinitions.find((zone) => zone.id === "grid")!;
  grid.type = "grid";
  grid.grid = { rows: 3, columns: 4 };
  grid.visibility = "public";
  grid.shape = { kind: "rectangle", x: 300, y: 20, width: 280, height: 240 };
  const card = project.componentDefinitions.find((definition) => definition.id === "card")!;
  card.name = "Hidden card";
  card.states = [{ id: "back", name: "Back", side: "back" }];
  if (card.appearance?.kind === "card") {
    card.appearance.front.title = "Secret front";
    card.appearance.back.title = "Public back";
    card.appearance.back.text = "Private back text";
    card.appearance.back.icons = ["icon-sword"];
    card.appearance.back.fields = { rank: 7 };
  }
  const layout = project.layouts[0]!;
  layout.zones = layout.zones.filter((zone) => zone.id === "grid" || zone.id === "pool");
  project.zoneDefinitions = project.zoneDefinitions.filter(
    (zone) => zone.id === "grid" || zone.id === "pool",
  );
  layout.components = [];
  for (const component of layout.components) component.childZoneIds = [];
  for (const zone of project.zoneDefinitions) zone.adjacency = [];
  const ids = [
    ...Array.from({ length: 11 }, (_, index) => `face-${index}`),
    "face-extra",
    "face-11",
  ];
  layout.zones.find((zone) => zone.id === "grid")!.componentIds = ids;
  layout.zones.find((zone) => zone.id === "pool")!.componentIds = [];
  for (const [index, id] of ids.entries()) {
    layout.components.push({
      id,
      definitionId: card.id,
      zoneId: "grid",
      position: index,
      cell: index < 11 ? { row: Math.floor(index / 4), column: index % 4 } : { row: 2, column: 3 },
      state: "back",
      owner: null,
      attributes: [],
      childZoneIds: [],
    });
  }
  project.coreActions = [
    {
      id: "move-hidden",
      name: "Move hidden",
      condition: literal(true),
      cost: literal(null),
      moves: ids
        .filter((id) => id !== "face-11")
        .map((id) => ({
          type: "component.move",
          payload: {
            componentId: literal(id),
            toZoneId: literal("pool"),
            position: literal(null),
            cell: literal(null),
          },
        })),
      effectTemplateId: null,
      budgetExempt: true,
      sourceId: "source-rulebook",
    },
  ];
  project.derivedValues = [];
  return project;
}

async function dismissNewProject(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "New project" });
  if ((await dialog.count()) === 0) return;
  await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  await expect(dialog).toHaveCount(0);
}

async function loadFaceDown(page: Page): Promise<void> {
  await loadEditor(page, { fixture: false });
  await page.waitForFunction(() => typeof window.__openTestProject === "function");
  await page.evaluate(async (project) => {
    await window.__openTestProject!(project);
  }, faceDownProject());
  const discard = page.getByRole("dialog", { name: "Discard your changes?" });
  if (await discard.isVisible()) {
    await discard.getByRole("button", { name: "Discard and open", exact: true }).click();
  }
  await expect(
    page.getByRole("button", { name: "Project: Face-down grid proof", exact: true }),
  ).toBeVisible();
  await dismissNewProject(page);
  await openPlay(page);
  await dismissNewProject(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__tableScene?.()
            .items.some((item) => item.kind === "zone" && item.zoneId === "grid") ?? false,
      ),
    )
    .toBe(true);
}

async function scene(page: Page) {
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    return getScene();
  });
}

async function proxyIndex(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
) {
  return page.locator('[data-table-proxy="true"]').evaluateAll((elements, expected) => {
    return elements.findIndex((element) => {
      const candidate = element as HTMLButtonElement;
      return (
        Math.abs(Number.parseFloat(candidate.style.left) - expected.x) < 1 &&
        Math.abs(Number.parseFloat(candidate.style.top) - expected.y) < 1 &&
        Math.abs(Number.parseFloat(candidate.style.width) - expected.width) < 1 &&
        Math.abs(Number.parseFloat(candidate.style.height) - expected.height) < 1
      );
    });
  }, box);
}

async function clickPiece(page: Page, row: number, column: number): Promise<string> {
  const current = await scene(page);
  const piece = current.items.find(
    (item) =>
      item.kind === "piece" &&
      item.piece.zoneId === "grid" &&
      item.piece.cell?.row === row &&
      item.piece.cell.column === column &&
      item.piece.pileTop !== false,
  );
  if (piece?.kind !== "piece") throw new Error(`Missing piece at ${row},${column}`);
  const geometry = await canvasGeometry(page);
  const point = clientPoint(geometry, {
    x: piece.box.x + piece.box.width / 2,
    y: piece.box.y + piece.box.height / 2,
  });
  await page.mouse.click(point.x, point.y);
  return piece.piece.key;
}

async function gridKeys(page: Page): Promise<string[]> {
  const current = await scene(page);
  return current.items.flatMap((item) =>
    item.kind === "piece" && item.piece.zoneId === "grid" ? [item.piece.key] : [],
  );
}

async function clickPool(page: Page, beforeKeys: readonly string[]): Promise<void> {
  const current = await scene(page);
  const zone = current.items.find((item) => item.kind === "zone" && item.zoneId === "pool");
  if (zone?.kind !== "zone") throw new Error("Missing pool");
  const geometry = await canvasGeometry(page);
  for (const [x, y] of [
    [0.5, 0.5],
    [0.2, 0.2],
    [0.8, 0.8],
    [0.2, 0.8],
    [0.8, 0.2],
  ]) {
    const point = clientPoint(geometry, {
      x: zone.box.x + zone.box.width * x,
      y: zone.box.y + zone.box.height * y,
    });
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(100);
    const after = await scene(page);
    const gridKeys = after.items.flatMap((item) =>
      item.kind === "piece" && item.piece.zoneId === "grid" ? [item.piece.key] : [],
    );
    if (gridKeys.length < beforeKeys.length) return;
  }
  throw new Error("Could not click the pool target");
}

async function dragPiece(page: Page, row: number, column: number): Promise<string> {
  const current = await scene(page);
  const piece = current.items.find(
    (item) =>
      item.kind === "piece" &&
      item.piece.zoneId === "grid" &&
      item.piece.cell?.row === row &&
      item.piece.cell.column === column &&
      item.piece.pileTop !== false,
  );
  if (piece?.kind !== "piece") throw new Error(`Missing drag piece at ${row},${column}`);
  const geometry = await canvasGeometry(page);
  const start = clientPoint(geometry, {
    x: piece.box.x + piece.box.width / 2,
    y: piece.box.y + piece.box.height / 2,
  });
  const zone = current.items.find((item) => item.kind === "zone" && item.zoneId === "pool");
  if (zone?.kind !== "zone") throw new Error("Missing pool");
  const end = clientPoint(geometry, {
    x: zone.box.x + zone.box.width / 2,
    y: zone.box.y + zone.box.height / 2,
  });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
  return piece.piece.key;
}

test("plays offered face-down cards by click, Enter and drag, including a lower offered piece", async ({
  page,
}) => {
  await loadFaceDown(page);
  await clickPiece(page, 0, 0);
  const firstCount = (await gridKeys(page)).length;
  await clickPool(page, await gridKeys(page));
  await expect.poll(async () => (await gridKeys(page)).length < firstCount).toBe(true);

  const secondKey = await clickPiece(page, 0, 1);
  const secondCount = (await gridKeys(page)).length;
  const secondProxy = await proxyIndex(
    page,
    (await scene(page)).items.find((item) => item.kind === "piece" && item.piece.key === secondKey)!
      .box,
  );
  const proxies = page.locator('[data-table-proxy="true"]');
  await proxies.nth(secondProxy).focus();
  await page.keyboard.press("Enter");
  const poolProxy = await proxyIndex(
    page,
    (await scene(page)).items.find((item) => item.kind === "zone" && item.zoneId === "pool")!.box,
  );
  await proxies.nth(poolProxy).focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await gridKeys(page)).length < secondCount).toBe(true);

  const thirdCount = (await gridKeys(page)).length;
  await dragPiece(page, 0, 2);
  await expect.poll(async () => (await gridKeys(page)).length < thirdCount).toBe(true);

  await clickPiece(page, 2, 3);
  const lowerCount = (await gridKeys(page)).length;
  await clickPool(page, await gridKeys(page));
  await expect.poll(async () => (await gridKeys(page)).length < lowerCount).toBe(true);
  const remaining = await scene(page);
  expect(
    remaining.items.some(
      (item) =>
        item.kind === "piece" &&
        item.piece.zoneId === "grid" &&
        item.piece.cell?.row === 2 &&
        item.piece.cell.column === 3,
    ),
  ).toBe(true);
  expect(await page.content()).not.toContain("Secret front");
  expect(await page.content()).not.toContain("Private back text");
  await expectNoDocumentScrolling(page);
});
