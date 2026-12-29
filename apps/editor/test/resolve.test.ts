import type { CellAddress, EntityId, Move } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import type { Choices, ChoiceTarget } from "../src/play/choices.js";
import { describeItem, moveForPiece, moveForPlace } from "../src/play/resolve.js";
import type { ResolveNames } from "../src/play/resolve.js";
import { pileSelectionKey, pileZoneFromSelection } from "../src/table/types.js";
import type { SceneItem } from "../src/table/types.js";

const names: ResolveNames = {
  piece: (id) => (id === "card" ? "Card" : id === "die" ? "Die" : id),
  zone: (id) => (id === "board" ? "Board" : id === "reserve" ? "Reserve" : id),
};

function move(id: string): Move {
  return { id, type: "custom.move", actor: "s1", payload: {} };
}

function target(zoneId: EntityId, cell: CellAddress | null, id: string): ChoiceTarget {
  return { zoneId, cell, move: move(id) };
}

function choices(): Choices {
  return {
    selections: [],
    pieceMoves: new Map([["card", move("play-card")]]),
    sources: new Map(),
    piles: new Map(),
    targetMoves: [],
    buttons: [],
    decline: null,
  };
}

function zone(id: EntityId): SceneItem {
  return {
    kind: "zone",
    id: `zone:${id}`,
    zoneId: id,
    polygon: [],
    box: { x: 0, y: 0, width: 100, height: 100 },
    tray: false,
    hidden: false,
    count: 0,
  };
}

function cell(row: number, column: number): SceneItem {
  return {
    kind: "cell",
    id: `cell:grid:${row}:${column}`,
    zoneId: "board",
    cell: { row, column },
    box: { x: 0, y: 0, width: 20, height: 20 },
  };
}

function piece(id: EntityId): SceneItem {
  const box = { x: 0, y: 0, width: 20, height: 20 };
  return {
    kind: "piece",
    id: `piece:${id}`,
    box,
    tray: false,
    piece: {
      key: id,
      componentId: id,
      zoneId: "hand",
      box,
      face: "front",
      cell: null,
      back: null,
    },
  };
}

describe("play resolve", () => {
  it("describes direct pieces and pieces that must be picked up", () => {
    const current = choices();
    current.sources = new Map([["die", [target("board", null, "move-die")]]]);
    expect(describeItem(piece("card"), current, null, names)).toBe("Play Card");
    expect(describeItem(piece("die"), current, null, names)).toBe("Pick up Die");
    expect(moveForPiece(current, "card")?.id).toBe("play-card");
    expect(moveForPiece(current, "die")).toBeNull();
  });

  it("describes only the selected source targets and never falls through", () => {
    const current = choices();
    const first = target("board", { row: 0, column: 0 }, "place-first");
    const second = target("reserve", null, "move-second");
    const other = target("board", { row: 0, column: 1 }, "other-target");
    current.sources = new Map([["card", [first, second]]]);
    current.targetMoves = [other];
    expect(describeItem(cell(0, 0), current, "card", names)).toBe(
      "Place Card on Board, row 1, column 1",
    );
    expect(describeItem(zone("reserve"), current, "card", names)).toBe("Move Card to Reserve");
    expect(describeItem(cell(0, 1), current, "card", names)).toBeNull();
    expect(moveForPlace(current, "card", "board", { row: 0, column: 0 })?.id).toBe("place-first");
    expect(moveForPlace(current, "card", "board", { row: 0, column: 1 })).toBeNull();
    expect(moveForPlace(current, "die", "board", { row: 0, column: 1 })).toBeNull();
  });

  it("uses authored labels for direct pieces and targets", () => {
    const current = choices();
    const direct = { ...move("play-card"), label: "Play 4 of Spades" };
    const placed = { ...move("place-card"), label: "Discard 4 of Spades" };
    current.pieceMoves = new Map([["card", direct]]);
    current.targetMoves = [{ zoneId: "board", cell: { row: 0, column: 0 }, move: placed }];
    const label = (candidate: Move): string | null => candidate.label ?? null;
    expect(describeItem(piece("card"), current, null, names, label)).toBe("Play 4 of Spades");
    expect(describeItem(cell(0, 0), current, null, names, label)).toBe(
      "Discard 4 of Spades: row 1, column 1",
    );
  });

  it("never takes a piece for a pile, whatever its ID", () => {
    expect(pileZoneFromSelection(pileSelectionKey("deck"))).toBe("deck");
    expect(pileZoneFromSelection("pile:deck")).toBeNull();
  });

  it("describes direct targets when nothing is selected", () => {
    const current = choices();
    current.targetMoves = [target("board", { row: 1, column: 2 }, "direct-cell")];
    current.targetMoves = [...current.targetMoves, target("reserve", null, "direct-zone")];
    expect(describeItem(cell(1, 2), current, null, names)).toBe("Row 2, column 3");
    expect(describeItem(zone("reserve"), current, null, names)).toBe("Reserve");
    expect(moveForPlace(current, null, "board", { row: 1, column: 2 })?.id).toBe("direct-cell");
    expect(moveForPlace(current, null, "reserve", null)?.id).toBe("direct-zone");
  });

  it("adds the place to an authored label that several places share", () => {
    const move = { id: "place", type: "custom", actor: "s1", payload: {}, label: "Place a mark" };
    const targets: Choices = {
      selections: [],
      pieceMoves: new Map(),
      sources: new Map(),
      piles: new Map(),
      targetMoves: [{ zoneId: "board", cell: { row: 1, column: 2 }, move }],
      buttons: [],
      decline: null,
    };
    const item: SceneItem = {
      kind: "cell",
      id: "cell:board:1:2",
      zoneId: "board",
      cell: { row: 1, column: 2 },
      box: { x: 0, y: 0, width: 1, height: 1 },
    };
    const plain = { piece: () => "X", zone: () => "Board" };
    expect(describeItem(item, targets, null, plain, (candidate) => candidate.label ?? null)).toBe(
      "Place a mark: row 2, column 3",
    );
  });
});
