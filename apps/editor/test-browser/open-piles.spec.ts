import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ComponentInstance, Expression, Project, ZoneDefinition } from "@web-bg/engine";
import type { Box } from "../src/table/layout.js";
import type { Scene } from "../src/table/scene.js";
import { createOpenPilesMapProject } from "../test/fixtures/openPilesMapProject.js";
import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import { setTheme } from "./design-acceptance-helpers.js";
import {
  canvasGeometry,
  clientPoint,
  expectNoDocumentScrolling,
  importProject,
  loadEditor,
  openPlay,
} from "./helpers.js";

test.setTimeout(300_000);
test.use({ reducedMotion: "reduce" });

function literal(value: unknown): Expression {
  return { kind: "literal", value } as Expression;
}

function addOffTableCard(project: Project): void {
  const base = project.componentDefinitions.find((definition) => definition.id === "public-card");
  const action = project.coreActions[0];
  const layout = project.layouts[0];
  if (base === undefined || action === undefined || layout === undefined) {
    throw new Error("Missing off-table fixture");
  }
  const definition = structuredClone(base);
  definition.id = "vault-card";
  definition.name = "Vault card";
  if (definition.appearance?.kind === "card") definition.appearance.front.title = "Vault card";
  const vault: ZoneDefinition = {
    id: "vault",
    name: "Vault",
    type: "pool",
    shape: { kind: "rectangle", x: 570, y: 400, width: 100, height: 40 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
    shownInPlay: false,
  };
  const component: ComponentInstance = {
    id: "vault-card",
    definitionId: "vault-card",
    zoneId: "vault",
    position: layout.components.length,
    cell: null,
    state: null,
    owner: null,
    attributes: [],
    childZoneIds: [],
  };
  project.componentDefinitions.push(definition);
  project.zoneDefinitions.push(vault);
  layout.zones.push({
    id: "vault",
    definitionId: "vault",
    seatId: null,
    componentIds: ["vault-card"],
  });
  layout.components.push(component);
  action.moves.push({
    type: "component.move",
    payload: {
      componentId: literal("vault-card"),
      toZoneId: literal("area-1"),
      position: literal(null),
      cell: literal(null),
    },
  });
}

async function dismissNewProject(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "New project" });
  if ((await dialog.count()) === 0) return;
  await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  await expect(dialog).toHaveCount(0);
}

async function loadOpenPilesMap(
  page: Page,
  count: number,
  play: boolean,
  project: Project = createOpenPilesMapProject(count),
): Promise<void> {
  await loadEditor(page, { fixture: false });
  await importProject(page, project, { hook: true });
  await dismissNewProject(page);
  if (play) await openPlay(page);
  await dismissNewProject(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__tableScene?.()
            .items.some((item) => item.kind === "zone" && item.zoneId === "area-1") ?? false,
      ),
    )
    .toBe(true);
}

async function expectCanvasStable(page: Page): Promise<void> {
  let previous: string | null = null;
  await expect
    .poll(async () => {
      const current = await page.evaluate(() => {
        const canvas = document.querySelector("canvas");
        return canvas === null ? null : canvas.toDataURL();
      });
      const stable = current !== null && current === previous;
      previous = current;
      return stable;
    })
    .toBe(true);
}

async function currentScene(page: Page): Promise<Scene> {
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    return getScene();
  });
}

