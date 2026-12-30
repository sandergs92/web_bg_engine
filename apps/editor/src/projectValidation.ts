import type { Project, Seat } from "@web-bg/engine";

import { validateCardReferences } from "./attributeEdits.js";
import { errorMessage, plainError } from "./errorMessages.js";
import { initializeEditorGame } from "./game.js";
import { validateDefinition as validateZoneDefinition } from "./zoneEdits.js";

export interface ProjectValidationIssue {
  message: string;
  technical: string;
}

function validateZoneRules(project: Project): void {
  for (const zone of project.zoneDefinitions) {
    validateZoneDefinition(zone);
    if (
      zone.grid !== undefined &&
      (!Number.isSafeInteger(zone.grid.rows) ||
        !Number.isSafeInteger(zone.grid.columns) ||
        zone.grid.rows < 1 ||
        zone.grid.columns < 1)
    ) {
      throw new RangeError(
        `Zone "${zone.id}" grid rows and columns must be positive whole numbers.`,
      );
    }
    if (zone.shape.kind === "polygon") {
      const xs = zone.shape.points.map((point) => point.x);
      const ys = zone.shape.points.map((point) => point.y);
      if (Math.max(...xs) === Math.min(...xs) || Math.max(...ys) === Math.min(...ys)) {
        throw new RangeError(`Polygon zone "${zone.id}" bounds must be positive finite numbers.`);
      }
    }
  }
}

function layoutName(project: Project, id: string): string {
  const layout = project.layouts.find((candidate) => candidate.id === id);
  return layout !== undefined && layout.name !== layout.id ? layout.name : "without a name";
}

function issue(cause: unknown, project: Project, prefix = ""): ProjectValidationIssue {
  return { message: `${prefix}${plainError(cause, project)}`, technical: errorMessage(cause) };
}

/** Validate every layout's setup and return safe and technical diagnostics. */
export function validateProjectLayoutsDetailed(
  project: Project,
  layoutId: string,
  seats: Seat[],
  seed: number,
  assetsValidated = false,
): ProjectValidationIssue | null {
  try {
    validateZoneRules(project);
    for (const piece of project.componentDefinitions) {
      if (piece.appearance?.kind !== "card") continue;
      validateCardReferences(
        project,
        piece,
        new Map(piece.attributes.map((attribute) => [attribute.id, attribute])),
      );
    }
  } catch (cause) {
    return issue(cause, project);
  }
  if (project.layouts.length === 0) {
    try {
      initializeEditorGame({ ...project }, layoutId, seats, seed, {}, assetsValidated);
    } catch (cause) {
      return issue(cause, project);
    }
    return null;
  }
  for (const layout of project.layouts) {
    try {
      initializeEditorGame(
        { ...project },
        layout.id,
        seats,
        seed,
        { setup: true },
        assetsValidated,
      );
    } catch (cause) {
      // An error on the open table needs no address; one elsewhere does.
      const prefix =
        layout.id === layoutId ? "" : `In the layout “${layoutName(project, layout.id)}”: `;
      return issue(cause, project, prefix);
    }
  }
  if (!project.layouts.some((layout) => layout.id === layoutId)) {
    try {
      initializeEditorGame({ ...project }, layoutId, seats, seed, { setup: true }, assetsValidated);
    } catch (cause) {
      return issue(cause, project);
    }
  }
  return null;
}

/** Validate every layout's setup and return a designer-safe error, if any. */
export function validateProjectLayouts(
  project: Project,
  layoutId: string,
  seats: Seat[],
  seed: number,
  assetsValidated = false,
): string | null {
  return (
    validateProjectLayoutsDetailed(project, layoutId, seats, seed, assetsValidated)?.message ?? null
  );
}
