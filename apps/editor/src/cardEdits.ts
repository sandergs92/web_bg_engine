import { validateVisualDefinitions } from "@web-bg/engine";
import type {
  CardFace,
  CardFaceLayoutDefinition,
  ComponentDefinition,
  EntityId,
  Project,
} from "@web-bg/engine";
import { updateComponentAppearance } from "./appearanceEdits.js";
import { validateCardReferences } from "./attributeEdits.js";

function attributeMap(definition: ComponentDefinition): Map<string, ComponentDefinition["attributes"][number]> {
  return new Map(definition.attributes.map((attribute) => [attribute.id, attribute] as const));
}

/** Replace one card face and validate its layout, icons, and typed fields. */
export function updateCardFace(
  project: Project,
  componentId: EntityId,
  side: "front" | "back",
  face: CardFace,
): Project {
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  if (matches.length !== 1) throw new Error(`Component "${componentId}" must match exactly one definition.`);
  const target = matches[0]!;
  if (target.appearance?.kind !== "card") throw new Error(`Component "${componentId}" must have card appearance.`);
  if (side !== "front" && side !== "back") throw new Error("Card face side must be front or back.");
  const appearance = side === "front"
    ? { kind: "card" as const, front: face, back: target.appearance.back }
    : { kind: "card" as const, front: target.appearance.front, back: face };
  const next = updateComponentAppearance(project, componentId, appearance);
  const updated = next.componentDefinitions.find((item) => item.id === componentId)!;
  validateCardReferences(next, updated, attributeMap(updated));
  return next;
}

/** Replace a reusable card layout without breaking any linked card. */
export function updateCardLayout(
  project: Project,
  layoutId: EntityId,
  layout: CardFaceLayoutDefinition,
): Project {
  const matches = (project.cardLayouts ?? []).filter((item) => item.id === layoutId);
  if (matches.length !== 1) throw new Error(`Card layout "${layoutId}" must match exactly one definition.`);
  if (layout === null || typeof layout !== "object" || layout.id !== layoutId) {
    throw new Error("Card layout ID is immutable.");
  }
  const next = structuredClone(project) as Project;
  const index = next.cardLayouts!.findIndex((item) => item.id === layoutId);
  next.cardLayouts![index] = structuredClone(layout);
  validateVisualDefinitions(next);
  for (const target of next.componentDefinitions) {
    const appearance = target.appearance;
    if (appearance?.kind !== "card" ||
        (appearance.front.layoutId !== layoutId && appearance.back.layoutId !== layoutId)) continue;
    validateCardReferences(next, target, attributeMap(target));
  }
  return next;
}

/** Return the smallest positive region ID not already used by the layout. */
export function nextCardRegionId(layout: CardFaceLayoutDefinition): string {
  const ids = new Set(layout.regions.map((region) => region.id));
  let n = 1;
  while (ids.has(`region-${n}`)) n += 1;
  return `region-${n}`;
}
