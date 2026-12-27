/* global fetch */
import { spawn, execFileSync } from "node:child_process";
import console from "node:console";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers";
import { URL, fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { autoplay } from "../test-browser/autoplay.ts";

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

async function openSample(page, base, name) {
  await page.goto(base);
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
    await page.getByRole("navigation", { name: "Design items" }).waitFor();
  }
}

async function sampleNames(page, base) {
  await page.goto(base);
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
    if (names.length === 0) throw new Error("The project menu has no samples.");
    await context.close();
    for (const name of names) {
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
            await openSample(page, base, name);
            await setScheme(page, scheme);
            await setMode(page, "play");
            await capture(page, outputDirectory, "play-start", sample, width, scheme);
            await setMode(page, "design");
            await capture(page, outputDirectory, "design", sample, width, scheme);
            await setMode(page, "play");
            let promptCaptured = false;
            const result = await autoplay(page, {
              maxMoves: 120,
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