async function proxyIndex(page: Page, box: Box): Promise<number> {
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

async function clickProxy(page: Page, proxy: ReturnType<Page["locator"]>): Promise<void> {
  const box = await proxy.boundingBox();
  if (box === null) throw new Error("Missing table proxy");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test("opens the owner's pile by mouse and keyboard and redacts it for other seats", async ({
  page,
}) => {
  await loadOpenPilesMap(page, 2, true);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Discard",
    exact: true,
  });
  await expect(trigger).toBeVisible();
  const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
  await clickProxy(page, trigger);
  await expect(list).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveText([
    "Top Player 1 · Top",
    "Lower two Player 1",
    "Lower one Player 1",
  ]);
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await trigger.focus();
  await page.keyboard.press("Space");
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);

  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 2" })
    .click();
  await expect(
    page.getByRole("button", { name: "Look through Player 1's Discard", exact: true }),
  ).toHaveCount(0);
  const scene = await currentScene(page);
  const json = JSON.stringify(scene);
  const html = await page.content();
  for (const hidden of [
    "lower-one-s1",
    "lower-two-s1",
    "Lower one Player 1",
    "Lower two Player 1",
  ]) {
    expect(json).not.toContain(hidden);
    expect(html).not.toContain(hidden);
  }
  const top = scene.items.find(
    (item) =>
      item.kind === "piece" &&
      item.piece.zoneId === "discard::s1" &&
      item.piece.componentId === "top-s1",
  );
  if (top?.kind !== "piece") throw new Error("Missing the other player's open top");
  const point = clientPoint(await canvasGeometry(page), {
    x: top.box.x + top.box.width / 2,
    y: top.box.y + top.box.height / 2,
  });
  await page.mouse.move(point.x, point.y);
  await expect(page.getByRole("tooltip")).toContainText("Top Player 1");
  const labels = await page
    .locator("[data-table-proxy]")
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label") ?? ""));
  expect(labels.join("\n")).not.toMatch(/lower-one|lower-two|discard::|area-[1-8]/);
});

test("moves a public top card and keeps the log free of lower-card identities", async ({
  page,
}) => {
  await loadOpenPilesMap(page, 2, true);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 2" })
    .click();
  const scene = await currentScene(page);
  const top = scene.items.find(
    (item) =>
      item.kind === "piece" &&
      item.piece.zoneId === "discard::s1" &&
      item.piece.componentId === "top-s1",
  );
  if (top?.kind !== "piece") throw new Error("Missing the public top card");
  const index = await proxyIndex(page, top.box);
  expect(index).toBeGreaterThanOrEqual(0);
  await clickProxy(page, page.locator('[data-table-proxy="true"]').nth(index));
  const target = page.getByRole("button", { name: "Move Top Player 1 to A1", exact: true });
  await expect(target).toBeVisible();
  await target.focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__tableScene?.()
            .items.some(
              (item) =>
                item.kind === "piece" &&
                item.piece.zoneId === "area-1" &&
                item.piece.componentId === "top-s1",
            ) ?? false,
      ),
    )
    .toBe(true);
  const log = page.getByRole("complementary", { name: "Play sidebar" });
  await expect(log).toContainText("Top Player 1");
  await expect(log).not.toContainText("Lower one Player 1");
  await expect(log).not.toContainText("Lower two Player 1");
});

test("selects a card in Look through and then chooses a place in free play", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  project.coreActions = [];
  await loadOpenPilesMap(page, 2, true, project);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  const choices = page.getByRole("region", { name: "Card choices" });
  await expect(choices).toHaveCount(0);
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Discard",
    exact: true,
  });
  await clickProxy(page, trigger);
  const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
  await expect(list).toBeVisible();
  await expect(list.getByText("Top Player 1", { exact: true })).toBeVisible();
  const choice = list.getByRole("button", { name: "Lower one Player 1", exact: true });
  await expect(choice).toBeVisible();
  await choice.click();
  await expect(list).toHaveCount(0);
  const destination = page.getByRole("button", {
    name: "Move Lower one Player 1 to A1",
    exact: true,
  });
  await destination.focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__tableScene?.()
            .items.some(
              (item) =>
                item.kind === "piece" &&
                item.piece.zoneId === "area-1" &&
                item.piece.componentId === "lower-one-s1",
            ) ?? false,
      ),
    )
    .toBe(true);
});

