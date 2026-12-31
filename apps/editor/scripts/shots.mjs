/* global fetch, window, document */
import { spawn, execFileSync } from "node:child_process";
import console from "node:console";
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers";
import { URL, fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { autoplay } from "../test-browser/autoplay.ts";

const hexGames = JSON.parse(
  readFileSync(
    new URL("../../../packages/engine/test/fixtures/hex-games.json", import.meta.url),
    "utf8",
  ),
);

const appDirectory = fileURLToPath(new URL("../", import.meta.url));
const rootDirectory = path.resolve(appDirectory, "../..");
const outputDirectory = process.argv[2]
  ? path.resolve(process.argv[2])
  : fileURLToPath(new URL("../screenshots/", import.meta.url));
const viteBinary = path.resolve(rootDirectory, "node_modules/.bin/vite");

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("No free port.");
  const port = address.port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitForServer(url, child) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null) throw new Error("Vite stopped before becoming ready.");
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Vite did not become ready.");
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGTERM");
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3000))]);
}

function slug(name) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "sample"
  );
}

async function dismissNewProject(page) {
  const dialog = page.getByRole("dialog", { name: "New project" });
  const visible = await dialog.waitFor({ state: "visible", timeout: 750 }).then(
    () => true,
    () => false,
  );
  if (visible) await dialog.getByRole("button", { name: "Close", exact: true }).click();
}

async function openSample(page, base, name) {
  await page.goto(base);
  await dismissNewProject(page);
  await page.getByRole("button", { name: /^Project:/ }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
  await page.getByRole("button", { name: `Project: ${name}`, exact: true }).waitFor();
}

async function setScheme(page, scheme) {
  const label = scheme === "dark" ? "Dark" : "Light";
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
  await page.getByRole("button", { name: `Theme: ${label}`, exact: true }).waitFor();
}

async function setMode(page, mode) {
  const modes = page.getByRole("radiogroup", { name: "Design or Play" });
  await modes.getByText(mode === "play" ? "Play" : "Design", { exact: true }).click();
  if (mode === "play") {
    await page.getByRole("complementary", { name: "Play sidebar" }).waitFor();
  } else {
    await page.locator("section[aria-label='Design canvas']").waitFor();
  }
}

async function sampleNames(page, base) {
  await page.goto(base);
  await dismissNewProject(page);
  await page.getByRole("button", { name: /^Project:/ }).click();
  await page.locator("[data-menu-dropdown]:visible").waitFor();
  const names = await page.getByRole("menuitem").allInnerTexts();
  const actions = new Set(["New project…", "Import…", "Export", "Rename…"]);
  return names.map((name) => name.trim()).filter((name) => !actions.has(name));
}

async function capture(page, output, screen, sample, width, scheme) {
  const file = path.join(output, `${screen}-${sample}-${width}-${scheme}.png`);
  await page.screenshot({ path: file, fullPage: true });
}

async function startDeal(page, seed) {
  await page.getByRole("button", { name: "New game options", exact: true }).click();
  await page.getByRole("menuitem", { name: "Start from a deal number…", exact: true }).click();
  await page.getByLabel("Deal number", { exact: true }).fill(String(seed));
  await page.getByRole("button", { name: "Start this deal", exact: true }).click();
  await page.getByRole("dialog", { name: "Start from a deal number…" }).waitFor({
    state: "detached",
  });
}

async function openLayout(page, name) {
  const layout = page.getByRole("combobox", { name: "Layout", exact: true });
  await layout.click();
  await page.getByRole("option", { name, exact: true }).click();
  await layout.waitFor({ state: "visible" });
}

async function setPlayers(page, count) {
  await page.getByRole("combobox", { name: "Players", exact: true }).click();
  await page.getByRole("option", { name: String(count), exact: true }).click();
  await page.getByRole("combobox", { name: "Players", exact: true }).waitFor({
    state: "visible",
  });
}

async function captureTownSamples(page, base, output, width, scheme) {
  await openSample(page, base, "Dice town");
  await setScheme(page, scheme);
  for (const players of [2, 3, 4]) {
    await setMode(page, "play");
    await setPlayers(page, players);
    await startDeal(page, players);
    const sample = `dice-town-${players}p`;
    await capture(page, output, "play-start", sample, width, scheme);
    await setMode(page, "design");
    await captureDesignSurfaces(page, output, "design", sample, width, scheme);
    await setMode(page, "play");
    let middle = false;
    let prompt = false;
    const result = await autoplay(page, {
      maxMoves: players === 2 ? 2000 : 60,
      seed: players,
      onStep: async (current, moves) => {
        if (!middle && moves >= 20) {
          middle = true;
          await capture(current, output, "play-middle", sample, width, scheme);
        }
      },
      onPrompt: async (current) => {
        if (prompt) return;
        prompt = true;
        await capture(current, output, "play-prompt", sample, width, scheme);
      },
    });
    if (result.ended) await capture(page, output, "play-end", sample, width, scheme);
  }
}

async function clickHexMove(page, move) {
  if (move.type === "custom.swap") {
    await page.getByRole("button", { name: "Swap", exact: true }).click();
    await page.waitForTimeout(50);
    return;
  }
  if (move.type !== "component.move" || typeof move.payload.cell !== "object") {
    throw new Error(`Unsupported pinned Hex move ${move.id}.`);
  }
  const point = await page.evaluate((payload) => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    const cell = getScene().items.find(
      (item) =>
        item.kind === "cell" &&
        item.zoneId === payload.toZoneId &&
        item.cell.row === payload.cell.row &&
        item.cell.column === payload.cell.column,
    );
    const canvas = document.querySelector('canvas[aria-label="Game table"]');
    if (cell?.kind !== "cell" || canvas === null) throw new Error("Missing pinned cell.");
    const bounds = canvas.getBoundingClientRect();
    return {
      x: bounds.x + cell.box.x + cell.box.width / 2,
      y: bounds.y + cell.box.y + cell.box.height / 2,
    };
  }, move.payload);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(50);
}

