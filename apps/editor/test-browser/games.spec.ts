import { readFileSync } from "node:fs";
import { createGenerator, randomInteger, viewFor } from "@web-bg/engine";
import type { CellAddress, GameState, Move, Point, SeatId } from "@web-bg/engine";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { applyPlayMove, createPlaySession } from "../src/playSession.js";
import type { PlaySession } from "../src/playSession.js";
import { createDefaultSeats } from "../test/fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import { moveLabel, offeredMoves, seatToAct } from "../src/playMoves.js";
import { hitTest } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import type { Box } from "../src/table/layout.js";
import {
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
  openSample,
  setPlayers,
  startDeal,
} from "./helpers.js";

test.use({ reducedMotion: "reduce" });

const seed = 42;

type PinnedGame = { seats: number; seed: number; moves: Move[] };
const win2 = (
  JSON.parse(
    readFileSync(
      new URL("../../../packages/engine/test/fixtures/regicide-games.json", import.meta.url),
      "utf8",
    ),
  ) as { win2: PinnedGame }
).win2;

test.setTimeout(120_000);

async function loadSample(page: Page, name: string, seatCount?: number): Promise<void> {
  await loadEditor(page);
  await openSample(page, name);
  await openPlay(page);
  if (seatCount !== undefined) await setPlayers(page, seatCount);
  await expectNoDocumentScrolling(page);
}

async function currentScene(page: Page): Promise<Scene> {
  await expect
    .poll(() => page.evaluate(() => typeof window.__tableScene === "function"))
    .toBe(true);
  return page.evaluate(() => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    return getScene();
  });
}

async function clientPoint(page: Page, point: Point): Promise<Point> {
  const canvas = page.getByRole("img", { name: "Game table" });
  const bounds = await canvas.boundingBox();
  if (bounds === null) throw new Error("The game table has no bounds.");
  return { x: bounds.x + point.x, y: bounds.y + point.y };
}

async function clickScenePoint(page: Page, point: Point): Promise<void> {
  const client = await clientPoint(page, point);
  await page.mouse.click(client.x, client.y);
}

function exposedPoint(scene: Scene, box: Box, matches: (item: SceneItem | null) => boolean): Point {
  const fractions = [0.5, 0.2, 0.8, 0.1, 0.9, 0.35, 0.65] as const;
  for (const x of fractions) {
    for (const y of fractions) {
      const point = { x: box.x + box.width * x, y: box.y + box.height * y };
      if (matches(hitTest(scene, point))) return point;
    }
  }
  throw new Error("No exposed scene point was found.");
}

function piecePoint(scene: Scene, componentId: string): Point {
  const piece = scene.items.find(
    (item) => item.kind === "piece" && item.piece.componentId === componentId,
  );
  if (piece?.kind !== "piece") throw new Error(`Missing visible piece ${componentId}.`);
  return exposedPoint(
    scene,
    piece.box,
    (item) => item?.kind === "piece" && item.piece.componentId === componentId,
  );
}

function targetPoint(scene: Scene, move: Move): Point {
  if (move.type !== "component.move") throw new Error("Not a table target move.");
  const zoneId = move.payload.toZoneId;
  const cell = move.payload.cell as CellAddress | null;
  if (typeof zoneId !== "string") throw new Error("The target zone is missing.");
  if (cell !== null) {
    const target = scene.items.find(
      (item) =>
        item.kind === "cell" &&
        item.zoneId === zoneId &&
        item.cell.row === cell.row &&
        item.cell.column === cell.column,
    );
    if (target?.kind !== "cell") throw new Error("The target cell is missing.");
    return exposedPoint(
      scene,
      target.box,
      (item) =>
        item?.kind === "cell" &&
        item.zoneId === zoneId &&
        item.cell.row === cell.row &&
        item.cell.column === cell.column,
    );
  }
  const target = scene.items.find((item) => item.kind === "zone" && item.zoneId === zoneId);
  if (target?.kind !== "zone") throw new Error(`Missing target zone ${zoneId}.`);
  return exposedPoint(scene, target.box, (item) => item?.kind === "zone" && item.zoneId === zoneId);
}

