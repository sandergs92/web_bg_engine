import type { ComponentType, EntityId, Project } from "@web-bg/engine";

export interface ComponentBasicsPatch {
  type?: ComponentType;
  width?: number;
  height?: number;
  quantity?: number | null;
}

const componentTypes: readonly ComponentType[] = ["board", "card", "token", "die"];

function validateDimension(value: number | undefined, label: string): void {
  if (value === undefined) return;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive finite number in millimetres.`);
  }
}

function hasBoardHost(project: Project, componentId: EntityId): boolean {
  return project.layouts.some((layout) => layout.zones.some((layoutZone) => {
    const zone = project.zoneDefinitions.find((item) => item.id === layoutZone.definitionId);
    const hostReference = zone?.host;
    if (hostReference?.kind !== "board") return false;
    const host = layout.components.find((item) => item.id === hostReference.componentId);
    return host?.definitionId === componentId;
  }));
}

/** Apply basic definition edits without changing IDs, references, or visuals. */
export function updateComponentBasics(
  project: Project,
  componentId: EntityId,
  patch: ComponentBasicsPatch,
): Project {
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  if (matches.length !== 1) {
    throw new Error(`Component "${componentId}" must match exactly one definition.`);
  }
  const target = matches[0]!;
  const { type, width, height, quantity } = patch;

  if (type !== undefined) {
    if (!componentTypes.includes(type)) throw new RangeError("Component type must be board, card, token, or die.");
    if (type !== target.type && target.appearance !== undefined) {
      throw new Error(`Component "${componentId}" appearance must match its type; change the appearance separately.`);
    }
    if (type !== "board" && hasBoardHost(project, componentId)) {
      throw new Error(`Component "${componentId}" is the host of a board zone and must remain a board.`);
    }
  }
  validateDimension(width, "Component width");
  validateDimension(height, "Component height");
  if (quantity !== undefined && quantity !== null &&
      (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 0)) {
    throw new RangeError("Component quantity must be null or a non-negative safe integer.");
  }
  if (quantity !== undefined && quantity !== null) {
    let required = 0;
    for (const layout of project.layouts) {
      const count = layout.components.filter((item) => item.definitionId === componentId).length;
      required = Math.max(required, count);
    }
    if (quantity < required) {
      throw new RangeError(`Component quantity ${quantity} is below ${required} instances in a layout.`);
    }
  }

  const next = JSON.parse(JSON.stringify(project)) as Project;
  const definition = next.componentDefinitions.find((item) => item.id === componentId)!;
  if (type !== undefined) definition.type = type;
  if (width !== undefined) definition.size.width = width;
  if (height !== undefined) definition.size.height = height;
  if (quantity !== undefined) definition.quantity = quantity;
  return next;
}
