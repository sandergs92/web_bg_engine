import { expect, test } from "@playwright/test";

import { createDefaultProject } from "../test/fixtures/defaultProject.js";
import { loadEditor, openProjectMenu } from "./helpers.js";

function invalidProject() {
  const project = createDefaultProject();
  const second = structuredClone(project.layouts[0]!);
  second.id = "layout-second";
  second.name = "Second layout";
  project.layouts.push(second);
  project.zoneDefinitions.find((zone) => zone.id === "grid")!.grid = { rows: 1, columns: 1 };
  second.setupScript = [
    { id: "setup-move", effectTemplateId: "move-die", parameters: {} },
  ];
  project.effectTemplates = [
    {
      id: "move-die",
      name: "Move die",
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: {
        kind: "moveComponent",
        componentId: { kind: "literal", value: "die" },
        toZoneId: { kind: "literal", value: "grid" },
        position: null,
        cell: { row: 1, column: 1 },
      },
      sourceId: "source-rulebook",
    },
  ];
  return project;
}

test("import errors are plain and technical details stay collapsed", async ({ page }) => {
  await loadEditor(page, { fixture: false });
  const newProject = page.getByRole("dialog", { name: "New project", exact: true });
  if (await newProject.isVisible()) {
    await newProject.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  }
  await openProjectMenu(page);
  await page.locator('input[accept=".json"]').setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(invalidProject())),
  });
  const modal = page.getByRole("dialog", { name: "Could not import project", exact: true });
  await expect(modal).toBeVisible();
  const alert = modal.getByRole("alert");
  await expect(alert).toContainText("Second layout");
  await expect(alert).not.toContainText('"grid"');
  await expect(modal.getByText(/outside grid/)).not.toBeVisible();
  await modal.getByRole("button", { name: "Technical details", exact: true }).click();
  await expect(modal.getByText(/outside grid/)).toBeVisible();
});
