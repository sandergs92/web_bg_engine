import { SYMBOL_NAMES } from "@web-bg/engine";
import { createDefaultProject } from "./fixtures/defaultProject.js";
import { describe, expect, it } from "vitest";

import Workspace from "../src/shell/Workspace.js";
import type { Selection } from "../src/design/selection.js";
import { renderWithTheme } from "./render.js";

function text(html: string): string {
  return html.replace(/<[^>]*>/g, " ");
}

const cases: { name: string; selection: Selection; labels: string[] }[] = [
  {
    name: "project",
    selection: { kind: "project" },
    labels: [
      "Name",
      "Description",
      "From",
      "To",
      "Width",
      "Height",
      "Grid step",
      "Rulebook text",
      "Preview",
    ],
  },
  {
    name: "zone",
    selection: { kind: "zone", id: "pool" },
    labels: [
      "Name",
      "Holds",
      "Who sees it",
      "Per player",
      "In play",
      "Position and size",
      "Borders",
      "Sits on",
      "Starts with",
      "Advanced",
    ],
  },
  {
    name: "grid zone",
    selection: { kind: "zone", id: "grid" },
    labels: ["Name", "Holds", "Rows", "Columns", "In play", "Position and size"],
  },
  {
    name: "token piece",
    selection: { kind: "pieces", ids: ["token"] },
    labels: ["Name", "Look", "Shape", "Colour", "Token free shape", "Size", "Advanced"],
  },
  {
    name: "die piece",
    selection: { kind: "pieces", ids: ["die"] },
    labels: ["Name", "Look", "Number of sides", "Faces", "Size", "Advanced"],
  },
  {
    name: "board piece",
    selection: { kind: "pieces", ids: ["board"] },
    labels: ["Name", "Look", "Picture", "Size", "Advanced"],
  },
  {
    name: "piece",
    selection: { kind: "pieces", ids: ["card"] },
    labels: [
      "Name",
      "Look",
      "Card face",
      "Back card face",
      "Picture on the front",
      "Picture on the back",
      "Size",
      "Sides and states",
      "Details",
      "Copies and starting place",
      "Text and symbols",
      "Back title",
      "Back text",
      "Symbols",
      "Back symbols",
      "Advanced",
    ],
  },
  {
    name: "placed piece",
    selection: { kind: "placed", id: "card" },
    labels: ["Piece", "Zone", "Player", "State", "Own values", "Advanced"],
  },
  {
    name: "placed grid piece",
    selection: { kind: "placed", id: "die" },
    labels: ["Piece", "Zone", "Row", "Column", "Player", "State", "Own values"],
  },
  {
    name: "table layout",
    selection: { kind: "layout", id: "layout-default" },
    labels: ["Name", "Pieces placed"],
  },
  {
    name: "several pieces",
    selection: { kind: "pieces", ids: ["card", "token"] },
    labels: ["Pieces", "Name", "Size", "Details", "Copies and starting place"],
  },
];

describe("Design inspectors", () => {
  for (const item of cases) {
    it(`server renders the ${item.name} inspector with its fields`, () => {
      const html = renderWithTheme(
        <Workspace initialProject={createDefaultProject()} initialSelection={item.selection} />,
      );
      const visible = text(html);
      for (const label of item.labels) {
        if (
          [
            "Name",
            "Token free shape",
            "Picture",
            "Picture on the front",
            "Picture on the back",
          ].includes(label)
        )
          expect(html).toContain(`aria-label="${label}"`);
        else expect(visible).toContain(label);
      }
      expect(visible).not.toContain("project-default");
      expect(visible).not.toContain("layout-default");
      expect(visible).not.toContain("pool-stack");
      expect(visible).not.toContain("card-layout-standard");
      expect(visible).not.toContain("region-title");
    });
  }

  it("omits No player only for per-player placed zones", () => {
    const perPlayer = renderWithTheme(
      <Workspace
        initialProject={createDefaultProject()}
        initialSelection={{ kind: "placed", id: "card" }}
      />,
    );
    expect(perPlayer).not.toContain("No player");
    const shared = renderWithTheme(
      <Workspace
        initialProject={createDefaultProject()}
        initialSelection={{ kind: "placed", id: "token" }}
      />,
    );
    expect(shared).toContain("No player");
  });

  it("renders token shapes and card symbol choices as picture canvases", () => {
    const token = renderWithTheme(
      <Workspace
        initialProject={createDefaultProject()}
        initialSelection={{ kind: "pieces", ids: ["token"] }}
      />,
    );
    expect(token.match(/data-piece-picture=/g)).toHaveLength(11);
    const card = renderWithTheme(
      <Workspace
        initialProject={createDefaultProject()}
        initialSelection={{ kind: "pieces", ids: ["card"] }}
      />,
    );
    expect(card.match(/data-symbol-picture=/g)).toHaveLength(SYMBOL_NAMES.length * 2);
    expect(card).not.toContain("Second colour");
  });

  it("shows Mixed for differing values of several pieces", () => {
    const html = renderWithTheme(
      <Workspace
        initialProject={createDefaultProject()}
        initialSelection={{ kind: "pieces", ids: ["card", "token"] }}
      />,
    );
    expect(text(html)).toContain("Mixed");
  });
});
