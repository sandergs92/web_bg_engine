import { assertValidAttributeValue } from "@web-bg/engine";
import type {
  Audience,
  Attribute,
  AttributeDefinition,
  AttributeType,
  ComponentDefinition,
  ComponentStateLook,
  ComponentType,
  EntityId,
  JsonValue,
  Project,
} from "@web-bg/engine";

import { EditError } from "../edit.js";
import { convertValue, parseBooleanText, parseNumberText } from "../sheet/values.js";
import { deleteZone } from "./zones.js";
import {
  defaultAttributeValue,
  newId,
  positiveNumber,
  replaceById,
  requireOne,
  wholeNumber,
} from "./common.js";

function columnAttributes(project: Project, kind: ComponentType): AttributeDefinition[] {
  const columns = new Map<string, AttributeDefinition>();
  for (const piece of project.componentDefinitions) {
    if (piece.type !== kind) continue;
    for (const attribute of piece.attributes) {
      if (!columns.has(attribute.id)) columns.set(attribute.id, structuredClone(attribute));
    }
  }
  return [...columns.values()];
}

const sizes: Record<ComponentType, { width: number; height: number }> = {
  board: { width: 300, height: 200 },
  card: { width: 63.5, height: 88 },
  token: { width: 20, height: 20 },
  die: { width: 20, height: 20 },
};

function pieceNamed(project: Project, pieceId: EntityId): ComponentDefinition {
  return requireOne(project.componentDefinitions, pieceId, "piece");
}

function validatePiece(piece: ComponentDefinition): void {
  if (piece.name !== undefined && piece.name.trim().length === 0) {
    throw new EditError("The piece name cannot be empty.");
  }
  positiveNumber(piece.size.width, "The piece width must be greater than zero.");
  positiveNumber(piece.size.height, "The piece height must be greater than zero.");
  if (piece.quantity !== null) {
    wholeNumber(piece.quantity, "The supply must be a whole number or unlimited.");
  }
  if (piece.appearance !== undefined && piece.appearance.kind !== piece.type) {
    throw new EditError("The piece kind and its appearance do not match.");
  }
}

