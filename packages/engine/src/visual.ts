import { assertValidAttributeValue } from "./attributes.js";
import { TOKEN_SHAPES } from "./presentation.js";
import type {
  CardFace,
  CardFaceLayoutDefinition,
  ComponentAppearance,
  ComponentDefinition,
  Project,
} from "./types.js";

const regionKinds: readonly string[] = ["title", "text", "icon", "image", "field"];
const appearanceKinds: readonly string[] = ["board", "card", "token", "die"];

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function uniqueIds(ids: readonly unknown[], label: string): string[] {
  const seen: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || id.length === 0) {
      throw new Error(`${label} IDs must be non-empty strings.`);
    }
    if (seen.includes(id)) throw new Error(`Duplicate ${label} ID "${id}".`);
    seen.push(id);
  }
  return seen;
}

function objectId(value: unknown, label: string): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return (value as Record<string, unknown>).id;
}

function validateLayouts(project: Project): CardFaceLayoutDefinition[] {
  const layouts = project.cardLayouts;
  if (layouts === undefined) return [];
  if (!Array.isArray(layouts)) throw new Error("Card layouts must be an array.");
  uniqueIds(layouts.map((layout) => objectId(layout, "card layout")), "card layout");
  for (const layout of layouts) {
    if (!Array.isArray(layout.regions)) {
      throw new Error(`Card layout "${layout.id}" regions must be an array.`);
    }
    uniqueIds(layout.regions.map((region) => objectId(region, `region in card layout "${layout.id}"`)), `regions for card layout "${layout.id}"`);
    for (const region of layout.regions) {
      if (!regionKinds.includes(region.kind)) {
        throw new Error(`Card layout "${layout.id}" has unknown region kind "${String(region.kind)}".`);
      }
      if (!finite(region.x) || !finite(region.y) || !finite(region.width) || !finite(region.height) || region.width <= 0 || region.height <= 0) {
        throw new RangeError(`Card region "${region.id}" must have finite coordinates and positive finite size.`);
      }
      if (region.kind === "field") {
        if (typeof region.fieldAttributeId !== "string" || region.fieldAttributeId.length === 0) {
          throw new Error(`Field region "${region.id}" requires a non-empty fieldAttributeId.`);
        }
      } else if (region.fieldAttributeId !== null) {
        throw new Error(`Non-field region "${region.id}" requires a null fieldAttributeId.`);
      }
    }
  }
  return layouts;
}

function validateFace(face: CardFace, definition: ComponentDefinition, layouts: CardFaceLayoutDefinition[], label: string): void {
  if (typeof face !== "object" || face === null || Array.isArray(face)) {
    throw new Error(`${label} must be an object.`);
  }
  const layout = layouts.find((candidate) => candidate.id === face.layoutId);
  if (layout === undefined) throw new Error(`${label} references unknown card layout "${String(face.layoutId)}".`);
  if (typeof face.title !== "string" || typeof face.text !== "string") {
    throw new Error(`${label} title and text must be strings.`);
  }
  if (face.image !== null && typeof face.image !== "string") {
    throw new Error(`${label} image must be null or a string.`);
  }
  if (!Array.isArray(face.icons)) throw new Error(`${label} icons must be an array.`);
  const icons = uniqueIds(face.icons, `${label} icon`);
  const definitionIcons = definition.icons.map((icon) => icon.id);
  for (const icon of icons) {
    if (!definitionIcons.includes(icon)) throw new Error(`${label} references unknown icon "${icon}".`);
  }
  if (!Object.prototype.hasOwnProperty.call(face, "fields") || typeof face.fields !== "object" || face.fields === null || Array.isArray(face.fields)) {
    throw new Error(`${label} fields must be a JSON object.`);
  }
  assertValidAttributeValue(face.fields, "json", `${label} fields`);
  const fieldIds = layout.regions.filter((region) => region.kind === "field").map((region) => region.fieldAttributeId);
  for (const key of Object.keys(face.fields)) {
    if (!fieldIds.includes(key)) throw new Error(`${label} has undeclared field "${key}".`);
  }
}

function validateAppearance(definition: ComponentDefinition, layouts: CardFaceLayoutDefinition[]): void {
  const appearance: ComponentAppearance | undefined = definition.appearance;
  if (appearance === undefined) return;
  if (typeof appearance !== "object" || appearance === null) throw new Error(`Component "${definition.id}" appearance must be an object.`);
  if (!appearanceKinds.includes(appearance.kind)) throw new Error(`Component "${definition.id}" has unknown appearance kind "${String(appearance.kind)}".`);
  if (appearance.kind !== definition.type) throw new Error(`Component "${definition.id}" appearance kind "${appearance.kind}" does not match its type "${definition.type}".`);
  const label = `Component "${definition.id}" ${appearance.kind} appearance`;
  if (appearance.kind === "board") {
    if (typeof appearance.image !== "string") throw new Error(`${label} image must be a string.`);
  } else if (appearance.kind === "card") {
    validateFace(appearance.front, definition, layouts, `${label} front`);
    validateFace(appearance.back, definition, layouts, `${label} back`);
  } else if (appearance.kind === "token") {
    if (!TOKEN_SHAPES.includes(appearance.shape)) throw new Error(`${label} has unknown token shape "${String(appearance.shape)}".`);
    if (typeof appearance.color !== "string" || appearance.color.length === 0) throw new Error(`${label} color must be a non-empty string.`);
    if (appearance.shape === "custom") {
      if (!Array.isArray(appearance.customShape)) throw new Error(`${label} customShape must be an array for a custom token.`);
      for (const point of appearance.customShape) {
        if (typeof point !== "object" || point === null || Array.isArray(point) || !finite(point.x) || !finite(point.y)) {
          throw new Error(`${label} customShape must contain finite Point records.`);
        }
      }
    } else if (appearance.customShape !== null) throw new Error(`${label} customShape must be null for non-custom tokens.`);
  } else {
    if (!Number.isInteger(appearance.sideCount) || appearance.sideCount < 2 || appearance.sideCount > 20) throw new RangeError(`${label} sideCount must be an integer from 2 to 20.`);
    if (!Array.isArray(appearance.faces) || appearance.faces.length !== appearance.sideCount) throw new Error(`${label} must have exactly sideCount faces.`);
    uniqueIds(appearance.faces.map((face) => objectId(face, `${label} face`)), `${label} face`);
    const icons = definition.icons.map((icon) => icon.id);
    for (const face of appearance.faces) {
      if (typeof face !== "object" || face === null || Array.isArray(face)) throw new Error(`${label} faces must be objects.`);
      if (typeof face.text !== "string") throw new Error(`${label} face "${face.id}" text must be a string.`);
      if (face.icon !== null && !icons.includes(face.icon)) throw new Error(`${label} face "${face.id}" references unknown icon "${String(face.icon)}".`);
      if (face.value !== null && !finite(face.value)) throw new RangeError(`${label} face "${face.id}" value must be null or a finite number.`);
    }
  }
}

/** Validate authored visual JSON without changing or normalizing it. */
export function validateVisualDefinitions(project: Project): void {
  const layouts = validateLayouts(project);
  for (const definition of project.componentDefinitions) {
    for (const icon of definition.icons) {
      if (
        icon.picture !== undefined &&
        (typeof icon.picture !== "string" ||
          !icon.picture.startsWith("asset:") ||
          icon.picture.length === "asset:".length)
      ) {
        throw new Error(`Component "${definition.id}" symbol picture must be an asset reference.`);
      }
    }
    validateAppearance(definition, layouts);
  }
}
