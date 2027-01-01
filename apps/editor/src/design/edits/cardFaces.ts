import type {
  CardFace,
  CardFaceLayoutDefinition,
  CardFaceStyle,
  CardRegionDefinition,
  CardSide,
  ComponentAppearance,
  ComponentDefinition,
  EntityId,
  IconDefinition,
  Project,
  ValueStyle,
} from "@web-bg/engine";

import { cardDrawing } from "../../table/draw/defaults.js";
import type { AutomaticCardLayout } from "../../table/draw/defaults.js";
import { exampleCardDefinition, faceCardSize, faceUsers } from "../cardFace/data.js";
import { majorityPaper, paperStyle, storedPaperKey } from "../cardFace/paper.js";
import type { Scheme } from "../../theme/tokens.js";
import { fitRegion } from "../cardFace/geometry.js";
import { EditError } from "../edit.js";
import { newId, positiveNumber, replaceById, requireOne } from "./common.js";

function faceNamed(project: Project, faceId: EntityId): CardFaceLayoutDefinition {
  return requireOne(project.cardLayouts ?? [], faceId, "card face");
}

type CardAppearance = Extract<ComponentAppearance, { kind: "card" }>;
type AutomaticLayout = CardFaceLayoutDefinition & { automatic?: true };

function ensureAutomaticLayout(
  project: Project,
  back: boolean,
): { project: Project; id: EntityId } {
  const name = back ? "Automatic back" : "Automatic card face";
  const existing = (project.cardLayouts ?? []).find(
    (layout) => (layout as AutomaticLayout).automatic === true && layout.name === name,
  );
  if (existing !== undefined) return { project, id: existing.id };
  const id = newId(project, name);
  const layout: AutomaticLayout = { id, name, automatic: true, regions: [] };
  return {
    project: { ...project, cardLayouts: [...(project.cardLayouts ?? []), layout] },
    id,
  };
}

function emptyFace(layoutId: EntityId, title: string) {
  return { layoutId, title, text: "", image: null, icons: [], fields: {} };
}

function fieldsForLayout(project: Project, face: CardFace): CardFace["fields"] {
  const layout = faceNamed(project, face.layoutId);
  const declared = new Set(
    layout.regions
      .filter((region) => region.kind === "field")
      .map((region) => region.fieldAttributeId)
      .filter((id): id is EntityId => id !== null),
  );
  return Object.fromEntries(Object.entries(face.fields).filter(([id]) => declared.has(id)));
}

/** Create the automatic front and back once, without changing an authored appearance. */
export function ensureCardAppearance(project: Project, pieceId: EntityId): Project {
  const piece = requireOne(project.componentDefinitions, pieceId, "piece");
  if (piece.appearance?.kind === "card") return project;
  if (piece.appearance !== undefined) {
    throw new EditError("A card must have a card appearance.");
  }
  const front = ensureAutomaticLayout(project, false);
  const back = ensureAutomaticLayout(front.project, true);
  const appearance: CardAppearance = {
    kind: "card",
    front: emptyFace(front.id, piece.name ?? "Card"),
    back: emptyFace(back.id, ""),
  };
  return {
    ...back.project,
    componentDefinitions: replaceById(back.project.componentDefinitions, pieceId, {
      ...piece,
      appearance,
    }),
  };
}

/** Update a card appearance, creating the automatic appearance on the first edit. */
export function updateCardAppearance(
  project: Project,
  pieceId: EntityId,
  update: (appearance: CardAppearance) => CardAppearance,
): Project {
  const next = ensureCardAppearance(project, pieceId);
  const piece = requireOne(next.componentDefinitions, pieceId, "piece");
  if (piece.appearance?.kind !== "card") {
    throw new EditError("A card must have a card appearance.");
  }
  return {
    ...next,
    componentDefinitions: replaceById(next.componentDefinitions, pieceId, {
      ...piece,
      appearance: update(piece.appearance),
    }),
  };
}

export function cardSymbolReference(
  icon: Pick<IconDefinition, "name" | "picture">,
): string {
  return icon.picture ?? icon.name;
}

export function cardSymbolParts(
  project: Project,
  reference: string,
): { name: string; picture?: IconDefinition["picture"] } {
  if (!reference.startsWith("asset:")) return { name: reference };
  const asset = project.assets?.find((candidate) => `asset:${candidate.id}` === reference);
  return {
    name: asset?.name ?? "Picture",
    picture: reference as IconDefinition["picture"],
  };
}