/** Add a piece definition; starting copies are edited in each layout. */
export function addPiece(project: Project, type: ComponentType, name: string): Project {
  if (name.trim().length === 0) throw new EditError("The piece name cannot be empty.");
  const definition: ComponentDefinition = {
    id: newId(project, name),
    type,
    name,
    size: { ...sizes[type] },
    quantity: null,
    states: [],
    attributes: columnAttributes(project, type),
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
  return {
    ...project,
    componentDefinitions: [...project.componentDefinitions, definition],
  };
}

export function updatePiece(
  project: Project,
  pieceId: EntityId,
  patch: Partial<ComponentDefinition>,
): Project {
  const current = pieceNamed(project, pieceId);
  if (patch.id !== undefined && patch.id !== pieceId) {
    throw new EditError("A piece cannot change its internal identity.");
  }
  const updated: ComponentDefinition = { ...current, ...patch, id: current.id };
  if (
    patch.name !== undefined &&
    patch.appearance === undefined &&
    updated.appearance?.kind === "card" &&
    current.appearance?.kind === "card" &&
    (current.appearance.front.title === current.name || current.appearance.front.title === "")
  ) {
    // The name printed on the card follows, unless the designer gave it another one.
    updated.appearance = {
      ...updated.appearance,
      front: { ...updated.appearance.front, title: patch.name },
    };
  }
  validatePiece(updated);
  return {
    ...project,
    componentDefinitions: replaceById(project.componentDefinitions, pieceId, updated),
  };
}

export function renamePieceState(
  project: Project,
  pieceIds: readonly EntityId[],
  oldName: string,
  newName: string,
): Project {
  if (newName.trim() === "") throw new EditError("The state name cannot be empty.");
  return pieceIds.reduce(
    (next, id) =>
      updatePiece(next, id, {
        states: requireOne(next.componentDefinitions, id, "piece").states.map((state) =>
          state.name === oldName ? { ...state, name: newName } : state,
        ),
      }),
    project,
  );
}

export function setPieceStateSide(
  project: Project,
  pieceIds: readonly EntityId[],
  name: string,
  side: "front" | "back",
): Project {
  return pieceIds.reduce(
    (next, id) =>
      updatePiece(next, id, {
        states: requireOne(next.componentDefinitions, id, "piece").states.map((state) =>
          state.name === name ? { ...state, side } : state,
        ),
      }),
    project,
  );
}

export function setPieceStateLook(
  project: Project,
  pieceIds: readonly EntityId[],
  name: string,
  look: ComponentStateLook,
): Project {
  return pieceIds.reduce(
    (next, id) =>
      updatePiece(next, id, {
        states: requireOne(next.componentDefinitions, id, "piece").states.map((state) =>
          state.name === name ? { ...state, look } : state,
        ),
      }),
    project,
  );
}

export function removePieceState(
  project: Project,
  pieceIds: readonly EntityId[],
  name: string,
): Project {
  return pieceIds.reduce(
    (next, id) =>
      updatePiece(next, id, {
        states: requireOne(next.componentDefinitions, id, "piece").states.filter(
          (state) => state.name !== name,
        ),
      }),
    project,
  );
}

export function givePieceStateToAll(
  project: Project,
  pieceIds: readonly EntityId[],
  name: string,
  side: "front" | "back" = "front",
): Project {
  if (name.trim() === "") throw new EditError("The state name cannot be empty.");
  return pieceIds.reduce((next, id) => {
    const piece = requireOne(next.componentDefinitions, id, "piece");
    if (piece.states.some((state) => state.name === name)) return next;
    return updatePiece(next, id, {
      states: [...piece.states, { id: newId(next, name), name, side }],
    });
  }, project);
}

export function duplicatePiece(project: Project, pieceId: EntityId): Project {
  const current = pieceNamed(project, pieceId);
  const baseName = current.name ?? "Piece";
  const duplicate: ComponentDefinition = {
    ...structuredClone(current),
    id: newId(project, `${baseName} copy`),
    name: `${baseName} copy`,
  };
  return {
    ...project,
    componentDefinitions: [...project.componentDefinitions, duplicate],
  };
}

/** Delete a piece, its hosted zones, and all of its starting copies. */
export function deletePiece(project: Project, pieceId: EntityId): Project {
  pieceNamed(project, pieceId);
  const instanceIds = new Set(
    project.layouts.flatMap((layout) =>
      layout.components
        .filter((component) => component.definitionId === pieceId)
        .map((component) => component.id),
    ),
  );
  const hostedZoneIds = project.zoneDefinitions
    .filter(
      (zone) =>
        zone.host.kind !== "table" &&
        (zone.host.componentId === pieceId || instanceIds.has(zone.host.componentId)),
    )
    .map((zone) => zone.id);
  let next = project;
  for (const zoneId of hostedZoneIds) next = deleteZone(next, zoneId);
  return {
    ...next,
    componentDefinitions: next.componentDefinitions.filter((piece) => piece.id !== pieceId),
    layouts: next.layouts.map((layout) => {
      const removed = new Set(
        layout.components
          .filter((component) => component.definitionId === pieceId)
          .map((component) => component.id),
      );
      return {
        ...layout,
        components: layout.components.filter((component) => !removed.has(component.id)),
        zones: layout.zones.map((zone) => ({
          ...zone,
          componentIds: zone.componentIds.filter((id) => !removed.has(id)),
        })),
      };
    }),
  };
}

function columnPieces(
  project: Project,
  kind: ComponentType,
  attributeId: EntityId,
): ComponentDefinition[] {
  const pieces = project.componentDefinitions.filter(
    (piece) =>
      piece.type === kind && piece.attributes.some((attribute) => attribute.id === attributeId),
  );
  if (pieces.length === 0) throw new EditError("Choose an attribute column that exists.");
  return pieces;
}

function attributeNamed(piece: ComponentDefinition, attributeId: EntityId): AttributeDefinition {
  return requireOne(piece.attributes, attributeId, "attribute");
}

function updateColumnInstances(
  project: Project,
  pieceIds: ReadonlySet<string>,
  attributeId: string,
  update: (attribute: Attribute) => Attribute,
): Project["layouts"] {
  return project.layouts.map((layout) => ({
    ...layout,
    components: layout.components.map((component) => {
      if (!pieceIds.has(component.definitionId)) return component;
      return {
        ...component,
        attributes: component.attributes.map((attribute) =>
          attribute.definitionId === attributeId ? update(attribute) : attribute,
        ),
      };
    }),
  }));
}

/** Add the same attribute ID to every piece of one sheet kind. */
export function addAttribute(
  project: Project,
  kind: ComponentType,
  name: string,
  type: AttributeType,
): Project {
  if (name.trim().length === 0) throw new EditError("The attribute name cannot be empty.");
  const pieces = project.componentDefinitions.filter((piece) => piece.type === kind);
  if (pieces.length === 0) throw new EditError("There are no pieces of that kind.");
  const id = newId(project, name);
  const attribute: AttributeDefinition = {
    id,
    name,
    type,
    defaultValue: defaultAttributeValue(type),
  };
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) =>
      piece.type === kind ? { ...piece, attributes: [...piece.attributes, attribute] } : piece,
    ),
  };
}

