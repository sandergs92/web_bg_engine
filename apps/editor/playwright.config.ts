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
  // The tests run against finished files. A development server sends each browser
  // thousands of modules, stalls with many browsers, and may reload a page.
  webServer: {
    command: "npm run serve:test",
    url: "http://127.0.0.1:4173",
    // A server that is still running may show older code.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