/** Add a symbol to every selected card, creating missing appearances and icons. */
export function addCardSymbol(
  project: Project,
  pieceIds: readonly EntityId[],
  name: string,
  side: CardSide = "front",
  picture?: IconDefinition["picture"],
): Project {
  return pieceIds.reduce((next, id) => {
    const piece = requireOne(next.componentDefinitions, id, "piece");
    const reference = picture ?? name;
    const existing = piece.icons.find((icon) => cardSymbolReference(icon) === reference);
    const icon = existing ?? {
      id: newId(next, "symbol"),
      name,
      ...(picture === undefined ? {} : { picture }),
      effectTemplateId: null,
      actionId: null,
      parameters: {},
    };
    const withAppearance = updateCardAppearance(next, id, (appearance) => ({
      ...appearance,
      [side]: {
        ...appearance[side],
        icons: [...new Set([...appearance[side].icons, icon.id])],
      },
    }));
    const updatedPiece = withAppearance.componentDefinitions.find(
      (candidate) => candidate.id === id,
    )!;
    return {
      ...withAppearance,
      componentDefinitions: replaceById(withAppearance.componentDefinitions, id, {
        ...updatedPiece,
        icons:
          existing === undefined
            ? [...piece.icons, icon]
            : piece.icons.map((candidate) =>
                candidate.id === existing.id ? { ...candidate, name } : candidate,
              ),
      }),
    };
  }, project);
}

/** Remove a symbol name and all of its face references from every selected card. */
export function removeCardSymbol(
  project: Project,
  pieceIds: readonly EntityId[],
  name: string,
  picture?: IconDefinition["picture"],
): Project {
  return pieceIds.reduce((next, id) => {
    const piece = requireOne(next.componentDefinitions, id, "piece");
    const reference = picture ?? name;
    const matches = (icon: IconDefinition): boolean =>
      cardSymbolReference(icon) === reference;
    const removed = new Set(piece.icons.filter(matches).map((icon) => icon.id));
    const withAppearance = updateCardAppearance(next, id, (appearance) => ({
      ...appearance,
      front: {
        ...appearance.front,
        icons: appearance.front.icons.filter((iconId) => !removed.has(iconId)),
      },
      back: {
        ...appearance.back,
        icons: appearance.back.icons.filter((iconId) => !removed.has(iconId)),
      },
    }));
    const updatedPiece = withAppearance.componentDefinitions.find(
      (candidate) => candidate.id === id,
    )!;
    return {
      ...withAppearance,
      componentDefinitions: replaceById(withAppearance.componentDefinitions, id, {
        ...updatedPiece,
        icons: piece.icons.filter((icon) => !matches(icon)),
      }),
    };
  }, project);
}

/** Change the picture or built-in symbol while retaining icon IDs and effect links. */
export function changeCardSymbol(
  project: Project,
  pieceIds: readonly EntityId[],
  oldReference: string,
  newReference: string,
): Project {
  const parts = cardSymbolParts(project, newReference);
  return pieceIds.reduce((next, id) => {
    const piece = requireOne(next.componentDefinitions, id, "piece");
    let changed = false;
    const icons = piece.icons.map((icon): IconDefinition => {
      if (cardSymbolReference(icon) !== oldReference) return icon;
      changed = true;
      const updated = { ...icon, name: parts.name };
      if (parts.picture === undefined) delete updated.picture;
      else updated.picture = parts.picture;
      return updated;
    });
    return changed
      ? {
          ...next,
          componentDefinitions: replaceById(next.componentDefinitions, id, { ...piece, icons }),
        }
      : next;
  }, project);
}

/** Choose Automatic or an authored card face for one side of a card. */
export function setCardFace(
  project: Project,
  pieceId: EntityId,
  side: CardSide,
  layoutId: EntityId,
): Project {
  let next = ensureCardAppearance(project, pieceId);
  let actualId = layoutId;
  if (layoutId === "automatic") {
    const automatic = ensureAutomaticLayout(next, side === "back");
    next = automatic.project;
    actualId = automatic.id;
  } else {
    faceNamed(next, layoutId);
  }
  const piece = requireOne(next.componentDefinitions, pieceId, "piece");
  if (piece.appearance?.kind !== "card") {
    throw new EditError("A card must have a card appearance.");
  }
  const face = { ...piece.appearance[side], layoutId: actualId };
  return {
    ...next,
    componentDefinitions: replaceById(next.componentDefinitions, pieceId, {
      ...piece,
      appearance: {
        ...piece.appearance,
        [side]: { ...face, fields: fieldsForLayout(next, face) },
      },
    }),
  };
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
  return project.componentDefinitions.some((piece) => {
    if (piece.attributes.some((attribute) => attribute.id === attributeId)) return true;
    if (piece.appearance?.kind !== "card") return false;
    return [piece.appearance.front, piece.appearance.back].some((face) =>
      Object.hasOwn(face.fields, attributeId),
    );
  });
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
    const faceAttribute = [piece.appearance.front, piece.appearance.back].flatMap((face) =>
      Object.keys(face.fields),
    )[0];
    if (faceAttribute !== undefined) return faceAttribute;
  }
  for (const piece of project.componentDefinitions) {
    if (piece.type !== "card") continue;
    const attribute = piece.attributes[0];
    if (attribute !== undefined) return attribute.id;
    if (piece.appearance?.kind === "card") {
      const faceAttribute = [piece.appearance.front, piece.appearance.back].flatMap((face) =>
        Object.keys(face.fields),
      )[0];
      if (faceAttribute !== undefined) return faceAttribute;
    }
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
  const users = faceUsers(project, faceId);
  const definition = users[0] ?? exampleCardDefinition(project, face, "front");
  const fitted = fitRegion(region, faceCardSize(project, faceId, definition));
  return updateFace(project, faceId, (current) => ({
    id: current.id,
    name: current.name,
    regions: [...current.regions, fitted],
    ...(current.valueStyles === undefined ? {} : { valueStyles: current.valueStyles }),
  }));
}

