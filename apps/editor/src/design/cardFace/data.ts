import type {
  CardFace,
  CardFaceLayoutDefinition,
  CardSide,
  ComponentDefinition,
  Project,
  Size,
} from "@web-bg/engine";

function emptyFace(layoutId: string, title: string): CardFace {
  return { layoutId, title, text: "", image: null, icons: [], fields: {} };
}

function selectedFace(face: CardFaceLayoutDefinition, side: CardSide): CardFace {
  return emptyFace(face.id, side === "front" ? "Example card" : "");
}

function exampleDefinition(face: CardFaceLayoutDefinition, side: CardSide): ComponentDefinition {
  const front =
    side === "front" ? selectedFace(face, side) : emptyFace("automatic-front", "Example card");
  const back = side === "back" ? selectedFace(face, side) : emptyFace("automatic-back", "");
  return {
    id: "example-card",
    name: "Example card",
    type: "card",
    size: { width: 63.5, height: 88 },
    appearance: { kind: "card", front, back },
    quantity: null,
    states: [],
    attributes: [{ id: "value", name: "Value", type: "number", defaultValue: 7 }],
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

/** Cards which use the face, optionally only on one side. */
export function faceUsers(
  project: Project,
  faceId: string,
  side?: CardSide,
): ComponentDefinition[] {
  return project.componentDefinitions.filter((piece) => {
    if (piece.appearance?.kind !== "card") return false;
    if (side !== undefined) return piece.appearance[side].layoutId === faceId;
    return piece.appearance.front.layoutId === faceId || piece.appearance.back.layoutId === faceId;
  });
}

/** The smallest card footprint among every user of a face. */
export function faceCardSize(
  project: Project,
  faceId: string,
  fallback: ComponentDefinition,
): Size {
  const users = faceUsers(project, faceId);
  if (users.length === 0) return fallback.size;
  return {
    width: Math.min(...users.map((piece) => piece.size.width)),
    height: Math.min(...users.map((piece) => piece.size.height)),
  };
}

/** Use a real card when possible, otherwise a detached example with the chosen face. */
export function exampleCardDefinition(
  project: Project,
  face: CardFaceLayoutDefinition,
  side: CardSide,
): ComponentDefinition {
  const current = project.componentDefinitions.find((piece) => piece.type === "card");
  if (current === undefined) return exampleDefinition(face, side);
  if (current.appearance?.kind !== "card") {
    const example = exampleDefinition(face, side);
    return { ...current, appearance: example.appearance! };
  }
  const appearance = current.appearance;
  return {
    ...current,
    appearance: {
      ...appearance,
      [side]: { ...appearance[side], layoutId: face.id },
    },
  };
}