function componentIdOf(move: Move): string {
  if (move.type !== "component.move" || typeof move.payload.componentId !== "string") {
    throw new Error(`Move ${move.id} does not name a component.`);
  }
  return move.payload.componentId;
}

function cellOf(move: Move): CellAddress {
  const cell = move.payload.cell as CellAddress | null;
  if (cell === null || typeof cell.row !== "number" || typeof cell.column !== "number") {
    throw new Error(`Move ${move.id} does not name a cell.`);
  }
  return cell;
}

function cardRank(state: GameState, componentId: string): unknown {
  return state.components
    .find((component) => component.id === componentId)
    ?.attributes.find((attribute) => attribute.definitionId === "rank")?.value;
}

function componentTitle(state: GameState, componentId: string): string {
  const component = state.components.find((candidate) => candidate.id === componentId);
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component?.definitionId,
  );
  if (definition?.appearance?.kind === "card") {
    return definition.name || definition.appearance.front.title || componentId;
  }
  return definition?.name || componentId;
}

function actionButton(page: Page, label: string) {
  return page
    .locator('[aria-label="Actions"], [aria-label="More actions"], [aria-label="Card choices"]')
    .getByRole("button", { name: label, exact: true });
}

function labelForMove(state: GameState, move: Move, player: SeatId): string {
  const view = viewFor(state, player);
  if (move.type === "component.move" && typeof move.payload.componentId === "string") {
    const id = move.payload.componentId;
    const visible = view.components.some((component) => component.id === id);
    if (!visible && state.pendingDecision?.seatId === player) return componentTitle(state, id);
  }
  const visible = state.pendingDecision?.seatId === player ? undefined : view;
  return moveLabel(state, move, visible);
}

async function expectMoveApplied(page: Page): Promise<void> {
  await page.waitForTimeout(100);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expectNoDocumentScrolling(page);
}

function advance(
  session: PlaySession,
  move: Move,
  player: SeatId,
): { session: PlaySession; player: SeatId } {
  const eventCount = session.events.length;
  const next = applyPlayMove(session, move);
  const rejected = next.events
    .slice(eventCount)
    .some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
  if (rejected) throw new Error(`Move ${move.id} was refused.`);
  const nextPlayer = next.state.pendingDecision?.seatId ?? seatToAct(next.state, player);
  return { session: next, player: nextPlayer };
}

async function clickButtonMove(
  page: Page,
  session: PlaySession,
  move: Move,
  player: SeatId,
): Promise<void> {
  const label = labelForMove(session.state, move, player);
  const button = actionButton(page, label);
  await expect(button).toBeVisible();
  await button.click();
  await expectMoveApplied(page);
}

async function clickCanvasCardMove(page: Page, session: PlaySession, move: Move): Promise<void> {
  const scene = await currentScene(page);
  const id = componentIdOf(move);
  await clickScenePoint(page, piecePoint(scene, id));
  if (!directPieceMove(session.state, move.actor, move)) {
    const afterSelection = await currentScene(page);
    await clickScenePoint(page, targetPoint(afterSelection, move));
  }
  await expectMoveApplied(page);
}

async function clickCellMove(page: Page, session: PlaySession, move: Move): Promise<void> {
  const scene = await currentScene(page);
  const cell = cellOf(move);
  const target = scene.items.find(
    (item) =>
      item.kind === "cell" &&
      item.zoneId === "board" &&
      item.cell.row === cell.row &&
      item.cell.column === cell.column,
  );
  if (target?.kind !== "cell") throw new Error("The board cell is missing.");
  const point = exposedPoint(
    scene,
    target.box,
    (item) =>
      item?.kind === "cell" &&
      item.zoneId === "board" &&
      item.cell.row === cell.row &&
      item.cell.column === cell.column,
  );
  await clickScenePoint(page, point);
  await expectMoveApplied(page);
}

function sessionFor(sampleId: string, seatCount: number, dealSeed = seed): PlaySession {
  const project = samples.find((sample) => sample.id === sampleId)?.load();
  if (project === undefined) throw new Error(`Missing sample ${sampleId}.`);
  return createPlaySession(
    project,
    project.layouts[0]!.id,
    createDefaultSeats(seatCount),
    dealSeed,
  );
}