async function captureHexSamples(page, base, output, width, scheme) {
  await openSample(page, base, "Hex");
  await setScheme(page, scheme);
  for (const game of hexGames) {
    await openLayout(page, game.layout);
    await setMode(page, "design");
    const sample = `hex-${slug(game.layout)}`;
    await capture(page, output, "design", sample, width, scheme);
    await setMode(page, "play");
    await startDeal(page, game.seed);
    await capture(page, output, "play-start", sample, width, scheme);
    for (const [index, move] of game.moves.entries()) {
      await clickHexMove(page, move);
      if (index === 2) await capture(page, output, "play-middle", sample, width, scheme);
    }
    const marks = await page.evaluate(() => {
      const getScene = window.__tableScene;
      return getScene?.().items.filter((item) => item.kind === "mark").length ?? 0;
    });
    if (marks === 0) throw new Error(`The winning chain is not marked for ${game.layout}.`);
    if ((await page.getByRole("region", { name: "Game summary", exact: true }).count()) === 0) {
      throw new Error(`The pinned Hex game did not end for ${game.layout}.`);
    }
    await capture(page, output, "play-end", sample, width, scheme);
  }
}

async function clickPiece(page, componentId) {
  const point = await page.evaluate((id) => {
    const getScene = window.__tableScene;
    if (getScene === undefined) throw new Error("The table scene is unavailable.");
    const piece = getScene().items.find(
      (item) => item.kind === "piece" && item.piece.componentId === id,
    );
    const canvas = document.querySelector('canvas[aria-label="Game table"]');
    if (piece?.kind !== "piece" || canvas === null) throw new Error(`Missing piece ${id}.`);
    const bounds = canvas.getBoundingClientRect();
    return {
      x: bounds.x + piece.box.x + piece.box.width / 2,
      y: bounds.y + piece.box.y + piece.box.height / 2,
    };
  }, componentId);
  await page.mouse.click(point.x, point.y);
}