test("offers different covered moves to one place as separate row buttons", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  const action = project.coreActions[0];
  if (action === undefined) throw new Error("Missing proof action");
  const original = action.moves.find((move) => {
    const id = move.payload.componentId;
    return id?.kind === "literal" && id.value === "lower-one-s1";
  });
  if (original === undefined) throw new Error("Missing lower-card move");
  action.moves = [
    { ...original, label: "Put lower first" },
    {
      ...original,
      label: "Put lower at zero",
    },
    {
      ...original,
      label: "Put lower elsewhere",
      payload: { ...original.payload, toZoneId: literal("area-2") },
    },
  ];
  await loadOpenPilesMap(page, 2, true, project);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Discard",
    exact: true,
  });
  await clickProxy(page, trigger);
  const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
  const row = list.getByRole("listitem").filter({ hasText: "Lower one Player 1" });
  const first = row.getByRole("button", { name: "Put lower first", exact: true });
  const second = row.getByRole("button", { name: "Put lower at zero", exact: true });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await expect(row.getByRole("button", { name: "Lower one Player 1", exact: true })).toBeVisible();
  await second.click();
  await expect(list).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__tableScene?.()
            .items.some(
              (item) =>
                item.kind === "piece" &&
                item.piece.zoneId === "area-1" &&
                item.piece.componentId === "lower-one-s1",
            ) ?? false,
      ),
    )
    .toBe(true);
});

for (const faceDown of [false, true]) {
  test(`moves the ${faceDown ? "face-down " : ""}top card from its row in free play`, async ({
    page,
  }) => {
    const project = createOpenPilesMapProject(2);
    project.coreActions = [];
    if (faceDown) {
      const definition = project.componentDefinitions.find((entry) => entry.id === "top-s1")!;
      definition.states = [{ id: "turned", name: "Turned", side: "back" }];
      project.layouts[0]!.components.find((entry) => entry.id === "top-s1")!.state = "turned";
    }
    await loadOpenPilesMap(page, 2, true, project);
    await page
      .locator('[aria-label="Players"]')
      .getByRole("button")
      .filter({ hasText: "Player 1" })
      .click();
    await clickProxy(
      page,
      page.getByRole("button", { name: "Look through Player 1's Discard", exact: true }),
    );
    const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
    await list.getByRole("listitem").nth(0).getByRole("button").click();
    await expect(list).toHaveCount(0);
    const destination = page.getByRole("button", { name: /^Move .* to A1$/ });
    await destination.focus();
    await page.keyboard.press("Enter");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window
              .__tableScene?.()
              .items.filter((item) => item.kind === "piece" && item.piece.zoneId === "discard::s1")
              .map((item) => (item.kind === "piece" ? item.piece.pileCount : undefined)) ?? [],
        ),
      )
      .toContain(2);
  });
}

test("ticks covered cards for a choice of several and still offers their own moves", async ({
  page,
}) => {
  const project = createOpenPilesMapProject(2);
  const [action] = project.coreActions;
  if (action === undefined) throw new Error("Missing action");
  action.moves.push({
    type: "custom.pick",
    label: "Pick two cards",
    payload: {},
    select: {
      field: "cards",
      of: literal(["lower-one-s1", "lower-two-s1"]),
      minimum: literal(2),
      maximum: literal(2),
      label: "Cards to pick",
    },
  });
  await loadOpenPilesMap(page, 2, true, project);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  const pick = page.getByRole("button", { name: "Pick two cards", exact: true });
  // The first two cards are proposed.
  await expect(pick).toBeEnabled();
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Discard",
    exact: true,
  });
  await clickProxy(page, trigger);
  const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
  const one = list.getByRole("checkbox", { name: "Lower one Player 1", exact: true });
  const two = list.getByRole("checkbox", { name: "Lower two Player 1", exact: true });
  await expect(one).toBeChecked();
  await expect(two).toBeChecked();
  await one.click();
  await expect(one).not.toBeChecked();
  await expect(pick).toBeDisabled();
  await page.screenshot({ path: "/tmp/king-ticks.png" });
  await one.click();
  await expect(one).toBeChecked();
  await page.screenshot({ path: "/tmp/king-ticks.png" });
  // That card also has a move of its own; its button makes exactly that move.
  const ownMove = list
    .getByRole("listitem")
    .filter({ hasText: "Lower one Player 1" })
    .getByRole("button");
  await expect(ownMove).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(pick).toBeEnabled();
  await clickProxy(page, trigger);
  await ownMove.click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__tableScene?.()
            .items.some(
              (item) => item.kind === "piece" && item.piece.componentId === "lower-one-s1",
            ) ?? false,
      ),
    )
    .toBe(true);
});

