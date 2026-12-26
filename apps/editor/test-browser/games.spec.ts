import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createGenerator,
  randomInteger,
} from "@web-bg/engine";
import type {
  CellAddress,
  GameState,
  Move,
  Point,
  SeatId,
} from "@web-bg/engine";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { applyPlayMove, createPlaySession } from "../src/playSession.js";
import type { PlaySession } from "../src/playSession.js";
import { createDefaultSeats } from "../src/project.js";
import { samples } from "../src/samples/index.js";
import { moveLabel, offeredMoves, seatToAct } from "../src/playMoves.js";
import {
  cellFrame,
  componentFrame,
  hitTest,
  zoneFrame,
} from "../src/tableGeometry.js";
import type { Viewport } from "../src/tableGeometry.js";
import {
  canvasGeometry,
  center,
  clickCanvasPoint,
  expectNoDocumentScrolling,
  loadEditor,
} from "./helpers.js";

const ticTacToeScreenshot = fileURLToPath(new URL("../screenshots/tic-tac-toe-win.png", import.meta.url));
const regicideScreenshot = fileURLToPath(new URL("../screenshots/regicide-play.png", import.meta.url));
const regicidePromptScreenshot = fileURLToPath(new URL("../screenshots/regicide-prompt.png", import.meta.url));
const seed = 42;

type PinnedGame = { seats: number; seed: number; moves: Move[] };
const win2 = (JSON.parse(readFileSync(
  new URL("../../../packages/engine/test/fixtures/regicide-games.json", import.meta.url), "utf8",
)) as { win2: PinnedGame }).win2;

test.setTimeout(120_000);