/** Turn the drawing-only automatic regions into a real, editable face in one edit. */
export function startAutomaticRegions(project: Project, faceId: EntityId, side: CardSide): Project {
  const face = faceNamed(project, faceId);
  if (face.regions.length !== 0) {
    throw new EditError("This card face already has regions.");
  }
  const users = faceUsers(project, faceId, side);
  const definition =
    users[0] ?? faceUsers(project, faceId)[0] ?? exampleCardDefinition(project, face, side);
  const cardFace = definition.appearance?.kind === "card" ? definition.appearance[side] : undefined;
  if (cardFace === undefined) throw new EditError("Choose a card face to start from.");
  const drawing = cardDrawing(definition, project, cardFace.fields, side);
  const automatic = drawing?.layout as AutomaticCardLayout | undefined;
  if (automatic?.automatic !== true) {
    throw new EditError("This card face is not automatic.");
  }
  if (automatic.regions.length === 0) {
    throw new EditError("The automatic face has no regions to keep.");
  }
  const regions: CardRegionDefinition[] = automatic.regions.map((region) =>
    fitRegion(
      {
        id: region.id,
        kind: region.kind,
        x: region.x,
        y: region.y,
        width: region.width,
        height: region.height,
        fieldAttributeId: region.fieldAttributeId,
        ...(region.style === undefined ? {} : { style: region.style }),
      },
      faceCardSize(project, faceId, definition),
    ),
  );
  const realFace: CardFaceLayoutDefinition = {
    id: face.id,
    name: face.name,
    regions,
    ...(face.valueStyles === undefined ? {} : { valueStyles: face.valueStyles }),
  };
  let next: Project = {
    ...project,
    cardLayouts: (project.cardLayouts ?? []).map((candidate) =>
      candidate.id === faceId ? realFace : candidate,
    ),
  };
  for (const user of users) next = setCardFace(next, user.id, side, faceId);
  return next;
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
    const definition =
      faceUsers(project, faceId)[0] ?? exampleCardDefinition(project, face, "front");
    const cardSize = faceCardSize(project, faceId, definition);
    if (
      updated.x < 0 ||
      updated.y < 0 ||
      updated.x + updated.width > cardSize.width ||
      updated.y + updated.height > cardSize.height
    ) {
      throw new EditError("The region must stay inside the card.");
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

function patchPaper(
  project: Project,
  piece: ComponentDefinition,
  side: CardSide,
  patch: Partial<CardFaceStyle>,
  scheme: Scheme,
): ComponentDefinition {
  if (piece.appearance?.kind !== "card") return piece;
  const face = piece.appearance[side];
  return withPaper(piece, side, {
    ...paperStyle(face, project, side, scheme),
    ...face.style,
    ...patch,
  });
}

/** Patch only cards that have the face's common paper on this side. */
export function setPaper(
  project: Project,
  faceId: EntityId,
  side: CardSide,
  patch: Partial<CardFaceStyle>,
  scheme: Scheme = "light",
): Project {
  faceNamed(project, faceId);
  const common = majorityPaper(project, faceId, side);
  if (common === null) return project;
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      if (piece.appearance?.kind !== "card" || piece.appearance[side].layoutId !== faceId) {
        return piece;
      }
      if (storedPaperKey(piece.appearance[side]) !== common.key) return piece;
      return patchPaper(project, piece, side, patch, scheme);
    }),
  };
}

/** Copy the common paper to every card, including cards with their own paper. */
export function setPaperForAll(project: Project, faceId: EntityId, side: CardSide): Project {
  faceNamed(project, faceId);
  const common = majorityPaper(project, faceId, side);
  if (common === null) return project;
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      if (piece.appearance?.kind !== "card" || piece.appearance[side].layoutId !== faceId) {
        return piece;
      }
      return withPaper(piece, side, common.style);
    }),
  };
}

export function patchCardPaper(
  project: Project,
  pieceId: EntityId,
  side: CardSide,
  patch: Partial<CardFaceStyle>,
  scheme: Scheme = "light",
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
      patchPaper(project, piece, side, patch, scheme),
    ),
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