test("a prompt does not name a face-down card on its buttons in Look through", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  const definition = project.componentDefinitions.find((entry) => entry.id === "lower-one-s1")!;
  definition.states = [{ id: "turned", name: "Turned", side: "back" }];
  project.layouts[0]!.components.find((entry) => entry.id === "lower-one-s1")!.state = "turned";
  const action = project.coreActions[0]!;
  action.moves = [{ type: "custom.ask", label: "Ask", payload: {} }];
  action.effectTemplateId = "ask-template";
  project.effectTemplates.push({
    id: "ask-template",
    textPattern: "Ask.",
    parameters: {},
    sourceId: "source-rulebook",
    compiled: {
      kind: "prompt",
      seatId: literal("s1"),
      prompt: "Choose",
      required: true,
      options: [
        {
          type: "component.move",
          label: "Play {componentId}",
          payload: {
            componentId: literal("lower-one-s1"),
            toZoneId: literal("area-1"),
            position: literal(null),
            cell: literal(null),
          },
        },
        {
          type: "custom.pick",
          label: "Pick",
          payload: {},
          select: {
            field: "cards",
            of: literal(["lower-one-s1", "lower-two-s1"]),
            minimum: literal(0),
            maximum: literal(2),
          },
        },
      ],
    },
  });
  await loadOpenPilesMap(page, 2, true, project);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await clickProxy(
    page,
    page.getByRole("button", { name: "Look through Player 1's Discard", exact: true }),
  );
  const row = page
    .getByRole("list", { name: "Player 1's Discard, newest first" })
    .getByRole("listitem")
    .nth(2);
  await expect(row.getByRole("checkbox")).toHaveAccessibleName("Face-down card");
  await expect(row.getByRole("button")).toHaveAccessibleName("Play Face-down card");
  await expect(row).not.toContainText("Lower one");
});

test("restores real card pictures in off-table choices", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  addOffTableCard(project);
  await loadOpenPilesMap(page, 2, true, project);
  const choices = page.getByRole("region", { name: "Card choices" });
  await expect(choices).toContainText("Vault card");
  await expect(choices.locator("canvas")).toHaveCount(1);
});

