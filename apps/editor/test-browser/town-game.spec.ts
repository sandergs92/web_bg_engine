import { expect, test } from "@playwright/test";

import { samples } from "../src/samples/index.js";
import { autoplay } from "./autoplay.js";
import { createTownPlayout, stepTown } from "./town-play.js";
import {
  expectNoDocumentScrolling,
  loadEditor,
  openPlay,
  openSample,
  setPlayers,
  startDeal,
} from "./helpers.js";

test.use({ reducedMotion: "reduce" });
test.setTimeout(180_000);

test("plays Dice town by clicking with an exchange, payment, a landmark, undo and reload", async ({
  page,
}) => {
  const project = samples.find((sample) => sample.id === "dice-town")!.load();
  await loadEditor(page);
  await openSample(page, "Dice town");
  await openPlay(page);
  await setPlayers(page, 2);
  await startDeal(page, 1);
  const playout = createTownPlayout(project, 2, 1);
  let exchange = false;
  let payment = false;
  let built = false;
  for (let index = 0; index < 300 && playout.session.state.status !== "ended"; index += 1) {
    const previous = playout.session.events.length;
    await stepTown(page, playout);
    for (const event of playout.session.events.slice(previous)) {
      if (event.type === "decision.prompted") {
        const prompt = String(event.payload.prompt);
        if (prompt.includes("one of your cards") || prompt.includes("their cards")) exchange = true;
        if (prompt.includes("coins from which player")) payment = true;
      }
      if (event.type === "component.stateChanged" && event.payload.state === "built") built = true;
    }
    if (exchange && payment && built && playout.session.state.pendingDecision === null) break;
  }
  expect(exchange).toBe(true);
  expect(payment).toBe(true);
  expect(built).toBe(true);

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByRole("banner", { name: "Editor top bar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Project: Dice town", exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Play sidebar" })).toBeVisible();

  const result = await autoplay(page, { maxMoves: 2000, seed: 43 });
  expect(result.ended).toBe(true);
  await expect(page.getByRole("region", { name: "Game summary", exact: true })).toBeVisible();
  await expectNoDocumentScrolling(page);
});
