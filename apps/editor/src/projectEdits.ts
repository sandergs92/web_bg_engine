import type { Project } from "@web-bg/engine";

export interface ProjectMetadataPatch {
  name?: string;
  description?: string;
  rulebookMarkdown?: string;
  rulebookVersion?: string;
  tableWidth?: number;
  tableHeight?: number;
}

function validateText(value: string | undefined, label: string, required: boolean): void {
  if (value === undefined) return;
  if (typeof value !== "string" || (required && value.trim().length === 0)) {
    throw new Error(`${label} must be ${required ? "a nonempty" : "a"} string.`);
  }
}

function validateDimension(value: number | undefined, label: string): void {
  if (value === undefined) return;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive finite number in millimetres.`);
  }
}

/** Apply metadata edits without retaining mutable input data. */
export function updateProjectMetadata(project: Project, patch: ProjectMetadataPatch): Project {
  validateText(patch.name, "Project name", true);
  validateText(patch.description, "Project description", false);
  validateText(patch.rulebookMarkdown, "Rulebook Markdown", false);
  validateText(patch.rulebookVersion, "Rulebook version", true);
  validateDimension(patch.tableWidth, "Table width");
  validateDimension(patch.tableHeight, "Table height");

  const next = JSON.parse(JSON.stringify(project)) as Project;
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.description !== undefined) next.description = patch.description;
  if (patch.rulebookMarkdown !== undefined) next.rulebook.markdown = patch.rulebookMarkdown;
  if (patch.rulebookVersion !== undefined) next.rulebook.version = patch.rulebookVersion;
  if (patch.tableWidth !== undefined) next.table.width = patch.tableWidth;
  if (patch.tableHeight !== undefined) next.table.height = patch.tableHeight;
  return next;
}