function visiblePiece(state: GameState, player: SeatId, move: Move): boolean {
  if (move.type !== "component.move" || typeof move.payload.componentId !== "string") {
    return false;
  }
  return viewFor(state, player).components.some(
    (component) => component.id === move.payload.componentId,
  );
}

function directPieceMove(state: GameState, player: SeatId, move: Move): boolean {
  if (move.type !== "component.move" || typeof move.payload.componentId !== "string") {
    return false;
  }
  const id = move.payload.componentId;
  const candidates = offeredMoves(state, player).filter(
    (candidate) => candidate.type === "component.move" && candidate.payload.componentId === id,
  );
  if (candidates.length === 0) return false;
  const first = candidates[0]!;
  if (
    !candidates.every(
      (candidate) => JSON.stringify(candidate.payload) === JSON.stringify(first.payload),
    )
  ) {
    return false;
  }
  const places = new Set(
    candidates.map((candidate) =>
      candidate.type === "component.move"
        ? JSON.stringify([candidate.payload.toZoneId, candidate.payload.cell])
        : "",
    ),
  );
  if (places.size !== 1) return false;
  if (viewFor(state, player).pendingDecision !== null) return true;
  const component = state.components.find((candidate) => candidate.id === id);
  const zone = state.zones.find((candidate) => candidate.id === component?.zoneId);
  return state.project.zoneDefinitions.some(
    (definition) => definition.id === zone?.definitionId && definition.type === "hand",
  );
}

async function performMove(
  page: Page,
  session: PlaySession,
  move: Move,
  player: SeatId,
): Promise<void> {
  if (
    visiblePiece(session.state, player, move) &&
    (session.state.pendingDecision === null || directPieceMove(session.state, player, move))
  ) {
    await clickCanvasCardMove(page, session, move);
  } else {
    await clickButtonMove(page, session, move, player);
  }
}

test("plays a tic-tac-toe win, reads the summary and restarts", async ({ page }) => {
  await loadSample(page, "Tic-tac-toe");
  let session = sessionFor("tic-tac-toe", 2);
  let player = seatToAct(session.state, "s1");
  const winningCells: CellAddress[] = [
    { row: 0, column: 0 },
    { row: 1, column: 0 },
    { row: 0, column: 1 },
    { row: 1, column: 1 },
    { row: 0, column: 2 },
  ];
  for (const cell of winningCells) {
    const move = offeredMoves(session.state, player).find((candidate) => {
      if (candidate.type !== "component.move") return false;
      const candidateCell = candidate.payload.cell as CellAddress | null;
      return candidateCell?.row === cell.row && candidateCell.column === cell.column;
    });
    if (move === undefined) throw new Error(`No move for ${JSON.stringify(cell)}.`);
    const next = advance(session, move, player);
    await clickCellMove(page, session, move);
    session = next.session;
    player = next.player;
  }
  const summary = page.getByRole("region", { name: "Game summary" });
  await expect(summary).toBeVisible();
  await expect(summary).toContainText("Player 1 wins");
  await expect(summary).toContainText("Player 1: win");
  await expect(summary).toContainText("Player 2: loss");
  await summary.getByRole("button", { name: "Restart this deal", exact: true }).click();
  await expect(page.getByRole("region", { name: "Game summary" })).toHaveCount(0);
  await expect(page.getByText("Turn 1", { exact: true })).toBeVisible();
  await expectNoDocumentScrolling(page);
});

