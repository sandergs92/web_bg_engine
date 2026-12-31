import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  createGenerator,
  possibleMoves,
  randomInteger,
  randomSelection,
  viewFor,
} from "@web-bg/engine";
import type { Move, Project, SeatId } from "@web-bg/engine";

import { applyPlayMove, createPlaySession } from "../src/playSession.js";
import type { PlaySession } from "../src/playSession.js";
import { moveLabel } from "../src/playMoves.js";
import { canvasGeometry, clickCanvasPoint, exposedDesignPoint } from "./helpers.js";

export interface TownPlayout {
  session: PlaySession;
  random: ReturnType<typeof createGenerator>;
  refused: Set<string>;
  context: string;
  plies: number;
}

function moveKey(move: Move): string {
  return JSON.stringify([move.id, move.type, move.payload]);
}

function actorOf(session: PlaySession): SeatId {
  const actor =
    session.state.pendingDecision?.seatId ??
    session.state.attributes.find((attribute) => attribute.definitionId === "currentSeat")?.value;
  if (typeof actor !== "string") throw new Error("The acting player is not set.");
  return actor;
}

export function createTownPlayout(project: Project, players: number, seed: number): TownPlayout {
  const seats = Array.from({ length: players }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "human" as const,
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
  return {
    session: createPlaySession(project, project.layouts[0]!.id, seats, seed),
    random: createGenerator(seed + 1000),
    refused: new Set<string>(),
    context: "",
    plies: 0,
  };
}

async function clickPiece(page: Page, componentId: string): Promise<boolean> {
  const geometry = await canvasGeometry(page);
  const scene = await page.evaluate(() => window.__tableScene?.());
  if (scene === undefined) return false;
  const piece = scene.items.find(
    (item) => item.kind === "piece" && item.piece.componentId === componentId,
  );
  if (piece?.kind !== "piece") return false;
  const point = exposedDesignPoint(
    scene,
    piece.box,
    (item) => item?.kind === "piece" && item.piece.componentId === componentId,
  );
  await clickCanvasPoint(page, geometry, point);
  return true;
}

async function clickTarget(
  page: Page,
  zoneId: string,
  cell: { row: number; column: number } | null,
): Promise<void> {
  const geometry = await canvasGeometry(page);
  const scene = await page.evaluate(() => window.__tableScene?.());
  if (scene === undefined) throw new Error("The Play scene is unavailable.");
  const target =
    cell === null
      ? scene.items.find((item) => item.kind === "zone" && item.zoneId === zoneId)
      : scene.items.find(
          (item) =>
            item.kind === "cell" &&
            item.zoneId === zoneId &&
            item.cell.row === cell.row &&
            item.cell.column === cell.column,
        );
  if (target === undefined) throw new Error(`Missing Play target ${zoneId}.`);
  const point = exposedDesignPoint(scene, target.box, (item) =>
    cell === null
      ? item?.kind === "zone" && item.zoneId === zoneId
      : item?.kind === "cell" &&
        item.zoneId === zoneId &&
        item.cell.row === cell.row &&
        item.cell.column === cell.column,
  );
  await clickCanvasPoint(page, geometry, point);
}

async function clickAction(page: Page, label: string): Promise<void> {
  let button = page
    .locator('[aria-label="Actions"], [aria-label="More actions"], [aria-label="Card choices"]')
    .getByRole("button", { name: label, exact: true });
  if ((await button.count()) === 0) {
    button = page.getByLabel(label, { exact: true });
  }
  if ((await button.count()) === 0) throw new Error(`Missing Play action ${label}.`);
  const target = button.first();
  if ((await target.getAttribute("data-table-proxy")) === "true") {
    await target.focus();
    await page.keyboard.press("Enter");
  } else {
    await target.click();
  }
}

export async function performTownMove(
  page: Page,
  session: PlaySession,
  move: Move,
  actor: SeatId,
): Promise<void> {
  if (move.type === "component.move") {
    const componentId = move.payload.componentId;
    if (typeof componentId !== "string") throw new Error("The move has no piece.");
    const clicked = await clickPiece(page, componentId);
    if (!clicked) {
      const label = moveLabel(session.state, move, viewFor(session.state, actor));
      await clickAction(page, label);
      return;
    }
    await page.waitForTimeout(40);
    const scene = await page.evaluate(() => window.__tableScene?.());
    const source = scene?.items.find(
      (item) => item.kind === "piece" && item.piece.componentId === componentId,
    );
    const destination = move.payload.toZoneId;
    if (
      typeof destination === "string" &&
      source?.kind === "piece" &&
      source.piece.zoneId === destination
    ) {
      return;
    }
    const cell = move.payload.cell;
    await clickTarget(
      page,
      typeof destination === "string" ? destination : "",
      cell !== null && typeof cell === "object" ? cell : null,
    );
    return;
  }
  if (move.type === "town.finish-landmark") {
    const componentId = move.payload.componentId;
    if (typeof componentId !== "string") throw new Error("The landmark move has no piece.");
    await clickPiece(page, componentId);
    await page.waitForTimeout(40);
    const scene = await page.evaluate(() => window.__tableScene?.());
    const piece = scene?.items.find(
      (item) => item.kind === "piece" && item.piece.componentId === componentId,
    );
    if (piece?.kind === "piece" && piece.piece.stateName !== "Built") {
      const zone = scene.items.find(
        (item) => item.kind === "zone" && item.zoneId === piece.piece.zoneId,
      );
      if (zone?.kind === "zone") await clickTarget(page, zone.zoneId, null);
    }
    return;
  }
  const label = moveLabel(session.state, move, viewFor(session.state, actor));
  await clickAction(page, label);
}

/** Play one seeded move through the same controls a person uses. */
export async function stepTown(page: Page, playout: TownPlayout): Promise<boolean> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const session = playout.session;
    if (session.state.status === "ended") return false;
    const actor = actorOf(session);
    const pending = session.state.pendingDecision?.id ?? "";
    const context = `${session.state.phasePointer}:${actor}:${pending}`;
    if (context !== playout.context) {
      playout.context = context;
      playout.refused.clear();
    }
    const offered = possibleMoves(session.state, actor).filter(
      (move) => !playout.refused.has(moveKey(move)),
    );
    if (offered.length === 0) throw new Error("No legal move in the Town playout.");
    let candidates = offered;
    if (session.state.phasePointer === "build-step" && session.state.pendingDecision === null) {
      const building = offered.filter(
        (move) => move.id.startsWith("build-market-card:") || move.id.startsWith("finish-landmark:"),
      );
      const choice = randomInteger(playout.random, 0, 99);
      playout.random = choice.state;
      if (building.length > 0 && choice.value < 85) candidates = building;
    }
    const choice = randomInteger(playout.random, 0, candidates.length - 1);
    playout.random = choice.state;
    const selected = randomSelection(candidates[choice.value]!, playout.random);
    playout.random = selected.state;
    const next = applyPlayMove(session, selected.move);
    const refused = next.events
      .slice(session.events.length)
      .some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
    if (refused) {
      playout.refused.add(moveKey(selected.move));
      playout.session = next;
      continue;
    }
    await performTownMove(page, session, selected.move, actor);
    await page.waitForTimeout(60);
    await expect(page.getByRole("alert")).toHaveCount(0);
    playout.session = next;
    playout.plies += 1;
    return true;
  }
  throw new Error("The Town playout could not find a legal move.");
}