async function captureDesignSurfaces(page, output, prefix, sample, width, scheme) {
  const surfaces = [
    ["Table", prefix],
    ["Pieces", `${prefix}-pieces`],
    ["Card faces", `${prefix}-card-faces`],
  ];
  for (const [surface, screen] of surfaces) {
    await page.getByRole("tab", { name: surface, exact: true }).click();
    await page.waitForTimeout(100);
    await capture(page, output, screen, sample, width, scheme);
  }
}

async function openTemplate(page, base, name) {
  await page.goto(base);
  await dismissNewProject(page);
  await page.getByRole("button", { name: /^Project:/ }).click();
  await page.getByRole("menuitem", { name: "New project…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: `Project: ${name}`, exact: true }).waitFor();
}

async function fewFreeMoves(page, name) {
  if (name === "Card game") {
    const draw = page.getByRole("button", { name: "Draw from Draw pile", exact: true }).first();
    for (let index = 0; index < 3; index += 1) {
      await draw.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(100);
    }
    return;
  }
  for (let index = 0; index < 3; index += 1) {
    const geometry = await page.evaluate(() => {
      const getScene = window.__tableScene;
      if (getScene === undefined) throw new Error("The table scene is unavailable.");
      const items = getScene().items;
      const piece = items.find(
        (item) =>
          item.kind === "piece" && item.piece.componentId?.startsWith("blue-piece") === true,
      );
      const cells = items.filter((item) => item.kind === "cell" && item.zoneId === "squares");
      const occupiedCells = items
        .filter(
          (item) =>
            item.kind === "piece" && item.piece.zoneId === "squares" && item.piece.cell !== null,
        )
        .map((item) => item.piece.cell);
      const occupied = new Set(occupiedCells.map((cell) => `${cell.row},${cell.column}`));
      if (piece === undefined || cells.length === 0) throw new Error("No board move is available.");
      const columnCount = Math.max(1, ...occupiedCells.map((cell) => cell.column + 1));
      let cell = cells[0];
      for (let index = 0; index < cells.length; index += 1) {
        const address = {
          row: Math.floor(index / columnCount),
          column: index % columnCount,
        };
        const candidate = cells.find(
          (item) => item.cell.row === address.row && item.cell.column === address.column,
        );
        if (candidate !== undefined && !occupied.has(`${address.row},${address.column}`)) {
          cell = candidate;
          break;
        }
      }
      return {
        piece: { x: piece.box.x, y: piece.box.y, width: piece.box.width, height: piece.box.height },
        cell: { x: cell.box.x, y: cell.box.y, width: cell.box.width, height: cell.box.height },
      };
    });
    const canvas = page.getByRole("img", { name: "Game table" });
    const bounds = await canvas.boundingBox();
    if (bounds === null) throw new Error("The table has no bounds.");
    await page.mouse.move(
      bounds.x + geometry.piece.x + geometry.piece.width / 2,
      bounds.y + geometry.piece.y + geometry.piece.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      bounds.x + geometry.cell.x + geometry.cell.width / 2,
      bounds.y + geometry.cell.y + geometry.cell.height / 2,
      { steps: 8 },
    );
    await page.mouse.up();
    await page.waitForTimeout(800);
  }
}

async function captureTemplates(page, base, output, name, width, scheme) {
  const sample = slug(name);
  await openTemplate(page, base, name);
  await setScheme(page, scheme);
  await setMode(page, "design");
  await captureDesignSurfaces(page, output, "template-design", sample, width, scheme);
  await setMode(page, "play");
  await capture(page, output, "template-play-start", sample, width, scheme);
  await fewFreeMoves(page, name);
  await page.mouse.move(0, 0);
  await capture(page, output, "template-play-moves", sample, width, scheme);
}

async function captureDialog(page, base, output, width, scheme) {
  await page.goto(base);
  await dismissNewProject(page);
  await setScheme(page, scheme);
  await page.getByRole("button", { name: /^Project:/ }).click();
  await page.getByRole("menuitem", { name: "New project…", exact: true }).click();
  await page.getByRole("dialog", { name: "New project" }).waitFor();
  await capture(page, output, "new-project", "dialog", width, scheme);
}

async function run() {
  execFileSync("npm", ["run", "build", "--workspace", "@web-bg/engine"], {
    cwd: rootDirectory,
    stdio: "inherit",
  });
  await mkdir(outputDirectory, { recursive: true });
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(
    process.execPath,
    [viteBinary, "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { cwd: appDirectory, stdio: "ignore" },
  );
  let browser;
  try {
    await waitForServer(base, child);
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const names = await sampleNames(page, base);
    const requested = process.env.SHOT_SAMPLES;
    const selectedNames = requested === undefined
      ? names
      : names.filter((name) => requested.split(",").includes(name));
    if (selectedNames.length === 0) throw new Error("The project menu has no samples.");
    await context.close();
    for (const width of [1440, 1024]) {
      for (const scheme of ["light", "dark"]) {
        const context = await browser.newContext({
          viewport: { width, height: width === 1440 ? 900 : 768 },
          reducedMotion: "reduce",
        });
        const page = await context.newPage();
        try {
          await captureDialog(page, base, outputDirectory, width, scheme);
        } finally {
          await context.close();
        }
      }
    }
    for (const name of ["Card game", "Board game"]) {
      for (const width of [1440, 1024]) {
        for (const scheme of ["light", "dark"]) {
          const context = await browser.newContext({
            viewport: { width, height: width === 1440 ? 900 : 768 },
            reducedMotion: "reduce",
          });
          const page = await context.newPage();
          try {
            await captureTemplates(page, base, outputDirectory, name, width, scheme);
          } finally {
            await context.close();
          }
        }
      }
    }
    for (const name of selectedNames) {
      const sample = slug(name);
      for (const width of [1440, 1024]) {
        const height = width === 1440 ? 900 : 768;
        for (const scheme of ["light", "dark"]) {
          const context = await browser.newContext({
            viewport: { width, height },
            reducedMotion: "reduce",
          });
          const page = await context.newPage();
          try {
            if (name === "Hex") {
              await captureHexSamples(page, base, outputDirectory, width, scheme);
              continue;
            }
            if (name === "Dice town") {
              await captureTownSamples(page, base, outputDirectory, width, scheme);
              continue;
            }
            await openSample(page, base, name);
            await setScheme(page, scheme);
            await setMode(page, "play");
            await capture(page, outputDirectory, "play-start", sample, width, scheme);
            await setMode(page, "design");
            await captureDesignSurfaces(page, outputDirectory, "design", sample, width, scheme);
            await setMode(page, "play");
            if (name === "Yacht dice") {
              await page.getByRole("button", { name: "Roll the dice", exact: true }).click();
              await clickPiece(page, "die-1");
              await clickPiece(page, "die-2");
              const third = page.getByRole("checkbox", { name: "Keep: Die 3", exact: true });
              await third.focus();
              await page.keyboard.press("Space");
              await capture(page, outputDirectory, "play-chosen", sample, width, scheme);
              await page.getByRole("button", { name: "Roll the other dice", exact: true }).click();
            }
            let promptCaptured = false;
            const result = await autoplay(page, {
              maxMoves: name === "Yacht dice" ? 500 : 120,
              seed: 42,
              onPrompt: async (current) => {
                if (promptCaptured) return;
                promptCaptured = true;
                await capture(current, outputDirectory, "play-prompt", sample, width, scheme);
              },
            });
            if (result.ended) {
              await capture(page, outputDirectory, "play-end", sample, width, scheme);
            }
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    if (browser !== undefined) await browser.close();
    await stopServer(child);
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
