import { assertValidAttributeValue } from "@web-bg/engine";
import type { AttributeDefinition, AttributeType, EntityId, Project } from "@web-bg/engine";

const attributeTypes: readonly AttributeType[] = ["string", "number", "boolean", "json"];

function validateDefinitions(attributes: AttributeDefinition[]): Map<string, AttributeDefinition> {
  if (!Array.isArray(attributes)) throw new Error("Component attributes must be an array.");
  const byId = new Map<string, AttributeDefinition>();
  for (const definition of attributes) {
    if (
      definition === null || typeof definition !== "object" || Array.isArray(definition) ||
      typeof definition.id !== "string" || !definition.id.trim() ||
      typeof definition.name !== "string" || !definition.name.trim()
    ) {
      throw new Error("Each component attribute must have a nonempty string ID and name.");
    }
    if (byId.has(definition.id)) throw new Error(`Duplicate component attribute ID "${definition.id}".`);
    if (!attributeTypes.includes(definition.type)) {
      throw new Error(`Component attribute "${definition.id}" has an invalid type.`);
    }
    if ("optional" in definition && typeof definition.optional !== "boolean") {
      throw new Error(`Component attribute "${definition.id}" optional must be a boolean.`);
    }
    assertValidAttributeValue(definition.defaultValue, definition.type,
      `Component attribute definition "${definition.id}" default value`,
      definition.optional === true);
    byId.set(definition.id, definition);
  }
  return byId;
}

function validateInstances(
  project: Project,
  componentId: EntityId,
  byId: ReadonlyMap<string, AttributeDefinition>,
): void {
  for (const layout of project.layouts) {
    for (const instance of layout.components) {
      if (instance.definitionId !== componentId) continue;
      for (const override of instance.attributes) {
        const definition = byId.get(override.definitionId);
        if (definition === undefined) {
          throw new Error(`Layout "${layout.id}" component "${instance.id}" references missing attribute "${override.definitionId}".`);
        }
        if (override.type !== definition.type) {
          throw new Error(`Layout "${layout.id}" component "${instance.id}" attribute override "${override.definitionId}" has the wrong type.`);
        }
        assertValidAttributeValue(override.value, definition.type,
          `Layout "${layout.id}" component "${instance.id}" attribute override ` +
            `"${override.definitionId}" value`,
          definition.optional === true);
      }
    }
  }
}

export function validateCardReferences(
  project: Project,
  target: Project["componentDefinitions"][number],
  byId: ReadonlyMap<string, AttributeDefinition>,
): void {
  if (target.appearance?.kind !== "card") return;
  const faceFieldIds = new Set<string>();
  for (const piece of project.componentDefinitions) {
    if (piece.appearance?.kind !== "card") continue;
    for (const face of [piece.appearance.front, piece.appearance.back]) {
      for (const id of Object.keys(face.fields)) faceFieldIds.add(id);
    }
  }
  const hasAttribute = (id: string) => byId.has(id) || faceFieldIds.has(id);
  for (const face of [target.appearance.front, target.appearance.back]) {
    const layouts = (project.cardLayouts ?? []).filter((layout) => layout.id === face.layoutId);
    if (layouts.length !== 1) throw new Error(`Card face must resolve exactly one card layout "${face.layoutId}".`);
    const layout = layouts[0]!;
    const fieldIds = new Set<string>();
    for (const region of layout.regions) {
      if (region.kind !== "field") continue;
      const attributeId = region.fieldAttributeId;
      if (typeof attributeId !== "string" || attributeId.length === 0 || !hasAttribute(attributeId)) {
        throw new Error(`Card layout "${layout.id}" references missing attribute "${attributeId}".`);
      }
      fieldIds.add(attributeId);
    }
    if (typeof face.fields !== "object" || face.fields === null || Array.isArray(face.fields)) {
      throw new Error("Card face fields must be a JSON object.");
    }
    for (const [key, value] of Object.entries(face.fields)) {
      const definition = byId.get(key);
      if (definition === undefined && !faceFieldIds.has(key)) {
        throw new Error(`Card face references missing attribute "${key}".`);
      }
      if (!fieldIds.has(key)) throw new Error(`Card face field "${key}" is not declared by layout "${layout.id}".`);
      assertValidAttributeValue(
        value,
        definition?.type ?? "json",
        `Card face field "${key}" value`,
        definition?.optional === true,
      );
    }
  }
}

export function nextAttributeId(
  componentId: EntityId,
  attributes: readonly AttributeDefinition[],
): string {
  const ids = new Set(attributes.map((attribute) => attribute.id));
  let n = 1;
  while (ids.has(`${componentId}-attribute-${n}`)) n += 1;
  return `${componentId}-attribute-${n}`;
}

/** Replace one definition's attributes without breaking instance or card references. */
export function updateComponentAttributes(
  project: Project,
  componentId: EntityId,
  attributes: AttributeDefinition[],
): Project {
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  if (matches.length !== 1) throw new Error(`Component "${componentId}" must match exactly one definition.`);
  const byId = validateDefinitions(attributes);
  validateInstances(project, componentId, byId);
  validateCardReferences(project, matches[0]!, byId);
  const next = JSON.parse(JSON.stringify(project)) as Project;
  const target = next.componentDefinitions.find((item) => item.id === componentId)!;
  target.attributes = JSON.parse(JSON.stringify(attributes)) as AttributeDefinition[];
  return next;
}
