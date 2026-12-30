import { availableParallelism } from "node:os";
import { defineConfig } from "@playwright/test";

const workers = Math.max(1, Math.min(16, Math.floor(availableParallelism() / 4)));

export default defineConfig({
  testDir: "./test-browser",
  fullyParallel: true,
  workers,
  use: {
    browserName: "chromium",
    headless: true,
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
