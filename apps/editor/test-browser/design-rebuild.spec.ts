import { expect, test } from "@playwright/test";
import type { ZoneDefinition } from "@web-bg/engine";

import { samples } from "../src/samples/index.js";
import { createDiceProject } from "../test/fixtures/diceProject.js";
import { createHexProject } from "../test/fixtures/hexProject.js";
import { presentationSnapshot, stripPresentation } from "../test/helpers.js";
import { expectNoForbiddenPanels, exportProject } from "./design-acceptance-helpers.js";
import { captureProject, compareProjects } from "./design-acceptance-proof.js";
import { rebuildPresentation } from "./design-rebuild-helpers.js";
import { importProject, loadEditor } from "./helpers.js";

test.use({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
  permissions: ["clipboard-read", "clipboard-write"],
});

test("Dice fixture: Design restores stripped score sheets", async ({ page }) => {
  test.info().setTimeout(180_000);
  await loadEditor(page, { fixture: false });
  const original = createDiceProject();
  await importProject(page, original, { hook: true });
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  }
  await importProject(page, stripPresentation(original));
  await rebuildPresentation(page, original);
  const rebuilt = await exportProject(page);
  expect(presentationSnapshot(rebuilt)).toEqual(presentationSnapshot(original));
});

test("open-top piles survive stripping and rebuilding", async ({ page }) => {
  test.info().setTimeout(180_000);
  const original = createDiceProject();
  const stack: ZoneDefinition = {
    id: "open-discard",
    name: "Open discard",
    type: "stack",
    shape: { kind: "rectangle", x: 20, y: 350, width: 100, height: 80 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "owner-only",
    owner: null,
    adjacency: [],
    topVisible: true,
  };
  original.zoneDefinitions.push(stack);
  original.layouts[0]!.zones.push({
    id: stack.id,
    definitionId: stack.id,
    seatId: null,
    componentIds: [],
  });
  await loadEditor(page, { fixture: false });
  await importProject(page, original, { hook: true });
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  }
  await importProject(page, stripPresentation(original));
  await rebuildPresentation(page, original);
  const rebuilt = await exportProject(page);
  expect(presentationSnapshot(rebuilt)).toEqual(presentationSnapshot(original));
});

test("picture symbols survive a rebuild", async ({ page }) => {
  test.info().setTimeout(180_000);
  await loadEditor(page, { fixture: false });
  const original = samples.find((sample) => sample.id === "regicide")!.load();
  const card = original.componentDefinitions.find((piece) => piece.id === "clubs-2");
  const layout = original.cardLayouts?.find((face) => face.id === "number-card");
  if (card?.appearance?.kind !== "card" || layout === undefined) {
    throw new Error("Missing symbol fixture");
  }
  original.assets = [
    ...(original.assets ?? []),
    {
      id: "symbol-picture",
      name: "Symbol picture",
      data: [
        "data:image/svg+xml;base64,",
        "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRo",
        "PSI0MCIgaGVpZ2h0PSIyMCI+PHJlY3Qgd2lkdGg9IjQwIiBoZWlnaHQ9IjIw",
        "IiBmaWxsPSIjZmY4ODAwIi8+PC9zdmc+",
      ].join(""),
      oneColour: true,
    },
  ];
  card.icons.push({
    id: "picture-symbol",
    name: "Symbol picture",
    picture: "asset:symbol-picture",
    effectTemplateId: null,
    actionId: null,
    parameters: {},
  });
  card.appearance.front.icons.push("picture-symbol");
  layout.valueStyles = {
    ...layout.valueStyles,
    suit: {
      ...layout.valueStyles?.suit,
      clubs: { symbol: "asset:symbol-picture" },
    },
  };
  await importProject(page, original, { hook: true });
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  }
  await importProject(page, stripPresentation(original));
  await rebuildPresentation(page, original);
  const rebuilt = await exportProject(page);
  expect(presentationSnapshot(rebuilt)).toEqual(presentationSnapshot(original));
});

test("Hex fixture: Design restores stripped grid cells", async ({ page }) => {
  test.info().setTimeout(180_000);
  const original = createHexProject(7, "progress");
  const board = original.zoneDefinitions.find((zone) => zone.id === "board-def");
  if (board?.grid === undefined) throw new Error("Missing hex board.");
  board.grid.missing = [{ row: 2, column: 2 }];
  await loadEditor(page, { fixture: false });
  await importProject(page, original, { hook: true });
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  }
  await importProject(page, stripPresentation(original));
  await rebuildPresentation(page, original);
  const rebuilt = await exportProject(page);
  expect(presentationSnapshot(rebuilt)).toEqual(presentationSnapshot(original));
});

for (const sample of samples) {
  test(`${sample.name}: Design restores the stripped presentation`, async ({ page }) => {
    test.info().setTimeout(180_000);
    try {
      page.setDefaultTimeout(15_000);
      await loadEditor(page, { fixture: false });
      const dialog = page.getByRole("dialog", { name: "New project", exact: true });
      await dialog.getByRole("button", { name: sample.name, exact: true }).click();
      await expect(
        page.getByRole("button", { name: `Project: ${sample.name}`, exact: true }),
      ).toBeVisible();
      const original = sample.load();
      const originalPictures = await captureProject(page);
      await importProject(page, stripPresentation(original));
      await rebuildPresentation(page, original);
      const rebuilt = await exportProject(page);
      expect(presentationSnapshot(rebuilt)).toEqual(presentationSnapshot(original));
      const rebuiltPictures = await captureProject(page);
      await compareProjects(page, originalPictures, rebuiltPictures, `design-rebuild-${sample.id}`);
    } finally {
      await expectNoForbiddenPanels(page);
    }
  });
}