test("plays Regicide turns with prompts, damage, a yield and hidden hands", async ({ page }) => {
  await loadSample(page, "Regicide", 2);
  let session = sessionFor("regicide", 2);
  let player = seatToAct(session.state, "s1");
  const otherHand = session.state.zones.find((zone) => zone.id === "hand::s2");
  if (otherHand === undefined) throw new Error("Player 2 hand is missing.");
  const pageText = await page.locator("body").innerText();
  for (const componentId of otherHand.componentIds) {
    expect(pageText).not.toContain(componentTitle(session.state, componentId));
  }

  let random = createGenerator(9);
  const turnsWithMoves = new Set<number>();
  let comboExtended = false;
  let yielded = false;
  let damagePayments = 0;
  let handPlays = 0;

  for (let ply = 0; ply < 40; ply += 1) {
    const state = session.state;
    if (state.status === "ended" || state.turn > 4) break;
    const actor = state.pendingDecision?.seatId ?? seatToAct(state, player);
    expect(actor).toBe(player);
    const moves = offeredMoves(state, player);
    let candidates = moves;
    const attackBefore = state.zones.find((zone) => zone.id === "attack")?.componentIds ?? [];
    const hasYielded = session.moves.some((move) => move.type === "turn.yield");
    if (state.turn === 4 && !hasYielded && moves.some((move) => move.type === "turn.yield")) {
      candidates = moves.filter((move) => move.type === "turn.yield");
    } else if (state.pendingDecision?.prompt === "Add a card to the attack, or attack now.") {
      const joins = moves.filter((move) => move.type === "component.move");
      const sameRank = joins.filter((move) =>
        attackBefore.some(
          (componentId) => cardRank(state, componentId) === cardRank(state, componentIdOf(move)),
        ),
      );
      if (sameRank.length > 0) {
        candidates = sameRank;
      } else if (joins.length > 0) {
        candidates = joins;
      } else {
        candidates = moves.filter((move) => move.type === "attack.done");
      }
    }
    const choice = randomInteger(random, 0, candidates.length - 1);
    random = choice.state;
    const move = candidates[choice.value];
    if (move === undefined) throw new Error(`No Regicide move on turn ${state.turn}.`);
    turnsWithMoves.add(state.turn);
    if (move.type === "turn.yield") yielded = true;
    if (state.pendingDecision?.prompt === "Discard a card. {damageLeft} damage left to cover.") {
      damagePayments += 1;
    }
    if (
      state.pendingDecision?.prompt === "Add a card to the attack, or attack now." &&
      move.type === "component.move" &&
      attackBefore.some(
        (componentId) => cardRank(state, componentId) === cardRank(state, componentIdOf(move)),
      )
    ) {
      comboExtended = true;
    }
    const next = advance(session, move, player);
    if (move.type === "component.move") handPlays += 1;
    await performMove(page, session, move, player);
    session = next.session;
    player = next.player;
  }

  expect(turnsWithMoves.size).toBeGreaterThanOrEqual(4);
  expect(comboExtended).toBe(true);
  expect(yielded).toBe(true);
  expect(damagePayments).toBeGreaterThanOrEqual(2);
  expect(handPlays).toBeGreaterThan(0);
  await expectNoDocumentScrolling(page);
});

test("plays a pinned two-player Regicide game to its summary", async ({ page }) => {
  await loadSample(page, "Regicide", win2.seats);
  await startDeal(page, win2.seed);
  let session = sessionFor("regicide", win2.seats, win2.seed);
  let player = seatToAct(session.state, "s1");
  for (const [index, pinned] of win2.moves.entries()) {
    const move = offeredMoves(session.state, player).find(
      (candidate) =>
        candidate.type === pinned.type &&
        JSON.stringify(candidate.payload) === JSON.stringify(pinned.payload),
    );
    if (move === undefined) {
      throw new Error(`Pinned move ${index + 1} was not offered.`);
    }
    const next = advance(session, move, player);
    await performMove(page, session, move, player);
    session = next.session;
    player = next.player;
  }
  expect(session.state.status).toBe("ended");
  const summary = page.getByRole("region", { name: "Game summary" });
  await expect(summary).toBeVisible();
  await expect(summary).toContainText("You won together");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expectNoDocumentScrolling(page);
});

