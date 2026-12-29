import { describe, expect, it } from "vitest";

import { initializeEditorGame } from "../src/game.js";
import { createDefaultSeats } from "../src/project.js";
import { boardGame, cardGame, emptyTable } from "../src/templates/index.js";

const cases = [
  { name: "empty table", load: emptyTable, counts: [2] },
  { name: "card game", load: cardGame, counts: [2, 3, 4] },
  { name: "board game", load: boardGame, counts: [2] },
] as const;

describe("project templates", () => {
  for (const item of cases) {
    it(`${item.name} starts for every allowed player count`, () => {
      for (const count of item.counts) {
        const project = item.load();
        const layout = project.layouts[0]!;
        const result = initializeEditorGame(project, layout.id, createDefaultSeats(count), 42, {
          setup: false,
        });
        expect(result.state.layoutId).toBe(layout.id);
        expect(result.state.seats).toHaveLength(count);
        expect(project.coreActions).toHaveLength(0);
        expect(project.standingRules).toHaveLength(0);
        expect(project.phases).toHaveLength(0);
        expect(project.effectTemplates).toHaveLength(0);
        expect(project.cardLayouts ?? []).toHaveLength(0);
        expect(project.componentDefinitions.every((piece) => piece.appearance === undefined)).toBe(
          true,
        );
      }
    });
  }

  it("builds a complete deck and the named piles", () => {
    const project = cardGame();
    const cards = project.componentDefinitions.filter((piece) => piece.type === "card");
    const layout = project.layouts[0]!;
    expect(cards).toHaveLength(52);
    expect(layout.components).toHaveLength(52);
    expect(project.zoneDefinitions.find((zone) => zone.id === "draw-pile")).toMatchObject({
      name: "Draw pile",
      visibility: "hidden-from-all",
    });
    expect(project.zoneDefinitions.find((zone) => zone.id === "discard-pile")).toMatchObject({
      name: "Discard pile",
      visibility: "public",
    });
    expect(project.zoneDefinitions.find((zone) => zone.id === "hand")).toMatchObject({
      name: "Hand",
      perSeat: true,
    });
    expect(layout.components.every((piece) => piece.zoneId === "draw-pile")).toBe(true);
    expect(cards.every((piece) => piece.attributes.length === 2)).toBe(true);
  });

  it("builds an eight-by-eight board and twelve pieces in each supply", () => {
    const project = boardGame();
    const grid = project.zoneDefinitions.find((zone) => zone.id === "squares");
    expect(grid).toMatchObject({
      name: "Squares",
      type: "grid",
      grid: { rows: 8, columns: 8 },
      host: { kind: "board" },
    });
    expect(project.zoneDefinitions.find((zone) => zone.id === "board")).toMatchObject({
      name: "Board",
      type: "pool",
    });
    expect(grid?.shape).toMatchObject({ x: 10, y: 10, width: 280, height: 280 });
    const supply = project.zoneDefinitions.find((zone) => zone.id === "supply");
    expect(supply?.perSeat).toBe(true);
    const tokens = project.componentDefinitions.filter((piece) => piece.type === "token");
    expect(tokens.map((piece) => piece.name)).toEqual(["Blue piece", "Orange piece"]);
    for (const player of ["s1", "s2"]) {
      const copies = project.layouts[0]!.components.filter(
        (piece) => piece.zoneId === "supply" && piece.owner === player,
      );
      expect(copies).toHaveLength(12);
      expect(copies[0]?.definitionId).toBe(tokens[player === "s1" ? 0 : 1]?.id);
    }
  });
});
