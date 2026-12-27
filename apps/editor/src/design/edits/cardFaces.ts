import type {
  CardFaceLayoutDefinition,
  CardFaceStyle,
  CardRegionDefinition,
  CardSide,
  ComponentDefinition,
  EntityId,
  Project,
  ValueStyle,
} from "@web-bg/engine";

import { EditError } from "../edit.js";
import { newId, positiveNumber, replaceById, requireOne } from "./common.js";

function faceNamed(project: Project, faceId: EntityId): CardFaceLayoutDefinition {
  return requireOne(project.cardLayouts ?? [], faceId, "card face");
}

function updateFace(
  project: Project,
  faceId: EntityId,
  update: (face: CardFaceLayoutDefinition) => CardFaceLayoutDefinition,
): Project {
  faceNamed(project, faceId);
  return {
    ...project,
    cardLayouts: (project.cardLayouts ?? []).map((face) =>
      face.id === faceId ? update(face) : face,
    ),
  };
}

export function addCardFace(project: Project, name: string): Project {
  if (name.trim().length === 0) throw new EditError("The card face name cannot be empty.");
  const face: CardFaceLayoutDefinition = {
    id: newId(project, name),
    name,
    regions: [],
  };
  return { ...project, cardLayouts: [...(project.cardLayouts ?? []), face] };
}

export function renameCardFace(project: Project, faceId: EntityId, name: string): Project {
  if (name.trim().length === 0) throw new EditError("The card face name cannot be empty.");
  return updateFace(project, faceId, (face) => ({ ...face, name }));
}

export function deleteCardFace(project: Project, faceId: EntityId): Project {
  faceNamed(project, faceId);
  const users = project.componentDefinitions.filter(
    (piece) =>
      piece.appearance?.kind === "card" &&
      (piece.appearance.front.layoutId === faceId || piece.appearance.back.layoutId === faceId),
  );
  if (users.length > 0) {
    const names = users.map((piece) => piece.name ?? "Unnamed piece").join(", ");
    throw new EditError(`That card face is used by ${names}. Choose another face first.`);
  }
  return {
    ...project,
    cardLayouts: (project.cardLayouts ?? []).filter((face) => face.id !== faceId),
  };
}

function cardHasAttribute(project: Project, attributeId: EntityId): boolean {
  return project.componentDefinitions.some(
    (piece) =>
      piece.type === "card" && piece.attributes.some((attribute) => attribute.id === attributeId),
  );
}

function requireCardAttribute(project: Project, attributeId: EntityId): void {
  if (!cardHasAttribute(project, attributeId)) {
    throw new EditError("No card has that attribute.");
  }
}

function defaultAttributeForFace(project: Project, faceId: string): string | null {
  for (const piece of project.componentDefinitions) {
    if (piece.appearance?.kind !== "card") continue;
    if (piece.appearance.front.layoutId !== faceId && piece.appearance.back.layoutId !== faceId)
      continue;
    const attribute = piece.attributes[0];
    if (attribute !== undefined) return attribute.id;
  }
  for (const piece of project.componentDefinitions) {
    if (piece.type !== "card") continue;
    const attribute = piece.attributes[0];
    if (attribute !== undefined) return attribute.id;
  }
  return null;
}

/** Add a region with a readable ID and a small default footprint. */
export function addRegion(
  project: Project,
  faceId: EntityId,
  kind: CardRegionDefinition["kind"],
): Project {
  const face = faceNamed(project, faceId);
  const attributeId = kind === "field" ? defaultAttributeForFace(project, faceId) : null;
  if (kind === "field" && attributeId === null) {
    throw new EditError("No card has that attribute.");
  }
  if (kind === "field" && attributeId !== null) requireCardAttribute(project, attributeId);
  const offset = (face.regions.length % 6) * 3;
  const region: CardRegionDefinition = {
    id: newId(project, `${face.name} ${kind}`),
    kind,
    x: 2 + offset,
    y: 2 + offset,
    width: 20,
    height: 8,
    fieldAttributeId: attributeId,
  };
  return updateFace(project, faceId, (current) => ({
    ...current,
    regions: [...current.regions, region],
  }));
}

