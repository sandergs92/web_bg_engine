import { initializeGame, validatePresentation, withoutAssets } from "@web-bg/engine";
import type { ApplyResult, InitializeOptions, Project, Seat } from "@web-bg/engine";

/** Validate presentation with pictures, then start the engine without their payloads. */
export function initializeEditorGame(
  project: Project,
  layoutId: string,
  seats: Seat[],
  seed: number,
  options: InitializeOptions = {},
  assetsValidated = false,
): ApplyResult {
  validatePresentation(project, false, assetsValidated);
  return initializeGame(withoutAssets(project), layoutId, seats, seed, options);
}