async function loadSample(page: Page, name: string, seatCount?: number): Promise<void> {
  await loadEditor(page);
  const topBar = page.getByRole("banner", { name: "Editor top bar" });
  await topBar.getByLabel("Project", { exact: true }).selectOption({ label: name });
  await expect(topBar.getByRole("heading", { name, exact: true })).toBeVisible();
  if (seatCount !== undefined) {
    await topBar.getByLabel("Seats", { exact: true }).selectOption(String(seatCount));
  }
  await expectNoDocumentScrolling(page);
  await topBar.getByRole("button", { name: "Switch to play", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Play sidebar" })).toBeVisible();
  await expectNoDocumentScrolling(page);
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
  return state.components.find((component) => component.id === componentId)?.attributes
    .find((attribute) => attribute.definitionId === "rank")?.value;
}

function componentTitle(state: GameState, componentId: string): string {
  const component = state.components.find((candidate) => candidate.id === componentId);
  const definition = state.project.componentDefinitions.find((candidate) =>
    candidate.id === component?.definitionId);
  if (definition?.appearance?.kind === "card") return definition.appearance.front.title;
  return componentId;
}

/** Find an exposed point on a card, since hand cards can overlap. */
function visibleComponentPoint(
  state: GameState,
  viewport: Viewport,
  player: SeatId,
  componentId: string,
): Point {
  const frame = componentFrame(state, componentId, viewport, player);
  const fractions = [0.5, 0.2, 0.8, 0.1, 0.9] as const;
  for (const x of fractions) {
    for (const y of fractions) {
      const point = { x: frame.x + frame.width * x, y: frame.y + frame.height * y };
      if (hitTest(state, viewport, point, player).componentId === componentId) return point;
    }
  }
  throw new Error(`No exposed point on ${componentId}.`);
}

function gameLog(page: Page) {
  return page.getByRole("heading", { name: "Game log", exact: true })
    .locator("..").locator(":scope > ol");
}

async function expectMoveApplied(
  page: Page,
  player: SeatId,
  moveNumber: number,
): Promise<void> {
  await expect.poll(async () => page.locator(".debug-drawer textarea").inputValue())
    .toContain(`"id": "move-${moveNumber}"`);
  await expect(page.getByRole("combobox", { name: "Player", exact: true })).toHaveValue(player);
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
  const rejected = next.events.slice(eventCount).some((event) =>
    event.type === "move.rejected" || event.type === "move.cancelled");
  if (rejected) throw new Error(`Move ${move.id} was refused.`);
  return { session: next, player: seatToAct(next.state, player) };
}

async function clickButtonMove(
  page: Page,
  session: PlaySession,
  move: Move,
  nextPlayer: SeatId,
): Promise<void> {
  const panel = page.locator("section[aria-label='Your move']");
  const button = panel.getByRole("button", { name: moveLabel(session.state, move), exact: true });
  await expect(button).toBeVisible();
  await button.click();
  await expectMoveApplied(page, nextPlayer, session.moves.length + 2);
}

async function clickCanvasCardMove(
  page: Page,
  session: PlaySession,
  move: Move,
  player: SeatId,
  nextPlayer: SeatId,
): Promise<void> {
  const state = session.state;
  const geometry = await canvasGeometry(page);
  const componentId = componentIdOf(move);
  const point = visibleComponentPoint(state, geometry.viewport, player, componentId);
  await clickCanvasPoint(page, geometry, point);
  await expectNoDocumentScrolling(page);
  await expect(page.getByText(
    `${componentTitle(state, componentId)} selected. Click where it goes.`, { exact: true },
  )).toBeVisible();
  await clickCanvasPoint(page, geometry, center(zoneFrame(state, "attack", geometry.viewport, player)));
  await expectMoveApplied(page, nextPlayer, session.moves.length + 2);
}

async function clickCellMove(
  page: Page,
  session: PlaySession,
  move: Move,
  player: SeatId,
  nextPlayer: SeatId,
): Promise<void> {
  const geometry = await canvasGeometry(page);
  await clickCanvasPoint(page, geometry, center(cellFrame(
    session.state, "board", cellOf(move), geometry.viewport, player,
  )));
  await expectMoveApplied(page, nextPlayer, session.moves.length + 2);
}

function sessionFor(sampleId: string, seatCount: number, dealSeed = seed): PlaySession {
  const project = samples.find((sample) => sample.id === sampleId)?.load();
  if (project === undefined) throw new Error(`Missing sample ${sampleId}.`);
  return createPlaySession(
    project, project.layouts[0]!.id, createDefaultSeats(seatCount), dealSeed,
  );
}

test("plays a tic-tac-toe win, reads the result and resets", async ({ page }) => {
  await loadSample(page, "Tic-tac-toe");
  let session = sessionFor("tic-tac-toe", 2);
  let player = seatToAct(session.state, "s1");
  const winningCells: CellAddress[] = [
    { row: 0, column: 0 }, { row: 1, column: 0 }, { row: 0, column: 1 },
    { row: 1, column: 1 }, { row: 0, column: 2 },
  ];
  for (const cell of winningCells) {
    const move = offeredMoves(session.state, player).find((candidate) => {
      if (candidate.type !== "component.move") return false;
      const candidateCell = candidate.payload.cell as CellAddress | null;
      return candidateCell?.row === cell.row && candidateCell.column === cell.column;
    });
    if (move === undefined) throw new Error(`No move for ${JSON.stringify(cell)}.`);
    const next = advance(session, move, player);
    await clickCellMove(page, session, move, player, next.player);
    session = next.session;
    player = next.player;
  }
  await expect(page.locator(".game-result")).toBeVisible();
  await expect(page.locator(".game-result")).toContainText("Player 1: win; Player 2: loss");
  // The summaries only: the raw event JSON inside each entry has these words as well.
  const sentences = gameLog(page).locator("summary");
  await expect(sentences.filter({ hasText: /Player 1 moved mark-x from Player 1's Supply to Board/ })).toHaveCount(3);
  await expect(sentences.filter({ hasText: /Player 2 moved mark-o from Player 2's Supply to Board/ })).toHaveCount(2);
  await page.screenshot({ path: ticTacToeScreenshot, fullPage: true });
  await expectNoDocumentScrolling(page);

  const sidebar = page.getByRole("complementary", { name: "Play sidebar" });
  await sidebar.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator(".game-result")).toHaveCount(0);
  await expect(page.getByText("Turn 1", { exact: true })).toBeVisible();
  await expectNoDocumentScrolling(page);
});

test("plays four Regicide turns with prompts, damage, a yield and hidden hands", async ({ page }) => {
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
  let promptScreenshot = false;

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
    } else if (state.pendingDecision?.prompt === "Choose a card to join, or finish the attack") {
      const joins = moves.filter((move) => move.type === "component.move");
      const sameRank = joins.filter((move) => attackBefore.some((componentId) =>
        cardRank(state, componentId) === cardRank(state, componentIdOf(move))));
      if (sameRank.length > 0) {
        candidates = sameRank;
        if (!promptScreenshot) {
          await page.screenshot({ path: regicidePromptScreenshot, fullPage: true });
          promptScreenshot = true;
        }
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
    if (state.pendingDecision?.prompt === "Discard one card to cover the damage") damagePayments += 1;
    if (state.pendingDecision?.prompt === "Choose a card to join, or finish the attack" &&
      move.type === "component.move" && attackBefore.some((componentId) =>
        cardRank(state, componentId) === cardRank(state, componentIdOf(move)))) {
      comboExtended = true;
    }

    const next = advance(session, move, player);
    if (state.pendingDecision === null && move.type === "component.move") {
      handPlays += 1;
      await clickCanvasCardMove(page, session, move, player, next.player);
    } else {
      await clickButtonMove(page, session, move, next.player);
    }
    session = next.session;
    player = next.player;
  }

  expect(turnsWithMoves.size).toBeGreaterThanOrEqual(4);
  expect(comboExtended).toBe(true);
  expect(yielded).toBe(true);
  expect(damagePayments).toBeGreaterThanOrEqual(2);
  expect(handPlays).toBeGreaterThan(0);
  expect(promptScreenshot).toBe(true);
  await page.screenshot({ path: regicideScreenshot, fullPage: true });
  await expectNoDocumentScrolling(page);
});

test("plays a pinned two-player Regicide game to its end", async ({ page }) => {
  await loadSample(page, "Regicide", win2.seats);
  const drawer = page.locator("details.debug-drawer");
  await drawer.locator("summary").click();
  await drawer.getByLabel("Deal number", { exact: true }).fill(String(win2.seed));
  await drawer.getByRole("button", { name: "Start this deal", exact: true }).click();
  await expect(drawer.getByLabel("Deal number", { exact: true })).toHaveValue("");
  if (await drawer.evaluate((element) => element instanceof HTMLDetailsElement && element.open)) {
    await drawer.locator("summary").click();
  }

  let session = sessionFor("regicide", win2.seats, win2.seed);
  let player = seatToAct(session.state, "s1");
  for (const [index, pinned] of win2.moves.entries()) {
    const move = offeredMoves(session.state, player).find((candidate) =>
      candidate.type === pinned.type && JSON.stringify(candidate.payload) === JSON.stringify(pinned.payload));
    if (move === undefined) {
      throw new Error(`Pinned move ${index + 1} was not offered: ${pinned.type} ${JSON.stringify(pinned.payload)}.`);
    }
    const next = advance(session, move, player);
    if (session.state.pendingDecision === null && move.type === "component.move") {
      await clickCanvasCardMove(page, session, move, player, next.player);
    } else {
      await clickButtonMove(page, session, move, next.player);
    }
    session = next.session;
    player = next.player;
  }

  expect(session.state.status).toBe("ended");
  await expect(page.locator(".game-result")).toContainText("Victory");
  await expect(page.locator(".game-result")).toContainText("Player 1: win; Player 2: win");
  await expect(page.getByRole("alert")).toHaveCount(0);
  const other = player === "s1" ? "s2" : "s1";
  const hand = session.state.zones.find((zone) => zone.id === `hand::${other}`);
  if (hand === undefined) throw new Error(`Missing hand for ${other}.`);
  const seat = session.state.seats.find((candidate) => candidate.id === other);
  await expect(page.locator("section[aria-label='Other seats']")).toContainText(
    `${seat?.displayName ?? other}: Hand — ${hand.componentIds.length}`,
  );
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
  const panel = page.locator("section[aria-label='Your move']");
  const button = panel.getByRole("button", { name: "Flip a Jester", exact: true });
  await expect(button).toBeVisible();
  await button.click();
  await expectMoveApplied(page, next.player, session.moves.length + 2);
  session = next.session;

  const afterHand = session.state.zones.find((zone) => zone.id === "hand::s1")?.componentIds ?? [];
  expect(afterHand).toHaveLength(8);
  expect(afterHand).not.toEqual(beforeHand);
  const logText = await gameLog(page).innerText();
  for (const componentId of afterHand) {
    expect(logText).toContain(componentTitle(session.state, componentId));
  }
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expectNoDocumentScrolling(page);
});
