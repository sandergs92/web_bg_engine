import { describe, expect, it } from "vitest";

import { EditError } from "../src/design/edit.js";
import { setStartZone } from "../src/design/edits/table.js";
import { setPiecePicture } from "../src/design/edits/pictures.js";
import { updateZone } from "../src/design/edits/zones.js";
import { sheetColumns } from "../src/design/sheet/columns.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

const layoutId = "layout-default";
const seats = createDefaultSeats(2);

function cardProject() {
  let project = updateZone(createDefaultProject(), "hand", { name: "Hand" });
  project = setStartZone(project, layoutId, "card", { zoneId: "hand", player: "s2" });
  return project;
}

describe("Pieces sheet columns", () => {
  it("lists the fixed columns and the non-JSON attributes of the kind", () => {
    const project = cardProject();
    const columns = sheetColumns(project, "card", seats);
    expect(columns.map((column) => column.name)).toEqual([
      "Name",
      "Copies",
      "Starts in",
      "Face",
      "Picture",
      "Text",
      "Rank",
      "Active",
    ]);
    expect(sheetColumns(project, "token", seats).map((column) => column.name)).toEqual([
      "Name",
      "Copies",
      "Starts in",
    ]);
  });

  it("reads and writes names, copies, faces, text, and starting places", () => {
    const project = cardProject();
    const columns = sheetColumns(project, "card", seats);
    const card = project.componentDefinitions.find((piece) => piece.id === "card")!;
    const byName = (name: string) => columns.find((column) => column.name === name)!;

    expect(byName("Name").read(project, layoutId, card)).toBe("Card");
    expect(byName("Copies").read(project, layoutId, card)).toBe("1");
    expect(byName("Starts in").read(project, layoutId, card)).toBe("Hand, Player 2");
    expect(byName("Face").read(project, layoutId, card)).toBe("Standard card");
    expect(byName("Text").read(project, layoutId, card)).toContain("保持");

    const renamed = byName("Name").write(project, layoutId, card.id, "Renamed card");
    expect(renamed.componentDefinitions.find((piece) => piece.id === card.id)?.name).toBe(
      "Renamed card",
    );
    const copied = byName("Copies").write(project, layoutId, card.id, "2");
    expect(
      copied.layouts[0]?.components.filter((piece) => piece.definitionId === card.id),
    ).toHaveLength(2);
    const faced = byName("Face").write(project, layoutId, card.id, "Automatic");
    const facedCard = faced.componentDefinitions.find((piece) => piece.id === card.id)!;
    expect(byName("Face").read(faced, layoutId, facedCard)).toBe("Automatic");
    const text = byName("Text").write(project, layoutId, card.id, "New text");
    const textPiece = text.componentDefinitions.find((piece) => piece.id === card.id);
    expect(textPiece?.appearance?.kind === "card" ? textPiece.appearance.front.text : "").toBe(
      "New text",
    );
    const firstPlayer = byName("Starts in").write(project, layoutId, card.id, "Hand");
    expect(
      firstPlayer.layouts[0]?.components.find((piece) => piece.definitionId === card.id)?.owner,
    ).toBe("s1");
    const secondPlayer = byName("Starts in").write(project, layoutId, card.id, "Hand, Player 2");
    expect(
      secondPlayer.layouts[0]?.components.find((piece) => piece.definitionId === card.id)?.owner,
    ).toBe("s2");
    const spacedPlayer = byName("Starts in").write(project, layoutId, card.id, "Hand Player 2");
    expect(
      spacedPlayer.layouts[0]?.components.find((piece) => piece.definitionId === card.id)?.owner,
    ).toBe("s2");
  });

  it("reads picture names and writes picture references and files", () => {
    const project = cardProject();
    project.assets = [
      { id: "pic", name: "Picture", data: "data:image/png;base64,iVBORw0KGgo=" },
    ];
    const card = project.componentDefinitions.find((piece) => piece.id === "card")!;
    const columns = sheetColumns(project, "card", seats);
    const picture = columns.find((column) => column.kind === "picture")!;
    const withPicture = setPiecePicture(project, card.id, "asset:pic");
    expect(picture.read(withPicture, layoutId, card)).toBe("Picture");
    const byName = picture.write(project, layoutId, card.id, "Picture");
    const byNameCard = byName.componentDefinitions.find((piece) => piece.id === card.id);
    expect(
      byNameCard?.appearance?.kind === "card" ? byNameCard.appearance.front.image : "missing",
    ).toBe("asset:pic");
    expect(() => picture.write(project, layoutId, card.id, "https://example.test/a.png")).toThrow(
      "There is no picture called",
    );
    expect(() => picture.write(project, layoutId, card.id, "missing.png")).toThrow(
      "There is no picture called “missing.png”. Import it first.",
    );
    const duplicate = {
      ...project,
      assets: [
        ...project.assets!,
        { id: "other", name: "Picture", data: "data:image/png;base64,iVBORw0KGgo=" },
      ],
    };
    expect(() => picture.write(duplicate, layoutId, card.id, "Picture")).toThrow(
      "Picture names must be unique",
    );
    const cleared = picture.write(withPicture, layoutId, card.id, "");
    const clearedCard = cleared.componentDefinitions.find((piece) => piece.id === card.id);
    expect(
      clearedCard?.appearance?.kind === "card" ? clearedCard.appearance.front.image : "missing",
    ).toBeNull();
    const imported = picture.writeFile!(project, layoutId, card.id, {
      name: "new.png",
      data: "data:image/png;base64,iVBORw0KGgo=",
    });
    const importedCard = imported.componentDefinitions.find((piece) => piece.id === card.id);
    expect(imported.assets).toHaveLength(2);
    expect(importedCard?.appearance?.kind === "card" ? importedCard.appearance.front.image : "")
      .toMatch(/^asset:/);
  });

  it("accepts comma or point numbers and all yes/no spellings", () => {
    const project = cardProject();
    const columns = sheetColumns(project, "card", seats);
    const card = project.componentDefinitions.find((piece) => piece.id === "card")!;
    const rank = columns.find((column) => column.name === "Rank")!;
    const active = columns.find((column) => column.name === "Active")!;

    for (const text of ["2,0", "2.0"]) {
      const next = rank.write(project, layoutId, card.id, text);
      expect(
        next.componentDefinitions
          .find((piece) => piece.id === card.id)
          ?.attributes.find((attribute) => attribute.id === "rank")?.defaultValue,
      ).toBe(2);
    }
    for (const [text, value] of [
      ["yes", true],
      ["true", true],
      ["1", true],
      ["no", false],
      ["false", false],
      ["0", false],
    ] as const) {
      const next = active.write(project, layoutId, card.id, text);
      expect(
        next.componentDefinitions
          .find((piece) => piece.id === card.id)
          ?.attributes.find((attribute) => attribute.id === "active")?.defaultValue,
      ).toBe(value);
    }
    expect(() => rank.write(project, layoutId, card.id, "not a number")).toThrow(EditError);
    expect(() => active.write(project, layoutId, card.id, "maybe")).toThrow(EditError);
    expect(() =>
      columns
        .find((column) => column.name === "Starts in")!
        .write(project, layoutId, card.id, "Nowhere"),
    ).toThrow(EditError);
  });
});