test("offers a solo Jester flip and refills the hand", async ({ page }) => {
  await loadSample(page, "Regicide", 1);
  let session = sessionFor("regicide", 1);
  const player = seatToAct(session.state, "s1");
  const flip = offeredMoves(session.state, player).find((move) => move.type === "jester.flip");
  if (flip === undefined) throw new Error("No Jester flip is offered.");
  const beforeHand = session.state.zones.find((zone) => zone.id === "hand::s1")?.componentIds ?? [];
  const next = advance(session, flip, player);
  const button = actionButton(page, "Flip a Jester");
  await expect(button).toBeVisible();
  await button.click();
  await expectMoveApplied(page);
  session = next.session;
  const afterHand = session.state.zones.find((zone) => zone.id === "hand::s1")?.componentIds ?? [];
  expect(afterHand).toHaveLength(8);
  expect(afterHand).not.toEqual(beforeHand);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expectNoDocumentScrolling(page);
});

test("shows a refusal after a drop outside the legal targets", async ({ page }) => {
  await loadSample(page, "Regicide", 2);
  const session = sessionFor("regicide", 2);
  const player = seatToAct(session.state, "s1");
  const move = offeredMoves(session.state, player).find(
    (candidate) => candidate.type === "component.move",
  );
  if (move === undefined) throw new Error("No initial card move is offered.");
  const scene = await currentScene(page);
  const from = piecePoint(scene, componentIdOf(move));
  const illegal = scene.items.find(
    (item) =>
      item.kind === "zone" &&
      !item.hidden &&
      item.zoneId !== move.payload.toZoneId &&
      item.zoneId !== "hand::s1",
  );
  if (illegal?.kind !== "zone") throw new Error("No illegal zone is visible.");
  const to = exposedPoint(
    scene,
    illegal.box,
    (item) => item?.kind === "zone" && item.zoneId === illegal.zoneId,
  );
  const start = await clientPoint(page, from);
  const end = await clientPoint(page, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("alert")).toContainText("That move is not possible now.");
});

test("plays a first Regicide turn using only the keyboard", async ({ page }) => {
  await loadSample(page, "Regicide", 1);
  const button = actionButton(page, "Flip a Jester");
  await expect(button).toBeVisible();
  await button.focus();
  await page.keyboard.press("Enter");
  await expectMoveApplied(page);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("takes a card back from an attack that is not finished", async ({ page }) => {
  await loadEditor(page);
  await openSample(page, "Regicide");
  await openPlay(page);
  await startDeal(page, 4);
  const cards = page.locator('[data-table-proxy="true"]');
  const actions = page.getByRole("region", { name: "Actions", exact: true });
  const before = await cards.evaluateAll((all) =>
    all.map((item) => item.getAttribute("aria-label")),
  );
  // The first card that lets another one join leaves the attack open.
  for (const label of before) {
    await page.getByRole("button", { name: label!, exact: true }).focus();
    await page.keyboard.press("Enter");
    const takeBack = actions.getByRole("button", { name: "Take back", exact: true });
    const open = await takeBack.waitFor({ timeout: 400 }).then(
      () => true,
      () => false,
    );
    if (!open) {
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(actions.getByRole("button", { name: "Yield", exact: true })).toBeVisible();
      continue;
    }
    await takeBack.click();
    await expect(actions.getByRole("button", { name: "Yield", exact: true })).toBeVisible();
    const after = await cards.evaluateAll((all) =>
      all.map((item) => item.getAttribute("aria-label")),
    );
    expect(after).toEqual(before);
    return;
  }
  throw new Error("No card of this deal leaves the attack open.");
});

test("the move editor follows the position and keeps what was typed in it", async ({ page }) => {
  await loadEditor(page);
  await openSample(page, "Tic-tac-toe");
  await openPlay(page);
  await page.getByRole("button", { name: "Debug", exact: true }).click();
  const drawer = await page.getByRole("dialog", { name: "Debug", exact: true }).boundingBox();
  expect(drawer?.x).toBe(0);
  expect(drawer?.width).toBe(1440);
  await page.getByRole("tab", { name: "Move as JSON", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Move as JSON", exact: true });
  await expect(editor).toHaveValue(/"actor": "s1"/);
  await editor.fill("{}");
  await expect(editor).toHaveValue("{}");
  await page.getByRole("button", { name: "Place a mark: row 1, column 1", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(editor).toHaveValue(/"actor": "s2"/);
});