export function renameAttribute(
  project: Project,
  kind: ComponentType,
  attributeId: EntityId,
  name: string,
): Project {
  if (name.trim().length === 0) throw new EditError("The attribute name cannot be empty.");
  const pieces = columnPieces(project, kind, attributeId);
  const ids = new Set(pieces.map((piece) => piece.id));
  const next = {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      if (!ids.has(piece.id)) return piece;
      return {
        ...piece,
        attributes: piece.attributes.map((attribute) =>
          attribute.id === attributeId ? { ...attribute, name } : attribute,
        ),
      };
    }),
  };
  return {
    ...next,
    layouts: updateColumnInstances(next, ids, attributeId, (attribute) => ({
      ...attribute,
      name,
    })),
  };
}

function styleKeyValue(key: string, type: AttributeType): { value: JsonValue } | null {
  if (type === "string") return { value: key };
  if (type === "number") {
    const value = parseNumberText(key);
    return value === null ? null : { value };
  }
  if (type === "boolean") {
    const value = parseBooleanText(key);
    return value === null ? null : { value };
  }
  try {
    return { value: JSON.parse(key) as JsonValue };
  } catch {
    return null;
  }
}

function styleKey(value: JsonValue): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value) ?? String(value);
}

export interface AttributeTypeChange {
  project: Project;
  skipped: number;
}

