import type { CardSide, EntityId, Project } from "@web-bg/engine";

import { addAsset } from "../../assets.js";
import type { PictureInput } from "../../assets.js";
import { addCardSymbol, changeCardSymbol, updateCardAppearance } from "./cardFaces.js";
import { EditError } from "../edit.js";
import { newId, requireOne } from "./common.js";

export function piecePicture(project: Project, pieceId: EntityId): string {
  const piece = requireOne(project.componentDefinitions, pieceId, "piece");
  if (piece.type === "board") {
    return piece.appearance?.kind === "board" ? piece.appearance.image : "";
  }
  if (piece.type === "card") {
    return piece.appearance?.kind === "card" ? (piece.appearance.front.image ?? "") : "";
  }
  throw new EditError("This piece does not have a picture.");
}

export function setPiecePicture(project: Project, pieceId: EntityId, image: string): Project {
  const piece = requireOne(project.componentDefinitions, pieceId, "piece");
  if (piece.type === "card") {
    return updateCardAppearance(project, pieceId, (appearance) => ({
      ...appearance,
      front: { ...appearance.front, image: image === "" ? null : image },
    }));
  }
  if (piece.type !== "board") throw new EditError("This piece does not have a picture.");
  if (piece.appearance !== undefined && piece.appearance.kind !== "board") {
    throw new EditError("A board must have a board appearance.");
  }
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((candidate) =>
      candidate.id === pieceId
        ? { ...candidate, appearance: { kind: "board" as const, image } }
        : candidate,
    ),
  };
}

export function addPiecePicture(
  project: Project,
  pieceId: EntityId,
  picture: PictureInput,
): Project {
  const id = newId(project, "picture");
  const withAsset = addAsset(project, { id, ...picture });
  return setPiecePicture(withAsset, pieceId, `asset:${id}`);
}

export function addCardPicture(
  project: Project,
  pieceId: EntityId,
  side: CardSide,
  picture: PictureInput,
): Project {
  const id = newId(project, "picture");
  const withAsset = addAsset(project, { id, ...picture });
  return updateCardAppearance(withAsset, pieceId, (appearance) => ({
    ...appearance,
    [side]: { ...appearance[side], image: `asset:${id}` },
  }));
}

export function setCardFacePicture(
  project: Project,
  faceId: EntityId,
  side: CardSide,
  image: string,
): Project {
  requireOne(project.cardLayouts ?? [], faceId, "card face");
  const users = project.componentDefinitions.filter(
    (piece) => piece.appearance?.kind === "card" && piece.appearance[side].layoutId === faceId,
  );
  if (users.length === 0) throw new EditError("No cards use this face on this side.");
  return {
    ...project,
    componentDefinitions: project.componentDefinitions.map((piece) => {
      if (piece.appearance?.kind !== "card" || piece.appearance[side].layoutId !== faceId) {
        return piece;
      }
      return {
        ...piece,
        appearance: {
          ...piece.appearance,
          [side]: { ...piece.appearance[side], image: image === "" ? null : image },
        },
      };
    }),
  };
}

export function addCardFacePicture(
  project: Project,
  faceId: EntityId,
  side: CardSide,
  picture: PictureInput,
): Project {
  const id = newId(project, "picture");
  const withAsset = addAsset(project, { id, ...picture });
  return setCardFacePicture(withAsset, faceId, side, `asset:${id}`);
}

/** Import a picture and use it as a symbol on every selected card. */
export function addCardSymbolPicture(
  project: Project,
  pieceIds: readonly EntityId[],
  picture: PictureInput,
  side: CardSide = "front",
): Project {
  const id = newId(project, "picture");
  const withAsset = addAsset(project, { id, ...picture });
  const name = withAsset.assets?.find((asset) => asset.id === id)?.name ?? picture.name;
  return addCardSymbol(withAsset, pieceIds, name, side, `asset:${id}`);
}

/** Import a picture and use it for an existing symbol without changing its icon ID. */
export function changeCardSymbolPicture(
  project: Project,
  pieceIds: readonly EntityId[],
  oldReference: string,
  picture: PictureInput,
): Project {
  const id = newId(project, "picture");
  const withAsset = addAsset(project, { id, ...picture });
  return changeCardSymbol(withAsset, pieceIds, oldReference, `asset:${id}`);
}

/** Duplicate a project picture without changing any existing references. */
export function duplicatePicture(project: Project, id: EntityId): Project {
  const asset = project.assets?.find((candidate) => candidate.id === id);
  if (asset === undefined) throw new EditError("Choose a picture to duplicate.");
  const duplicateId = newId(project, "picture");
  return addAsset(project, {
    ...asset,
    id: duplicateId,
    name: `${asset.name} copy`,
  });
}