test("uses a public back and a nameless row for a face-down open-top card", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  const base = project.componentDefinitions.find((definition) => definition.id === "public-card");
  if (base === undefined || base.appearance?.kind !== "card") {
    throw new Error("Missing shared card fixture");
  }
  const shared = structuredClone(base);
  shared.id = "shared-card";
  shared.name = "Shared";
  shared.states = [{ id: "back", name: "Back", side: "back" }];
  shared.appearance.front.title = "Shared";
  shared.appearance.front.style = {
    background: "#FF0000",
    accent: "#FF0000",
    pattern: "plain",
  };
  shared.appearance.back.style = {
    background: "#0000FF",
    accent: "#0000FF",
    pattern: "plain",
  };
  project.componentDefinitions = project.componentDefinitions.filter(
    (definition) => definition.id !== "top-s1" && definition.id !== "lower-one-s1",
  );
  project.componentDefinitions.push(shared);
  for (const id of ["top-s1", "lower-one-s1"]) {
    const component = project.layouts[0]!.components.find((candidate) => candidate.id === id);
    if (component === undefined) throw new Error("Missing shared component");
    component.definitionId = "shared-card";
    if (id === "top-s1" || id === "lower-one-s1") component.state = "back";
  }
  const action = project.coreActions[0];
  const layout = project.layouts[0];
  if (action === undefined || layout === undefined) throw new Error("Missing proof action");
  const vault: ZoneDefinition = {
    id: "vault",
    name: "Vault",
    type: "pool",
    shape: { kind: "rectangle", x: 570, y: 400, width: 100, height: 40 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
    shownInPlay: false,
  };
  project.zoneDefinitions.push(vault);
  layout.zones.push({ id: vault.id, definitionId: vault.id, seatId: null, componentIds: [] });
  action.moves.push({
    type: "component.move",
    payload: {
      componentId: literal("lower-one-s1"),
      toZoneId: literal(vault.id),
      position: literal(null),
      cell: literal(null),
    },
  });
  await loadOpenPilesMap(page, 2, true, project);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Discard",
    exact: true,
  });
  await clickProxy(page, trigger);
  const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
  const rows = list.getByRole("listitem");
  const topText = await rows.nth(0).textContent();
  expect(topText).toContain("Face-down card");
  expect(topText).not.toContain("Shared");
  expect(topText).not.toContain("top-s1");
  const backPixels = await rows
    .nth(0)
    .locator("canvas")
    .evaluate((canvas) => canvas.toDataURL());
  const frontPixels = await rows
    .nth(1)
    .locator("canvas")
    .evaluate((canvas) => canvas.toDataURL());
  expect(backPixels).not.toBe(frontPixels);
  const lowerRow = rows.nth(2);
  await expect(lowerRow).toContainText("Face-down card");
  await expect(
    lowerRow.getByRole("button", { name: "Move proof pieces", exact: true }),
  ).toBeVisible();
  expect(await lowerRow.textContent()).not.toContain("Shared");
  expect(await lowerRow.textContent()).not.toContain("lower-one-s1");
  await lowerRow.getByRole("button", { name: "Face-down card", exact: true }).click();
  const destination = page.getByRole("button", { name: "Move Piece to A1", exact: true });
  await expect(destination).toBeVisible();
  await destination.focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__tableScene?.()
            .items.some(
              (item) =>
                item.kind === "piece" &&
                item.piece.zoneId === "area-1" &&
                item.piece.key.startsWith("\u0000back:area-1"),
            ) ?? false,
      ),
    )
    .toBe(true);
});