/** Change a whole column, retaining every value the new type can read. */
export function convertAttributeType(
  project: Project,
  kind: ComponentType,
  attributeId: EntityId,
  type: AttributeType,
): AttributeTypeChange {
  const pieces = columnPieces(project, kind, attributeId);
  const ids = new Set(pieces.map((piece) => piece.id));
  const unchanged =
    pieces.every((piece) => attributeNamed(piece, attributeId).type === type) &&
    project.layouts.every((layout) =>
      layout.components.every((component) =>
        component.attributes.every(
          (attribute) => attribute.definitionId !== attributeId || attribute.type === type,
        ),
      ),
    );
  if (unchanged) return { project, skipped: 0 };
  const oldType = attributeNamed(pieces[0]!, attributeId).type;
  let skipped = 0;
  const convert = (
    value: JsonValue,
    from: AttributeType,
    optional = false,
  ): JsonValue => {
    const result = convertValue(value, from, type, optional);
    if (!result.ok) skipped += 1;
    return result.value;
  };
  const next: Project = {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      if (!ids.has(piece.id)) return piece;
      const attribute = attributeNamed(piece, attributeId);
      let appearance = piece.appearance;
      if (appearance?.kind === "card") {
        const current = appearance;
        const convertFace = (face: typeof current.front) => {
          if (!Object.hasOwn(face.fields, attributeId)) return face;
          return {
            ...face,
            fields: {
              ...face.fields,
              [attributeId]: convert(
                face.fields[attributeId]!,
                attribute.type,
                attribute.optional === true,
              ),
            },
          };
        };
        appearance = {
          ...current,
          front: convertFace(current.front),
          back: convertFace(current.back),
        };
      }
      const updated: ComponentDefinition = {
        ...piece,
        attributes: piece.attributes.map((item) =>
          item.id === attributeId
            ? {
                ...item,
                type,
                defaultValue: convert(
                  item.defaultValue,
                  item.type,
                  item.optional === true,
                ),
              }
            : item,
        ),
      };
      if (appearance !== undefined) updated.appearance = appearance;
      return updated;
    }),
    layouts: project.layouts.map((layout) => ({
      ...layout,
      components: layout.components.map((component) => {
        if (!ids.has(component.definitionId)) return component;
        const piece = pieces.find((candidate) => candidate.id === component.definitionId);
        const optional =
          piece !== undefined && attributeNamed(piece, attributeId).optional === true;
        return {
          ...component,
          attributes: component.attributes.map((attribute) =>
            attribute.definitionId === attributeId
              ? {
                  ...attribute,
                  type,
                  value: convert(attribute.value, attribute.type, optional),
                }
              : attribute,
          ),
        };
      }),
    })),
  };
  if (project.cardLayouts !== undefined) {
    next.cardLayouts = project.cardLayouts.map((layout) => {
      const styles = layout.valueStyles?.[attributeId];
      if (styles === undefined) return layout;
      const converted: typeof styles = {};
      const mayBeEmpty = pieces.some((piece) => attributeNamed(piece, attributeId).optional === true);
      for (const [key, style] of Object.entries(styles)) {
        if (mayBeEmpty && key === styleKey(null)) {
          // The look of an empty value does not depend on the kind of the others.
          converted[key] = style;
          continue;
        }
        const parsed = styleKeyValue(key, oldType);
        if (parsed === null) {
          skipped += 1;
          continue;
        }
        const result = convertValue(parsed.value, oldType, type);
        if (!result.ok) {
          skipped += 1;
          continue;
        }
        converted[styleKey(result.value)] = style;
      }
      const valueStyles = { ...layout.valueStyles };
      if (Object.keys(converted).length === 0) delete valueStyles[attributeId];
      else valueStyles[attributeId] = converted;
      return { ...layout, valueStyles };
    });
  }
  return { project: next, skipped };
}

/** Backwards-compatible project-only form used by the existing inspectors. */
export function setAttributeType(
  project: Project,
  kind: ComponentType,
  attributeId: EntityId,
  type: AttributeType,
): Project {
  return convertAttributeType(project, kind, attributeId, type).project;
}

export function setAttributeOptional(
  project: Project,
  kind: ComponentType,
  attributeId: EntityId,
  optional: boolean,
): Project {
  const pieces = columnPieces(project, kind, attributeId);
  const ids = new Set(pieces.map((piece) => piece.id));
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      if (!ids.has(piece.id)) return piece;
      return {
        ...piece,
        attributes: piece.attributes.map((attribute) => {
          if (attribute.id !== attributeId) return attribute;
          const updated = { ...attribute };
          if (optional) updated.optional = true;
          else delete updated.optional;
          return updated;
        }),
      };
    }),
  };
}

export function setAttributeAudience(
  project: Project,
  kind: ComponentType,
  attributeId: EntityId,
  audience: Audience | null,
): Project {
  const pieces = columnPieces(project, kind, attributeId);
  const ids = new Set(pieces.map((piece) => piece.id));
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      if (!ids.has(piece.id)) return piece;
      return {
        ...piece,
        attributes: piece.attributes.map((attribute) => {
          if (attribute.id !== attributeId) return attribute;
          const updated = { ...attribute };
          if (audience === null) delete updated.audience;
          else updated.audience = audience;
          return updated;
        }),
      };
    }),
  };
}