export function updateRegion(
  project: Project,
  faceId: EntityId,
  regionId: EntityId,
  patch: Partial<CardRegionDefinition>,
): Project {
  return updateFace(project, faceId, (face) => {
    const current = requireOne(face.regions, regionId, "card region");
    if (patch.id !== undefined && patch.id !== regionId) {
      throw new EditError("A card region cannot change its internal identity.");
    }
    const updated: CardRegionDefinition = { ...current, ...patch, id: current.id };
    positiveNumber(updated.width, "The region width must be greater than zero.");
    positiveNumber(updated.height, "The region height must be greater than zero.");
    if (!Number.isFinite(updated.x) || !Number.isFinite(updated.y)) {
      throw new EditError("That number is outside the allowed range.");
    }
    if (
      updated.kind === "field" &&
      (updated.fieldAttributeId === null || updated.fieldAttributeId === "")
    ) {
      throw new EditError("Choose an attribute for this value region.");
    }
    if (updated.kind !== "field" && updated.fieldAttributeId !== null) {
      throw new EditError("Only a value region can show an attribute.");
    }
    if (updated.kind === "field" && updated.fieldAttributeId !== null) {
      requireCardAttribute(project, updated.fieldAttributeId);
    }
    return { ...face, regions: replaceById(face.regions, regionId, updated) };
  });
}

export function deleteRegion(project: Project, faceId: EntityId, regionId: EntityId): Project {
  return updateFace(project, faceId, (face) => {
    requireOne(face.regions, regionId, "card region");
    return {
      ...face,
      regions: face.regions.filter((region) => region.id !== regionId),
    };
  });
}

/** Reorder a region to an index, or one place left/right. */
export function moveRegion(
  project: Project,
  faceId: EntityId,
  regionId: EntityId,
  destination: number | "left" | "right",
): Project {
  return updateFace(project, faceId, (face) => {
    const index = face.regions.findIndex((region) => region.id === regionId);
    if (index < 0) throw new EditError("Choose a card region to move.");
    const target =
      destination === "left" ? index - 1 : destination === "right" ? index + 1 : destination;
    if (target < 0 || target >= face.regions.length) {
      throw new EditError("Choose a position inside this card face.");
    }
    const regions = [...face.regions];
    const [region] = regions.splice(index, 1);
    regions.splice(target, 0, region!);
    return { ...face, regions };
  });
}

export function setValueStyle(
  project: Project,
  faceId: EntityId,
  attribute: EntityId,
  value: string,
  style: ValueStyle | null,
): Project {
  requireCardAttribute(project, attribute);
  return updateFace(project, faceId, (face) => {
    const valueStyles = { ...(face.valueStyles ?? {}) };
    const byValue = { ...(valueStyles[attribute] ?? {}) };
    if (style === null) delete byValue[value];
    else byValue[value] = structuredClone(style);
    if (Object.keys(byValue).length === 0) delete valueStyles[attribute];
    else valueStyles[attribute] = byValue;
    const updated = { ...face };
    if (Object.keys(valueStyles).length === 0) delete updated.valueStyles;
    else updated.valueStyles = valueStyles;
    return updated;
  });
}

function withPaper(
  piece: ComponentDefinition,
  side: CardSide,
  style: CardFaceStyle | null,
): ComponentDefinition {
  if (piece.appearance?.kind !== "card") return piece;
  const face = piece.appearance[side];
  const updatedFace = { ...face };
  if (style === null) delete updatedFace.style;
  else updatedFace.style = structuredClone(style);
  return {
    ...piece,
    appearance: {
      ...piece.appearance,
      [side]: updatedFace,
    },
  };
}

/** Set paper on every card using this layout on the requested side. */
export function setPaper(
  project: Project,
  faceId: EntityId,
  side: CardSide,
  style: CardFaceStyle | null,
): Project {
  faceNamed(project, faceId);
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      if (piece.appearance?.kind !== "card" || piece.appearance[side].layoutId !== faceId) {
        return piece;
      }
      return withPaper(piece, side, style);
    }),
  };
}

export function setCardPaper(
  project: Project,
  pieceId: EntityId,
  side: CardSide,
  style: CardFaceStyle | null,
): Project {
  const piece = requireOne(project.componentDefinitions, pieceId, "piece");
  if (piece.appearance?.kind !== "card") {
    throw new EditError("Choose a card to edit its paper.");
  }
  return {
    ...project,
    componentDefinitions: replaceById(
      project.componentDefinitions,
      pieceId,
      withPaper(piece, side, style),
    ),
  };
}
