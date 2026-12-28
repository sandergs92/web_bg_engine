import type {
  CardRegionDefinition,
  CardSide,
  JsonValue,
  Project,
  ValueStyle,
} from "@web-bg/engine";

import { exampleCardDefinition, faceUsers } from "./data.js";

export function valueKey(value: JsonValue | undefined): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value) ?? String(value);
}

export function valueLabel(value: JsonValue | undefined): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value) ?? String(value);
}

export function attributeName(project: Project, attributeId: string): string {
  for (const piece of project.componentDefinitions) {
    const attribute = piece.attributes.find((candidate) => candidate.id === attributeId);
    if (attribute !== undefined) return attribute.name;
  }
  const attribute = project.attributes.find((candidate) => candidate.id === attributeId);
  return attribute?.name ?? "Value";
}

export function attributeOptions(
  project: Project,
  cardsOnly = false,
): { value: string; label: string }[] {
  const options = new Map<string, string>();
  for (const piece of project.componentDefinitions) {
    if (cardsOnly && piece.type !== "card") continue;
    for (const attribute of piece.attributes) options.set(attribute.id, attribute.name);
    if (piece.appearance?.kind === "card") {
      for (const face of [piece.appearance.front, piece.appearance.back]) {
        for (const id of Object.keys(face.fields)) options.set(id, attributeName(project, id));
      }
    }
  }
  return [...options].map(([value, label]) => ({ value, label }));
}

export function regionLabel(project: Project, region: CardRegionDefinition): string {
  if (region.kind === "title") return "Name";
  if (region.kind === "text") return "Text";
  if (region.kind === "image") return "Picture";
  if (region.kind === "icon") return "Symbol";
  const attribute = region.fieldAttributeId;
  return attribute === null ? "Value" : `Value: ${attributeName(project, attribute)}`;
}

export interface CardValue {
  key: string;
  label: string;
  style?: ValueStyle;
}

/** Values in card order, followed by any styles that are not currently in use. */
export function valuesForAttribute(
  project: Project,
  faceId: string,
  attributeId: string,
  side: CardSide,
): CardValue[] {
  const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
  if (face === undefined) return [];
  const users = faceUsers(project, faceId, side);
  const definitions = users.length > 0 ? users : [exampleCardDefinition(project, face, side)];
  const values: CardValue[] = [];
  const seen = new Set<string>();
  for (const definition of definitions) {
    const cardFace =
      definition.appearance?.kind === "card" ? definition.appearance[side] : undefined;
    const attribute = definition.attributes.find((candidate) => candidate.id === attributeId);
    const value =
      cardFace !== undefined && Object.hasOwn(cardFace.fields, attributeId)
        ? cardFace.fields[attributeId]
        : attribute?.defaultValue;
    if (value === undefined) continue;
    const key = valueKey(value);
    if (seen.has(key)) continue;
    seen.add(key);
    const style = face.valueStyles?.[attributeId]?.[key];
    values.push({ key, label: valueLabel(value), ...(style === undefined ? {} : { style }) });
  }
  for (const [key, style] of Object.entries(face.valueStyles?.[attributeId] ?? {})) {
    if (seen.has(key)) continue;
    seen.add(key);
    values.push({ key, label: key, style });
  }
  return values;
}
