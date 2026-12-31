import type { Project, Size } from "@web-bg/engine";

import { EditError } from "../edit.js";
import { positiveNumber, wholeNumber } from "./common.js";
import { reconcileOtherPlaces } from "./otherPlaces.js";

export type ProjectField =
  | "name"
  | "description"
  | "tableSize"
  | "tableWidth"
  | "tableHeight"
  | "snapGrid"
  | "rulebookText"
  | "playersMinimum"
  | "playersMaximum";

export interface ProjectFieldPatch {
  name?: string;
  description?: string;
  tableSize?: Size;
  tableWidth?: number;
  tableHeight?: number;
  snapGrid?: Size | null;
  rulebookText?: string;
  playersMinimum?: number;
  playersMaximum?: number;
}

export type ProjectFieldValue = string | number | Size | null;

function requiredText(value: string, label: string): string {
  if (value.trim().length === 0) throw new EditError(`${label} cannot be empty.`);
  return value;
}

function snapGrid(value: Size | null): Size | null {
  if (value === null) return null;
  positiveNumber(value.width, "The snap grid width must be greater than zero.");
  positiveNumber(value.height, "The snap grid height must be greater than zero.");
  return { width: value.width, height: value.height };
}

function playerRange(project: Project, patch: ProjectFieldPatch): Project["seatRange"] {
  const hasMinimum = patch.playersMinimum !== undefined;
  const hasMaximum = patch.playersMaximum !== undefined;
  if (!hasMinimum && !hasMaximum) return project.seatRange;
  const current = project.seatRange ?? { minimum: 2, maximum: 2 };
  let minimum = patch.playersMinimum ?? current.minimum;
  let maximum = patch.playersMaximum ?? current.maximum;
  if (project.seatRange === undefined && hasMinimum !== hasMaximum) {
    if (hasMinimum) maximum = Math.max(2, minimum);
    else minimum = Math.min(2, maximum);
  }
  wholeNumber(minimum, "The minimum number of players must be a whole number.", 1);
  wholeNumber(maximum, "The maximum number of players must be a whole number.", 1);
  if (minimum > maximum) {
    throw new EditError("The minimum number of players cannot exceed the maximum.");
  }
  return { minimum, maximum };
}

/** Set one project field, or several fields in one atomic edit. */
export function setProjectField(
  project: Project,
  field: ProjectField,
  value: ProjectFieldValue,
): Project;
export function setProjectField(project: Project, patch: ProjectFieldPatch): Project;
export function setProjectField(
  project: Project,
  fieldOrPatch: ProjectField | ProjectFieldPatch,
  value?: ProjectFieldValue,
): Project {
  const patch =
    typeof fieldOrPatch === "string"
      ? ({ [fieldOrPatch]: value } as ProjectFieldPatch)
      : fieldOrPatch;
  let next = project;
  if (patch.name !== undefined) {
    next = { ...next, name: requiredText(patch.name, "The project name") };
  }
  if (patch.description !== undefined) {
    if (typeof patch.description !== "string") {
      throw new EditError("The project description must be text.");
    }
    next = { ...next, description: patch.description };
  }
  if (
    patch.tableSize !== undefined ||
    patch.tableWidth !== undefined ||
    patch.tableHeight !== undefined
  ) {
    const width = patch.tableWidth ?? patch.tableSize?.width ?? next.table.width;
    const height = patch.tableHeight ?? patch.tableSize?.height ?? next.table.height;
    positiveNumber(width, "The table width must be greater than zero.");
    positiveNumber(height, "The table height must be greater than zero.");
    next = { ...next, table: { ...next.table, width, height } };
  }
  if (patch.snapGrid !== undefined) {
    next = { ...next, table: { ...next.table, snapGrid: snapGrid(patch.snapGrid) } };
  }
  if (patch.rulebookText !== undefined) {
    if (typeof patch.rulebookText !== "string") {
      throw new EditError("The rulebook text must be text.");
    }
    next = {
      ...next,
      rulebook: { ...next.rulebook, markdown: patch.rulebookText },
    };
  }
  const range = playerRange(next, patch);
  if (range !== undefined && range !== next.seatRange) {
    next = reconcileOtherPlaces({ ...next, seatRange: range }, range.maximum);
  }
  return next;
}