test("shows tokens, dice and tiles in Look through with piece titles", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  const token = project.componentDefinitions.find((definition) => definition.id === "follower-red");
  const die = createDefaultProject().componentDefinitions.find(
    (definition) => definition.id === "die",
  );
  if (token === undefined || die === undefined) throw new Error("Missing piece fixtures");
  const tile = structuredClone(token);
  tile.id = "row-tile";
  tile.name = "Row tile";
  if (tile.appearance?.kind === "token") tile.appearance.shape = "square";
  const secret = structuredClone(token);
  secret.id = "secret-token";
  secret.name = "Secret token";
  secret.states = [{ id: "back", name: "Back", side: "back" }];
  const rowDie = structuredClone(die);
  rowDie.id = "row-die";
  rowDie.name = "Row die";
  project.componentDefinitions.push(tile, secret, rowDie);
  const pile: ZoneDefinition = {
    id: "piece-pile",
    name: "Piece pile",
    type: "stack",
    shape: { kind: "rectangle", x: 570, y: 400, width: 100, height: 40 },
    host: { kind: "table" },
    perSeat: true,
    roleGranted: null,
    visibility: "owner-only",
    owner: null,
    adjacency: [],
    topVisible: true,
  };
  project.zoneDefinitions.push(pile);
  const layout = project.layouts[0];
  if (layout === undefined) throw new Error("Missing layout");
  layout.zones.push({
    id: pile.id,
    definitionId: pile.id,
    seatId: null,
    componentIds: ["piece-tile", "piece-die", "piece-secret"],
  });
  const component = (
    id: string,
    definitionId: string,
    position: number,
    state: string | null = null,
  ): ComponentInstance => ({
    id,
    definitionId,
    zoneId: pile.id,
    position,
    cell: null,
    state,
    owner: "s1",
    attributes: [],
    childZoneIds: [],
  });
  layout.components.push(
    component("piece-tile", tile.id, 0),
    component("piece-die", rowDie.id, 1, "face-1"),
    component("piece-secret", secret.id, 2, "back"),
  );
  project.coreActions = [];
  await loadOpenPilesMap(page, 2, true, project);
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Piece pile",
    exact: true,
  });
  await clickProxy(page, trigger);
  const list = page.getByRole("list", { name: "Player 1's Piece pile, newest first" });
  await expect(list).toBeVisible();
  await expect(page.getByText("Your piece pile, 3 pieces", { exact: true })).toBeVisible();
  const rows = list.getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Face-down piece");
  await expect(rows.nth(1)).toContainText("Row die");
  await expect(rows.nth(2)).toContainText("Row tile");
  expect(await list.locator("canvas").count()).toBe(3);
  for (const canvas of await list.locator("canvas").all()) {
    expect(await canvas.evaluate((element) => element.getBoundingClientRect().height)).toBe(24);
  }
  const text = await list.textContent();
  expect(text).not.toContain("Secret token");
  expect(text).not.toContain("piece-secret");
});

test("draws different pixels for different real card faces", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  const colours = ["#FF0000", "#00FF00", "#0000FF"];
  for (const [index, id] of ["top-s1", "lower-two-s1", "lower-one-s1"].entries()) {
    const definition = project.componentDefinitions.find((candidate) => candidate.id === id);
    if (definition?.appearance?.kind !== "card") throw new Error("Missing face fixture");
    definition.appearance.front.title = "Same";
    definition.appearance.front.style = {
      background: colours[index]!,
      accent: colours[index]!,
      pattern: "plain",
    };
  }
  const action = project.coreActions[0];
  if (action === undefined) throw new Error("Missing proof action");
  action.condition = { kind: "literal", value: false };
  await loadOpenPilesMap(page, 2, true, project);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Discard",
    exact: true,
  });
  await clickProxy(page, trigger);
  const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
  const pixels = await list
    .locator("canvas")
    .evaluateAll((canvases) => canvases.map((canvas) => canvas.toDataURL()));
  expect(new Set(pixels).size).toBe(3);
});

test("aligns Look through rows whether they are buttons or text", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  const action = project.coreActions[0];
  if (action === undefined) throw new Error("Missing proof action");
  action.moves = action.moves.filter((move) => {
    const id = move.payload.componentId;
    return id?.kind === "literal" && id.value === "lower-one-s1";
  });
  await loadOpenPilesMap(page, 2, true, project);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Discard",
    exact: true,
  });
  await clickProxy(page, trigger);
  const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
  const metrics = await list.getByRole("listitem").evaluateAll((rows) =>
    rows.map((row) => {
      const picture = row.querySelector("canvas")?.getBoundingClientRect();
      const name = row.querySelector("[data-open-top-name]")?.getBoundingClientRect();
      const marker = row.querySelector("[data-open-top-marker]")?.getBoundingClientRect();
      return {
        height: row.getBoundingClientRect().height,
        pictureX: picture?.x ?? 0,
        nameX: name?.x ?? 0,
        markerX: marker?.x ?? 0,
      };
    }),
  );
  expect(metrics.length).toBe(3);
  for (const metric of metrics) {
    expect(metric.height).toBeCloseTo(metrics[0]!.height, 1);
    expect(Math.abs(metric.pictureX - metrics[0]!.pictureX)).toBeLessThan(2);
    expect(Math.abs(metric.nameX - metrics[0]!.nameX)).toBeLessThan(2);
    expect(Math.abs(metric.markerX - metrics[0]!.markerX)).toBeLessThan(2);
  }
});

