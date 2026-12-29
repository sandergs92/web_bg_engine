import { describe, expect, it } from "vitest";

import {
  ensureCardAppearance,
  setCardFace,
  updateCardAppearance,
} from "../src/design/edits/cardFaces.js";
import { addPiece } from "../src/design/edits/pieces.js";
import { cardColors } from "../src/theme/palette.js";
import { tokens } from "../src/theme/tokens.js";
import {
  cardDrawing,
  defaultBackFace,
  defaultTokenAppearance,
} from "../src/table/draw/defaults.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

describe("inspector drawing defaults", () => {
  it("creates an automatic card appearance on the first edit", () => {
    const project = addPiece(createDefaultProject(), "card", "Blank card");
    const id = project.componentDefinitions.at(-1)!.id;
    const ensured = ensureCardAppearance(project, id);
    const card = ensured.componentDefinitions.find((piece) => piece.id === id)!;
    expect(card.appearance?.kind).toBe("card");
    if (card.appearance?.kind !== "card") throw new Error("Missing card appearance");
    expect(card.appearance.front.title).toBe("Blank card");
    expect(card.appearance.front.text).toBe("");
    expect(card.appearance.back.text).toBe("");
    expect(
      ensured.cardLayouts?.filter((layout) => (layout as { automatic?: boolean }).automatic).length,
    ).toBe(2);
    const titled = updateCardAppearance(ensured, id, (appearance) => ({
      ...appearance,
      front: { ...appearance.front, title: "Typed title" },
    }));
    const titledCard = titled.componentDefinitions.find((piece) => piece.id === id)!;
    expect(titledCard.appearance?.kind).toBe("card");
    if (titledCard.appearance?.kind !== "card") throw new Error("Missing card appearance");
    expect(titledCard.appearance.front.title).toBe("Typed title");
    const automaticBack = setCardFace(titled, id, "back", "automatic");
    const back = automaticBack.componentDefinitions.find((piece) => piece.id === id)!.appearance;
    if (back?.kind !== "card") throw new Error("Missing back appearance");
    const backLayout = automaticBack.cardLayouts?.find(
      (layout) => layout.id === back.back.layoutId,
    );
    expect((backLayout as { automatic?: boolean } | undefined)?.automatic).toBe(true);
  });

  it("uses project position for a missing token appearance", () => {
    const project = createDefaultProject();
    const token = project.componentDefinitions.find((piece) => piece.type === "token")!;
    const missing = structuredClone(token);
    delete missing.appearance;
    const appearance = defaultTokenAppearance(missing, project);
    expect(appearance?.color).toBe(tokens.seats.light[2]!.fill);
  });

  it("uses the drawn front and back paper defaults", () => {
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((piece) => piece.type === "card")!;
    if (card.appearance?.kind !== "card") throw new Error("Missing card appearance");
    const front = cardDrawing(card, project, {}, "front")!.face;
    expect(front.style?.background ?? cardColors.background).toBe(cardColors.background);
    const back = cardDrawing(card, project, {}, "back")!.face;
    expect(back.style).toEqual(defaultBackFace(card.appearance.back, project).style);
  });
});
