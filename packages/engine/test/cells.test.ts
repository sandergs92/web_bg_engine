import { describe, expect, it } from "vitest";

import {
  CollectedReads,
  evaluateExpression,
  validateRuleDefinitions,
  viewFor,
} from "../src/index.js";
import {
  adjacentGridCells,
  gridCells,
  sameCell,
} from "../src/cells.js";
import { DerivedMemo } from "../src/derived-memo.js";
import type {
  CellAddress,
  Expression,
  GameState,
  JsonValue,
  ZoneDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const cell = (row: number, column: number): CellAddress => ({ row, column });

function definition(
  rows = 3,
  columns = 3,
  kind: "square" | "hex" = "square",
  missing: CellAddress[] = [],
): ZoneDefinition {
  return {
    id: "board-def",
    name: "Board",
    type: "grid",
    grid: { rows, columns, cells: kind, missing },
    shape: { kind: "rectangle", x: 0, y: 0, width: 30, height: 30 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
  };
}

function stateWithGrid(board = definition()): GameState {
  const state = expressionState();
  state.project.zoneDefinitions.push(board);
  state.zones.push({
    id: "board",
    definitionId: board.id,
    seatId: null,
    componentIds: [],
  });
  return state;
}

function evaluate(expression: Expression, state: GameState): JsonValue {
  return evaluateExpression(expression, { state });
}

describe("grid cells and neighbours", () => {
  it("lists cells row by row and omits missing cells", () => {
    const board = definition(3, 3, "square", [cell(0, 1), cell(2, 2)]);
    expect(gridCells(board)).toEqual([
      cell(0, 0), cell(0, 2),
      cell(1, 0), cell(1, 1), cell(1, 2),
      cell(2, 0), cell(2, 1),
    ]);
    expect(adjacentGridCells(board, cell(0, 0))).toEqual([cell(1, 0)]);
    const implicitSquare = definition();
    delete implicitSquare.grid!.cells;
    expect(adjacentGridCells(implicitSquare, cell(1, 1))).toHaveLength(4);
  });

  it.each(["square", "hex"] as const)("gives a cell that does not exist no neighbours (%s)", (kind) => {
    const board = definition(2, 2, kind, [cell(1, 1)]);
    expect(adjacentGridCells(board, cell(1, 1))).toEqual([]);
    expect(adjacentGridCells(board, cell(1, 1), 0)).toEqual([]);
    expect(adjacentGridCells(board, cell(2, 0))).toEqual([]);
  });

  it("finds square corner, edge and inner neighbours", () => {
    const board = definition();
    expect(adjacentGridCells(board, cell(0, 0))).toEqual([
      cell(0, 1), cell(1, 0),
    ]);
    expect(adjacentGridCells(board, cell(0, 1))).toEqual([
      cell(0, 0), cell(0, 2), cell(1, 1),
    ]);
    expect(adjacentGridCells(board, cell(1, 1))).toEqual([
      cell(1, 0), cell(1, 2), cell(0, 1), cell(2, 1),
    ]);
  });

  it("finds hex corner, edge and inner neighbours", () => {
    const board = definition(3, 3, "hex");
    expect(adjacentGridCells(board, cell(0, 0))).toEqual([
      cell(0, 1), cell(1, 0), cell(1, 1),
    ]);
    expect(adjacentGridCells(board, cell(0, 1))).toEqual([
      cell(0, 0), cell(0, 2), cell(1, 1), cell(1, 2),
    ]);
    expect(adjacentGridCells(board, cell(1, 1))).toEqual([
      cell(1, 0), cell(1, 2), cell(0, 1), cell(0, 0), cell(2, 1), cell(2, 2),
    ]);
  });

  it("selects every square axis, including both diagonals", () => {
    const board = definition(5, 5);
    const at = cell(2, 2);
    expect(adjacentGridCells(board, at, 0)).toEqual([cell(2, 1), cell(2, 3)]);
    expect(adjacentGridCells(board, at, 1)).toEqual([cell(1, 1), cell(3, 3)]);
    expect(adjacentGridCells(board, at, 2)).toEqual([cell(1, 2), cell(3, 2)]);
    expect(adjacentGridCells(board, at, 3)).toEqual([cell(1, 3), cell(3, 1)]);
  });

  it("selects every hex axis", () => {
    const board = definition(5, 5, "hex");
    const at = cell(2, 2);
    expect(adjacentGridCells(board, at, 0)).toEqual([cell(2, 1), cell(2, 3)]);
    expect(adjacentGridCells(board, at, 1)).toEqual([cell(1, 1), cell(3, 3)]);
    expect(adjacentGridCells(board, at, 2)).toEqual([cell(1, 2), cell(3, 2)]);
  });

  it("makes adjacency symmetric for every pair on 7 by 7 boards", () => {
    for (const kind of ["square", "hex"] as const) {
      const board = definition(7, 7, kind);
      const cells = gridCells(board);
      for (const first of cells) {
        for (const second of cells) {
          const forward = adjacentGridCells(board, first).some((item) =>
            sameCell(item, second));
          const backward = adjacentGridCells(board, second).some((item) =>
            sameCell(item, first));
          expect(forward).toBe(backward);
        }
      }
    }
  });

  it("builds the 11-row Y triangle with 66 cells and edge neighbours", () => {
    const missing: CellAddress[] = [];
    for (let row = 0; row < 11; row += 1) {
      for (let column = row + 1; column < 11; column += 1) {
        missing.push(cell(row, column));
      }
    }
    const board = definition(11, 11, "hex", missing);
    expect(gridCells(board)).toHaveLength(66);
    expect(adjacentGridCells(board, cell(0, 0))).toEqual([
      cell(1, 0), cell(1, 1),
    ]);
    expect(adjacentGridCells(board, cell(1, 1))).toEqual([
      cell(1, 0), cell(0, 0), cell(2, 1), cell(2, 2),
    ]);
  });

  it("builds the side-5 Pentalath hexagon with 61 cells", () => {
    const missing: CellAddress[] = [];
    for (let row = 0; row < 9; row += 1) {
      for (let column = 0; column < 9; column += 1) {
        if (Math.abs(row - column) > 4) missing.push(cell(row, column));
      }
    }
    const board = definition(9, 9, "hex", missing);
    expect(gridCells(board)).toHaveLength(61);
    expect(adjacentGridCells(board, cell(0, 0))).toEqual([
      cell(0, 1), cell(1, 0), cell(1, 1),
    ]);
    expect(adjacentGridCells(board, cell(8, 8))).toEqual([
      cell(8, 7), cell(7, 8), cell(7, 7),
    ]);
  });
});

describe("cell expressions", () => {
  it("evaluates cells, addresses, rows, columns and axis neighbours", () => {
    const state = stateWithGrid(definition(2, 3));
    expect(evaluate({ kind: "cells", zoneId: l("board") }, state)).toHaveLength(6);
    const address: Expression = { kind: "cellAt", row: l(2), column: l(4) };
    expect(evaluate(address, state)).toEqual(cell(2, 4));
    expect(evaluate({ kind: "cellRow", cell: address }, state)).toBe(2);
    expect(evaluate({ kind: "cellColumn", cell: address }, state)).toBe(4);
    expect(evaluate({
      kind: "adjacentCells",
      zoneId: l("board"),
      cell: l(cell(0, 0)),
      axis: l(1),
    }, state)).toEqual([cell(1, 1)]);
  });

  it("refuses cells without a fixed size and invalid addresses or axes", () => {
    const unsized = definition();
    delete unsized.grid;
    expect(() => evaluate({ kind: "cells", zoneId: l("board") }, stateWithGrid(unsized)))
      .toThrow(/no fixed grid size/);
    const state = stateWithGrid();
    expect(() => evaluate({
      kind: "cellAt", row: l(-1), column: l(0),
    }, state)).toThrow(/non-negative/);
    expect(() => evaluate({
      kind: "adjacentCells",
      zoneId: l("board"),
      cell: l(cell(1, 1)),
      axis: l(4),
    }, state)).toThrow(/axis/);
  });

  it("replays reads and values from the named-value memo", () => {
    const board = definition(2, 2);
    board.visibility = "hidden-from-all";
    const state = stateWithGrid(board);
    state.project.derivedValues = [{
      id: "boardCells",
      name: "Board cells",
      sourceId: "source",
      formula: { kind: "cells", zoneId: l("board") },
    }];
    const memo = new DerivedMemo();
    const expression: Expression = { kind: "derived", derivedValueId: "boardCells" };
    const firstReads = new CollectedReads();
    const first = evaluateExpression(expression, {
      state, reads: firstReads, derivedMemo: memo,
    });
    const secondReads = new CollectedReads();
    const second = evaluateExpression(expression, {
      state, reads: secondReads, derivedMemo: memo,
    });
    expect(second).toEqual(first);
    expect([...firstReads.zones]).toEqual(["board"]);
    expect([...secondReads.zones]).toEqual(["board"]);
    expect(viewFor(state, "s1").derivedValues?.boardCells).toBeUndefined();
  });

  it("validates the new expressions and grid declarations", () => {
    const state = stateWithGrid();
    const formulas: Expression[] = [
      { kind: "cells", zoneId: l("board-def") },
      { kind: "adjacentCells", zoneId: l("board-def"), cell: l(cell(0, 0)), axis: l(0) },
      { kind: "cellAt", row: l(0), column: l(0) },
      { kind: "cellRow", cell: l(cell(0, 0)) },
      { kind: "cellColumn", cell: l(cell(0, 0)) },
    ];
    for (const formula of formulas) {
      state.project.derivedValues = [{
        id: "value", name: "Value", sourceId: "source", formula,
      }];
      expect(() => validateRuleDefinitions(state.project, state.seats)).not.toThrow();
    }
    state.project.derivedValues = [];
    const board = state.project.zoneDefinitions.find((zone) => zone.id === "board-def")!;
    Reflect.set(board.grid!, "cells", "triangle");
    expect(() => validateRuleDefinitions(state.project, state.seats)).toThrow(/cells/);
    Reflect.set(board.grid!, "cells", "hex");
    Reflect.set(board.grid!, "missing", [cell(-1, 0)]);
    expect(() => validateRuleDefinitions(state.project, state.seats)).toThrow(/non-negative/);
  });
});