test("captures Look through open at both sizes and themes", async ({ page }) => {
  for (const width of [1440, 1024] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await loadOpenPilesMap(page, 2, true);
      await page
        .locator('[aria-label="Players"]')
        .getByRole("button")
        .filter({ hasText: "Player 1" })
        .click();
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      await setTheme(page, scheme);
      const trigger = page.getByRole("button", {
        name: "Look through Player 1's Discard",
        exact: true,
      });
      await clickProxy(page, trigger);
      const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
      await expect(list).toBeVisible();
      await expect(list).toContainText("Top Player 1");
      await expect(list).toContainText("Lower two Player 1");
      for (const row of await list.getByRole("listitem").all()) {
        expect(
          await row.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
        ).toBe(true);
      }
      await expectCanvasStable(page);
      await expectNoDocumentScrolling(page);
      await page.screenshot({
        path: `/tmp/king-look-through-${width}-${scheme}.png`,
        fullPage: true,
      });
    }
  }
});

test("does not offer Look through for a hidden-from-all pile", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  const discard = project.zoneDefinitions.find((zone) => zone.id === "discard");
  if (discard === undefined) throw new Error("Missing discard");
  discard.visibility = "hidden-from-all";
  const top = project.componentDefinitions.find((definition) => definition.id === "top-s1");
  if (top === undefined) throw new Error("Missing top card");
  top.states = [{ id: "back", name: "Back", side: "back" }];
  const instance = project.layouts[0]!.components.find((component) => component.id === "top-s1");
  if (instance === undefined) throw new Error("Missing top instance");
  instance.state = "back";
  await loadOpenPilesMap(page, 2, true, project);
  await expect(
    page.getByRole("button", { name: "Look through Player 1's Discard", exact: true }),
  ).toHaveCount(0);
});

test("moves focus into Look through and shows titled card rows", async ({ page }) => {
  await loadOpenPilesMap(page, 2, true);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Discard",
    exact: true,
  });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const list = page.getByRole("list", { name: "Player 1's Discard, newest first" });
  await expect(list).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Look through Player 1's Discard" })).toContainText(
    "Your discard pile, 3 cards",
  );
  expect(await list.locator("canvas").count()).toBe(3);
  const firstChoice = list.getByRole("button", { name: /^Top Player 1/ });
  await expect(firstChoice).toBeFocused();
  await expect(
    list.locator("[data-open-top-marker]").filter({ hasText: "Top" }).first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("focuses the Look through title when no card can be chosen", async ({ page }) => {
  const project = createOpenPilesMapProject(2);
  const action = project.coreActions[0];
  if (action === undefined) throw new Error("Missing proof action");
  action.condition = { kind: "literal", value: false };
  await loadOpenPilesMap(page, 2, true, project);
  await page
    .locator('[aria-label="Players"]')
    .getByRole("button")
    .filter({ hasText: "Player 1" })
    .click();
  const trigger = page.getByRole("button", {
    name: "Look through Player 1's Discard",
    exact: true,
  });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const title = page.getByText("Your discard pile, 3 cards", { exact: true });
  await expect(title).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("shortens other-player labels without invented initials", async ({ page }) => {
  await loadOpenPilesMap(page, 4, true);
  for (const width of [1440, 1024] as const) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
    const scene = await currentScene(page);
    const labels = scene.items
      .filter((item) => item.kind === "label" && item.zoneId.startsWith("discard::"))
      .map((item) =>
        item.kind === "label"
          ? item.player === undefined
            ? item.text
            : `${item.player.badge} ${item.text}`
          : "",
      )
      .join("\n");
    expect(labels).not.toMatch(/P\d/);
    expect(labels).toContain("2 Discard");
  }
});
