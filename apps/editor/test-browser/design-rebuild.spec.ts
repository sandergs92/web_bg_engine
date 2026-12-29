import { expect, test } from "@playwright/test";

import { samples } from "../src/samples/index.js";
import { createDiceProject } from "../test/fixtures/diceProject.js";
import { presentationSnapshot, stripPresentation } from "../test/helpers.js";
import {
  expectNoForbiddenPanels,
  exportProject,
  importProject,
} from "./design-acceptance-helpers.js";
import { captureProject, compareProjects } from "./design-acceptance-proof.js";
import { rebuildPresentation } from "./design-rebuild-helpers.js";
import { loadEditor } from "./helpers.js";

test.use({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
  permissions: ["clipboard-read", "clipboard-write"],
});

test("Dice fixture: Design restores stripped score sheets", async ({ page }) => {
  test.info().setTimeout(180_000);
  await loadEditor(page, { fixture: false });
  await page.waitForFunction(() => typeof window.__openTestProject === "function");
  const original = createDiceProject();
  await page.evaluate(async (project) => {
    await window.__openTestProject!(project);
  }, original);
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  }
  await importProject(page, stripPresentation(original));
  await rebuildPresentation(page, original);
  const rebuilt = await exportProject(page);
  expect(presentationSnapshot(rebuilt)).toEqual(presentationSnapshot(original));
});

for (const sample of samples) {
  test(`${sample.name}: Design restores the stripped presentation`, async ({ page }) => {
    test.info().setTimeout(180_000);
    try {
      page.setDefaultTimeout(15_000);
      await loadEditor(page, { fixture: false });
      const dialog = page.getByRole("dialog", { name: "New project", exact: true });
      await dialog.getByRole("button", { name: sample.name, exact: true }).click();
      await expect(
        page.getByRole("button", { name: `Project: ${sample.name}`, exact: true }),
      ).toBeVisible();
      const original = sample.load();
      const originalPictures = await captureProject(page);
      await importProject(page, stripPresentation(original));
      await rebuildPresentation(page, original);
      const rebuilt = await exportProject(page);
      expect(presentationSnapshot(rebuilt)).toEqual(presentationSnapshot(original));
      const rebuiltPictures = await captureProject(page);
      await compareProjects(page, originalPictures, rebuiltPictures, `design-rebuild-${sample.id}`);
    } finally {
      await expectNoForbiddenPanels(page);
    }
  });
}
