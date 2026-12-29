import { initializeEditorGame } from "./game.js";
import type { EntityId, LayoutDefinition, Project, Seat } from "@web-bg/engine";

/** Return the smallest instance ID not used by any layout. */
export function nextComponentInstanceId(
  project: Project,
  definitionId: EntityId,
): string {
  const used = new Set(
    project.layouts.flatMap((layout) =>
      layout.components.map((component) => component.id),
    ),
  );
  let n = 1;
  while (used.has(`${definitionId}-instance-${n}`)) n += 1;
  return `${definitionId}-instance-${n}`;
}

/** Replace one layout and validate only that layout with the engine. */
export function updateLayout(
  project: Project,
  layoutId: EntityId,
  layout: LayoutDefinition,
  seats: readonly Seat[],
): Project {
  const matches = project.layouts.filter((item) => item.id === layoutId);
  if (matches.length !== 1) {
    throw new Error(`Layout "${layoutId}" must match exactly one layout.`);
  }
  if (layout === null || typeof layout !== "object" || layout.id !== layoutId) {
    throw new Error("Layout ID is immutable.");
  }
  if (
    !Array.isArray(layout.zones) ||
    !Array.isArray(layout.components) ||
    !Array.isArray(layout.setupScript)
  ) {
    throw new Error(`Layout "${layoutId}" must contain zone, component, and setup script arrays.`);
  }

  const next = structuredClone(project) as Project;
  const index = next.layouts.findIndex((item) => item.id === layoutId);
  next.layouts[index] = structuredClone(layout);
  initializeEditorGame(next, layoutId, structuredClone(seats) as Seat[], 0);
  return next;
}