/** Move a column one place left/right. */
export function moveAttribute(
  project: Project,
  kind: ComponentType,
  attributeId: EntityId,
  direction: -1 | 1 | "left" | "right",
): Project {
  const pieces = columnPieces(project, kind, attributeId);
  const ids = new Set(pieces.map((piece) => piece.id));
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      if (!ids.has(piece.id)) return piece;
      const index = piece.attributes.findIndex((attribute) => attribute.id === attributeId);
      const delta = direction === "left" ? -1 : direction === "right" ? 1 : direction;
      const target = index + delta;
      if (target < 0 || target >= piece.attributes.length) return piece;
      const attributes = [...piece.attributes];
      const [attribute] = attributes.splice(index, 1);
      attributes.splice(target, 0, attribute!);
      return { ...piece, attributes };
    }),
  };
}

function removeCardAttribute(project: Project, attributeId: string): Project {
  const cardLayouts = (project.cardLayouts ?? []).map((layout) => {
    const updated = {
      ...layout,
      regions: layout.regions
        .filter((region) => region.kind !== "field" || region.fieldAttributeId !== attributeId)
        .map((region) => {
          if (region.style?.colorBy !== attributeId) return region;
          const style = { ...region.style };
          delete style.colorBy;
          return { ...region, style };
        }),
    };
    if (layout.valueStyles === undefined) return updated;
    return {
      ...updated,
      valueStyles: Object.fromEntries(
        Object.entries(layout.valueStyles).filter(([id]) => id !== attributeId),
      ),
    };
  });
  return {
    ...project,
    cardLayouts,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      const appearance = piece.appearance;
      if (appearance?.kind !== "card") return piece;
      const removeField = (face: typeof appearance.front) => {
        const fields = { ...face.fields };
        delete fields[attributeId];
        return { ...face, fields };
      };
      return {
        ...piece,
        appearance: {
          ...appearance,
          front: removeField(appearance.front),
          back: removeField(appearance.back),
        },
      };
    }),
  };
}

export function deleteAttribute(
  project: Project,
  kind: ComponentType,
  attributeId: EntityId,
): Project {
  const pieces = columnPieces(project, kind, attributeId);
  const ids = new Set(pieces.map((piece) => piece.id));
  const withoutColumn: Project = {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) =>
      ids.has(piece.id)
        ? {
            ...piece,
            attributes: piece.attributes.filter((attribute) => attribute.id !== attributeId),
          }
        : piece,
    ),
    layouts: project.layouts.map((layout) => ({
      ...layout,
      components: layout.components.map((component) =>
        ids.has(component.definitionId)
          ? {
              ...component,
              attributes: component.attributes.filter(
                (attribute) => attribute.definitionId !== attributeId,
              ),
            }
          : component,
      ),
    })),
  };
  const cardsStillHaveColumn = withoutColumn.componentDefinitions.some(
    (piece) =>
      piece.type === "card" && piece.attributes.some((attribute) => attribute.id === attributeId),
  );
  return cardsStillHaveColumn ? withoutColumn : removeCardAttribute(withoutColumn, attributeId);
}

/** Set one piece definition's default value, leaving per-copy overrides intact. */
export function setAttributeValue(
  project: Project,
  pieceId: EntityId,
  attributeId: EntityId,
  value: JsonValue,
): Project {
  const piece = pieceNamed(project, pieceId);
  const attribute = attributeNamed(piece, attributeId);
  try {
    assertValidAttributeValue(
      value,
      attribute.type,
      "Attribute value",
      attribute.optional === true,
    );
  } catch {
    throw new EditError("That value is not valid for this attribute.");
  }
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((candidate) =>
      candidate.id === pieceId
        ? {
            ...candidate,
            attributes: candidate.attributes.map((item) =>
              item.id === attributeId ? { ...item, defaultValue: value } : item,
            ),
          }
        : candidate,
    ),
  };
}
