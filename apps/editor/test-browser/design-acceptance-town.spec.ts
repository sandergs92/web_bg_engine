import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { possibleMoves } from "@web-bg/engine";
import type { Project } from "@web-bg/engine";

import { samples } from "../src/samples/index.js";
import { applyPlayMove } from "../src/playSession.js";
import { expectNoForbiddenPanels, setTheme } from "./design-acceptance-helpers.js";
import { buildTown, townRules } from "./design-acceptance-town.js";
import { createTownPlayout, performTownMove, stepTown } from "./town-play.js";
import {
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
  openSample,
  setPlayers,
  startDeal,
} from "./helpers.js";

test.use({ reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
test.setTimeout(300_000);

function sample(): Project {
  return JSON.parse(
    readFileSync(new URL("../src/samples/town.json", import.meta.url), "utf8"),
  ) as Project;
}

async function captureStage(page: Page, players: number, stage: string): Promise<void> {
  for (const width of [1440, 1024] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      await setTheme(page, scheme);
      const fit = page.getByRole("button", { name: "Fit", exact: true });
      if ((await fit.count()) > 0) await fit.click();
      await page.waitForTimeout(100);
      await page.screenshot({
        path: `/tmp/town-${players}-${width}-${scheme}-${stage}.png`,
        fullPage: true,
      });
      await expectNoDocumentScrolling(page);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await setTheme(page, "light");
}

test("write Dice town sample", async ({ page }) => {
  test.skip(process.env.TOWN_SAMPLE_WRITE !== "1", "sample writer only");
  const project = await buildTown(page);
  writeFileSync(
    new URL("../src/samples/town.json", import.meta.url),
    `${JSON.stringify(project, null, 2)}\n`,
  );
});

test("captures Dice town Play at both sizes and themes", async ({ page }) => {
  for (const players of [2, 3, 4]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loadEditor(page);
    await openSample(page, "Dice town");
    await openPlay(page);
    await setPlayers(page, players);
    await startDeal(page, 42);
    await captureStage(page, players, "start");
  }
});

test("captures seeded full towns and questions", async ({ page }) => {
  const project = samples.find((candidate) => candidate.id === "dice-town")!.load();
  for (const [players, seed] of [
    [2, 75],
    [3, 9],
    [4, 26],
  ] as const) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loadEditor(page);
    await openSample(page, "Dice town");
    await openPlay(page);
    await setPlayers(page, players);
    await startDeal(page, seed);
    const playout = createTownPlayout(project, players, seed);
    for (let index = 0; index < 30; index += 1) await stepTown(page, playout);
    expect(playout.session.state.pendingDecision).toBeNull();
    await captureStage(page, players, "full");
    while (playout.session.state.pendingDecision === null && playout.plies < 180) {
      await stepTown(page, playout);
    }
    expect(playout.session.state.pendingDecision).not.toBeNull();
    await captureStage(page, players, "question");
  }
});

test("shows a finished landmark as built", async ({ page }) => {
  const project = samples.find((candidate) => candidate.id === "dice-town")!.load();
  const playout = createTownPlayout(project, 2, 42);
  await loadEditor(page);
  await openSample(page, "Dice town");
  await openPlay(page);
  await setPlayers(page, 2);
  await startDeal(page, 42);
  await page.getByRole("button", { name: "Roll one die", exact: true }).click();
  const roll = possibleMoves(playout.session.state, "s1").find(
    (move) => move.type === "town.roll-one",
  )!;
  playout.session = applyPlayMove(playout.session, roll);
  const finish = possibleMoves(playout.session.state, "s1").find(
    (move) => move.id.startsWith("finish-landmark:") && move.payload.componentId === "train-station-copy-3",
  )!;
  await performTownMove(page, playout.session, finish, "s1");
  await page.waitForTimeout(100);
  const stateName = await page.evaluate(() => {
    const getScene = window.__tableScene;
    const piece = getScene?.().items.find(
      (item) => item.kind === "piece" && item.piece.componentId === "train-station-copy-3",
    );
    return piece?.kind === "piece" ? piece.piece.stateName : null;
  });
  expect(stateName).toBe("Built");
  await page.screenshot({ path: "/tmp/town-built-landmark.png", fullPage: true });
});

test("T4b: Dice town is built through Design and exported exactly", async ({ page }) => {
  const built = await buildTown(page);
  expect(built).toEqual(sample());
  expect(built.id).toBe("dice-town");
  expect(built.componentDefinitions.filter((piece) => piece.type === "card")).toHaveLength(19);
  const market = built.zoneDefinitions.find((zone) => zone.id === "market");
  expect(market?.grid).toMatchObject({ rows: 3, columns: 5 });
  expect(market?.grid?.cells ?? "square").toBe("square");
  const town = built.zoneDefinitions.find((zone) => zone.id === "town");
  expect(town?.stackEqual).toBe(true);
  expect(town?.otherPlaces).toHaveLength(3);
  const landmarks = built.zoneDefinitions.find((zone) => zone.id === "landmarks");
  expect(landmarks?.perSeat).toBe(true);
  expect(landmarks?.otherPlaces).toHaveLength(3);
  for (const name of ["Train Station", "Shopping Mall", "Amusement Park", "Radio Tower"]) {
    const card = built.componentDefinitions.find((piece) => piece.name === name);
    expect(card?.states.find((state) => state.id === "building")?.look).toBe("faded");
    expect(card?.states.find((state) => state.name === "Built")).toBeDefined();
  }
  expect(built.derivedValues.find((value) => value.id === "coinCount")?.pins).toEqual([
    { target: { kind: "zone", zoneId: "town" }, label: "Coins", icon: "coin" },
  ]);
  expect(townRules.cards && Object.keys(townRules.cards)).toHaveLength(19);
  await expectNoForbiddenPanels(page);
});
