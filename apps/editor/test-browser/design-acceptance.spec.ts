import { expect, test } from "@playwright/test";

import { canvasGeometry, clientPoint, designScene, openPlay } from "./helpers.js";
import {
  addPiece,
  addZone,
  choose,
  choosePicture,
  drag,
  expectNoForbiddenPanels,
  exportProject,
  fill,
  loadEmptyTable,
  properties,
  selectTree,
  setSwitch,
} from "./design-acceptance-helpers.js";

test.use({
  reducedMotion: "reduce",
  permissions: ["clipboard-read", "clipboard-write"],
});
test.setTimeout(300_000);

test("A: tic-tac-toe is built from Empty table through Design", async ({ page }) => {
  await loadEmptyTable(page);
  await selectTree(page, "Project");
  await fill(page, "Width", 400);
  await fill(page, "Height", 300);

  await page.getByRole("button", { name: "Draw a zone (R)", exact: true }).click();
  const geometry = await canvasGeometry(page);
  const scene = await designScene(page);
  const from = clientPoint(geometry, {
    x: scene.camera.x + 100 * scene.camera.scale,
    y: scene.camera.y + 100 * scene.camera.scale,
  });
  const to = clientPoint(geometry, {
    x: scene.camera.x + 220 * scene.camera.scale,
    y: scene.camera.y + 200 * scene.camera.scale,
  });
  await drag(page, from, to);
  await fill(page, "Name", "Board");

  const oldWidth = await properties(page)
    .getByRole("textbox", { name: "Width", exact: true })
    .inputValue();
  const handle = page.getByRole("button", { name: "Right edge of Board", exact: true });
  const handleBox = await handle.boundingBox();
  if (handleBox === null) throw new Error("The Board resize handle has no bounds.");
  await drag(
    page,
    { x: handleBox.x + handleBox.width / 2, y: handleBox.y + handleBox.height / 2 },
    { x: handleBox.x + handleBox.width / 2 + 24, y: handleBox.y + handleBox.height / 2 },
  );
  await expect
    .poll(async () =>
      properties(page).getByRole("textbox", { name: "Width", exact: true }).inputValue(),
    )
    .not.toBe(oldWidth);

  await choosePicture(page, "Grid");
  await fill(page, "Rows", 3);
  await fill(page, "Columns", 3);
  await fill(page, "X", 20);
  await fill(page, "Y", 20);
  await fill(page, "Width", 120);
  await fill(page, "Height", 120);

  await addZone(page, "Group", "Supply");
  await setSwitch(page, "Per player", true);
  await choose(page, "In play", "Never (a helper)");
  await fill(page, "X", 160);
  await fill(page, "Y", 20);
  await fill(page, "Width", 200);
  await fill(page, "Height", 120);

  await addPiece(page, "Token", "X");
  await choosePicture(page, "Cross");
  await fill(page, "Colour", "#4453C9");
  await fill(page, "Width", 40);
  await fill(page, "Height", 40);
  await selectTree(page, "X");
  await fill(page, "Copies", 5);
  await choose(page, "Starts in", "Supply");
  await choose(page, "Player", "Player 1");

  await addPiece(page, "Token", "O");
  await choosePicture(page, "Ring");
  await fill(page, "Colour", "#D9730D");
  await fill(page, "Width", 40);
  await fill(page, "Height", 40);
  await selectTree(page, "O");
  await fill(page, "Copies", 5);
  await choose(page, "Starts in", "Supply");
  await choose(page, "Player", "Player 2");

  const built = await exportProject(page);
  const board = built.zoneDefinitions.find((zone) => zone.name === "Board");
  const supply = built.zoneDefinitions.find((zone) => zone.name === "Supply");
  expect(board?.type).toBe("grid");
  expect(board?.grid).toEqual({ rows: 3, columns: 3 });
  expect(board?.shape).toMatchObject({ x: 20, y: 20, width: 120, height: 120 });
  expect(supply?.perSeat).toBe(true);
  expect(supply?.shownInPlay).toBe(false);
  expect(supply?.shape).toMatchObject({ x: 160, y: 20, width: 200, height: 120 });

  const x = built.componentDefinitions.find((piece) => piece.name === "X");
  const o = built.componentDefinitions.find((piece) => piece.name === "O");
  expect(x?.appearance).toMatchObject({ shape: "cross", color: "#4453C9" });
  expect(o?.appearance).toMatchObject({ shape: "ring", color: "#D9730D" });
  const layout = built.layouts[0];
  if (layout === undefined || x === undefined || o === undefined) {
    throw new Error("The exported tic-tac-toe layout is incomplete.");
  }
  const supplyZone = layout.zones.find((zone) => zone.definitionId === supply?.id);
  if (supplyZone === undefined) throw new Error("The Supply layout zone is missing.");
  for (const [piece, player] of [
    [x, "s1"],
    [o, "s2"],
  ] as const) {
    const copies = layout.components.filter((copy) => copy.definitionId === piece.id);
    expect(copies).toHaveLength(5);
    expect(copies.every((copy) => copy.zoneId === supplyZone.id)).toBe(true);
    expect(copies.every((copy) => copy.owner === player)).toBe(true);
  }
  await openPlay(page);
  await expect.poll(() => page.evaluate(() => typeof window.__tableScene)).toBe("function");
  if (supply?.id === undefined) throw new Error("The Supply definition is missing.");
  const supplyShown = await page.evaluate((supplyId) => {
    const getScene = window.__tableScene;
    if (getScene === undefined) return null;
    return getScene().items.some(
      (item) =>
        item.kind === "zone" &&
        (item.zoneId === supplyId || item.zoneId.startsWith(`${supplyId}::`)),
    );
  }, supply.id);
  expect(supplyShown).toBe(false);
  await expectNoForbiddenPanels(page);
});
