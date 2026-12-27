import type { Locator, Page } from "@playwright/test";

export interface AutoplayOptions {
  maxMoves: number;
  seed?: number;
  onStep?(page: Page, moves: number): Promise<void>;
  onPrompt?(page: Page): Promise<void>;
}

export interface AutoplayResult {
  moves: number;
  ended: boolean;
  prompt: boolean;
}

interface Candidate {
  locator: Locator;
  label: string;
  proxy: boolean;
}

const actionRegions =
  '[aria-label="Actions"]:visible, [aria-label="More actions"]:visible, ' +
  '[aria-label="Card choices"]:visible';
const proxySelector = '[data-table-proxy="true"]:visible';

function randomSource(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
}

async function labelOf(locator: Locator): Promise<string> {
  const ariaLabel = await locator.getAttribute("aria-label");
  if (ariaLabel !== null && ariaLabel.length > 0) return ariaLabel;
  return (await locator.innerText()).trim();
}

async function candidates(page: Page, selected: boolean): Promise<Candidate[]> {
  // Declining is left out: taking a move back again and again would never end a game.
  const buttons = await page
    .locator(actionRegions)
    .locator('button:not([data-choice="decline"])')
    .all();
  const result: Candidate[] = [];
  for (const locator of buttons) {
    result.push({ locator, label: await labelOf(locator), proxy: false });
  }
  const proxies = await page.locator(proxySelector).all();
  for (const locator of proxies) {
    const label = await labelOf(locator);
    if (selected && label.startsWith("Pick up ")) continue;
    result.push({ locator, label, proxy: true });
  }
  return result;
}

async function summaryVisible(page: Page): Promise<boolean> {
  return (await page.getByRole("region", { name: "Game summary" }).count()) > 0;
}

async function promptVisible(page: Page): Promise<boolean> {
  return (await page.locator('[data-prompt="true"]:visible').count()) > 0;
}

/** Play only the controls exposed by Play, using a deterministic random choice. */
export async function autoplay(page: Page, options: AutoplayOptions): Promise<AutoplayResult> {
  const random = randomSource(options.seed ?? 42);
  let moves = 0;
  let selected = false;
  let prompt = false;
  let iterations = 0;
  const iterationLimit = options.maxMoves * 5 + 40;
  while (iterations < iterationLimit) {
    if (await summaryVisible(page)) {
      await options.onStep?.(page, moves);
      return { moves, ended: true, prompt };
    }
    if ((await promptVisible(page)) && !prompt) {
      prompt = true;
      await options.onPrompt?.(page);
    }
    await options.onStep?.(page, moves);
    const offered = await candidates(page, selected);
    if (offered.length === 0) {
      if (selected) {
        await page.keyboard.press("Escape");
        selected = false;
      } else {
        await page.waitForTimeout(50);
      }
      iterations += 1;
      continue;
    }
    const choice = offered[random() % offered.length]!;
    if (choice.proxy) {
      await choice.locator.focus();
      await page.keyboard.press("Enter");
    } else {
      await choice.locator.click();
    }
    await page.waitForTimeout(40);
    const alerts = await page.getByRole("alert").count();
    if (alerts > 0) {
      const message = await page.getByRole("alert").first().innerText();
      throw new Error(`Offered control ${JSON.stringify(choice.label)} was refused: ${message}`);
    }
    if (choice.proxy && choice.label.startsWith("Pick up ")) {
      selected = true;
    } else {
      selected = false;
      moves += 1;
    }
    iterations += 1;
    if (moves >= options.maxMoves) {
      await options.onStep?.(page, moves);
      return { moves, ended: await summaryVisible(page), prompt };
    }
  }
  throw new Error(`Play did not make progress within ${iterationLimit} control activations.`);
}
