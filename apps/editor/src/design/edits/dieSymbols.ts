import type { ComponentDefinition, EntityId, Project } from "@web-bg/engine";

import { addAsset } from "../../assets.js";
import type { PictureInput } from "../../assets.js";
import { EditError } from "../edit.js";
import { cardSymbolParts, cardSymbolReference } from "./cardFaces.js";
import { newId } from "./common.js";
import { updatePiece } from "./pieces.js";

type DieAppearance = Extract<ComponentDefinition["appearance"], { kind: "die" }>;

function dieAppearance(piece: ComponentDefinition): DieAppearance {
  if (piece.appearance?.kind === "die") return piece.appearance;
  return {
    kind: "die",
    sideCount: 6,
    faces: Array.from({ length: 6 }, (_, index) => ({
      id: `face-${index + 1}`,
      text: String(index + 1),
      icon: null,
      value: index + 1,
    })),
  };
}

/** Set a face symbol on one die, or leave a die without that face unchanged. */
export function setDieFaceSymbol(
  project: Project,
  pieceId: EntityId,
  index: number,
  reference: string,
  picture?: PictureInput,
): Project {
  const piece = project.componentDefinitions.find((candidate) => candidate.id === pieceId);
  if (piece === undefined) throw new EditError("Choose a piece to edit.");
  const appearance = dieAppearance(piece);
  if (appearance.faces[index] === undefined) return project;
  let next = project;
  let actualReference = reference;
  if (picture !== undefined) {
    const id = newId(next, "picture");
    next = addAsset(next, { id, ...picture });
    actualReference = `asset:${id}`;
  }
  const currentPiece = next.componentDefinitions.find((candidate) => candidate.id === pieceId)!;
  const currentAppearance = dieAppearance(currentPiece);
  let icon =
    actualReference === ""
      ? undefined
      : currentPiece.icons.find((candidate) => cardSymbolReference(candidate) === actualReference);
  if (icon === undefined && actualReference !== "") {
    const parts = cardSymbolParts(next, actualReference);
    icon = {
      id: newId(next, "symbol"),
      name: parts.name,
      ...(parts.picture === undefined ? {} : { picture: parts.picture }),
      effectTemplateId: null,
      actionId: null,
      parameters: {},
    };
  }
  const icons =
    icon === undefined
      ? currentPiece.icons
      : currentPiece.icons.some((candidate) => candidate.id === icon?.id)
        ? currentPiece.icons
        : [...currentPiece.icons, icon];
  return updatePiece(next, pieceId, {
    icons,
    appearance: {
      ...currentAppearance,
      faces: currentAppearance.faces.map((candidate, itemIndex) =>
        itemIndex === index ? { ...candidate, icon: icon?.id ?? null } : candidate,
      ),
    },
  });
}
