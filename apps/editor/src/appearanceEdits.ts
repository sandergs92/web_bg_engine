import { validateVisualDefinitions } from "@web-bg/engine";
import type { ComponentAppearance, EntityId, Project } from "@web-bg/engine";

/** Return the smallest positive face ID not already used by the die. */
export function nextDieFaceId(
  appearance: Extract<ComponentAppearance, { kind: "die" }>,
): string {
  const ids = new Set(appearance.faces.map((face) => face.id));
  let n = 1;
  while (ids.has(`face-${n}`)) n += 1;
  return `face-${n}`;
}

/** Replace one kind-matched appearance and validate the complete project. */
export function updateComponentAppearance(
  project: Project,
  componentId: EntityId,
  appearance: ComponentAppearance,
): Project {
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  if (matches.length !== 1) {
    throw new Error(`Component "${componentId}" must match exactly one definition.`);
  }
  const target = matches[0]!;
  if (appearance === null || typeof appearance !== "object" || appearance.kind !== target.type) {
    throw new Error(`Component "${componentId}" appearance kind must match its type "${target.type}".`);
  }

  // structuredClone preserves non-finite numbers so validation cannot mistake
  // them for JSON null through a stringify/parse round trip.
  const next = structuredClone(project) as Project;
  const nextTarget = next.componentDefinitions.find((item) => item.id === componentId)!;
  nextTarget.appearance = structuredClone(appearance);
  validateVisualDefinitions(next);
  return next;
}
