import { describe, expect, it } from "vitest";

import { evaluateExpression, validateRuleDefinitions } from "../src/index.js";
import { adjacentGridCells, gridCells } from "../src/cells.js";
import { connectedGroups } from "../src/groups.js";
import type {
  CellAddress,
  Expression,
  GameState,
  JsonValue,
  ZoneDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

declare const performance: { now(): number };
declare const console: { info(...values: unknown[]): void };

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const item = (): Expression => ({ kind: "item" });
const cell = (row: number, column: number): CellAddress => ({ row, column });
const eq = (left: Expression, right: Expression): Expression => ({
  kind: "eq", args: [left, right],
});
const gt = (left: Expression, right: Expression): Expression => ({
  kind: "gt", args: [left, right],
});
const gte = (left: Expression, right: Expression): Expression => ({
  kind: "gte", args: [left, right],
});
const and = (args: Expression[]): Expression => ({ kind: "and", args });
const or = (args: Expression[]): Expression => ({ kind: "or", args });
const count = (of: Expression): Expression => ({ kind: "count", of });
const filter = (of: Expression, by: Expression): Expression => ({
  kind: "filter", of, by,
});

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

function stateWithBoard(board: ZoneDefinition): GameState {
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

function withCounters(
  state: GameState,
  cells: readonly CellAddress[],
  owner = "s1",
): void {
  const zone = state.zones.find((candidate) => candidate.id === "board")!;
  const ids = cells.map((_, index) => `counter-${owner}-${index}`);
  state.components.push(...cells.map((address, index) => ({
    id: ids[index]!,
    definitionId: "piece",
    zoneId: "board",
    position: index,
    cell: address,
    state: null,
    owner,
    attributes: [],
    childZoneIds: [],
  })));
  zone.componentIds.push(...ids);
}

function evaluate(expression: Expression, state: GameState): JsonValue {
  return evaluateExpression(expression, { state });
}

function ownedCells(seatId: string): Expression {
  const ownedInCell = filter(
    { kind: "cellComponents", zoneId: l("board"), cell: item() },
    eq({ kind: "componentOwner", componentId: item() }, l(seatId)),
  );
  return filter(
    { kind: "cells", zoneId: l("board") },
    gt(count(ownedInCell), l(0)),
  );
}

function cellGroups(seatId: string, axis?: number): Expression {
  const neighbours: Expression = {
    kind: "adjacentCells",
    zoneId: l("board"),
    cell: item(),
    ...(axis === undefined ? {} : { axis: l(axis) }),
  };
  return { kind: "groups", of: ownedCells(seatId), neighbours };
}

function groupHas(predicate: Expression): Expression {
  return gt(count(filter(item(), predicate)), l(0));
}

function rowIs(row: number): Expression {
  return eq({ kind: "cellRow", cell: item() }, l(row));
}

function columnIs(column: number): Expression {
  return eq({ kind: "cellColumn", cell: item() }, l(column));
}

function touchesAll(groups: Expression, predicates: Expression[]): Expression {
  return gt(count(filter(groups, and(predicates.map(groupHas)))), l(0));
}

function hexWin(
  seatId: string,
  rows: number,
  columns: number,
  colour: "red" | "blue",
): Expression {
  const predicates = colour === "red"
    ? [rowIs(0), rowIs(rows - 1)]
    : [columnIs(0), columnIs(columns - 1)];
  return touchesAll(cellGroups(seatId), predicates);
}

function yWin(seatId: string, rows: number): Expression {
  const diagonal = eq(
    { kind: "cellRow", cell: item() },
    { kind: "cellColumn", cell: item() },
  );
  return touchesAll(cellGroups(seatId), [
    columnIs(0), rowIs(rows - 1), diagonal,
  ]);
}

function lineWin(
  seatId: string,
  axes: readonly number[],
  minimum: number,
): Expression {
  return or(axes.map((axis) => gt(count(filter(
    cellGroups(seatId, axis),
    gte(count(item()), l(minimum)),
  )), l(0))));
}

function verticalChain(rows: number, column: number): CellAddress[] {
  return Array.from({ length: rows }, (_, row) => cell(row, column));
}

function horizontalChain(row: number, columns: number): CellAddress[] {
  return Array.from({ length: columns }, (_, column) => cell(row, column));
}

describe("connected groups", () => {
  it("handles empty, singleton and ordered components", () => {
    expect(connectedGroups([], () => [])).toEqual([]);
    expect(connectedGroups(["a"], () => [])).toEqual([["a"]]);
    const values = ["b", "a", "c", "d", "e"];
    const result = connectedGroups(values, (value) => {
      if (value === "a") return ["b", "outside"];
      if (value === "c") return ["d"];
      return [];
    });
    expect(result).toEqual([["b", "a"], ["c", "d"], ["e"]]);
  });

  it("compares JSON values like eq and ignores outside neighbours", () => {
    const first = { row: 0, column: 0 };
    const second = { column: 1, row: 0 };
    const third = { row: 2, column: 2 };
    const values: JsonValue[] = [first, second, third];
    const result = connectedGroups(values, (value) => {
      if (value === first) return [second, { row: 9, column: 9 }];
      return [];
    });
    expect(result).toEqual([[first, second], [third]]);
  });

  it("makes one-way zone links symmetric", () => {
    const state = expressionState();
    state.project.zoneDefinitions[0]!.adjacency = [{
      id: "one-way",
      zoneId: "zone",
      targetZoneId: "hand::s1",
      kind: "zone",
      derivedValueId: null,
    }];
    const expression: Expression = {
      kind: "groups",
      of: l(["zone", "hand::s1", "hand::s2"]),
      neighbours: { kind: "adjacentZones", zoneId: item() },
    };
    expect(evaluate(expression, state)).toEqual([
      ["zone", "hand::s1"], ["hand::s2"],
    ]);
  });

  it("groups grid cells through adjacentCells", () => {
    const board = definition(3, 3, "square", [
      cell(0, 1), cell(1, 1), cell(2, 1),
    ]);
    const state = stateWithBoard(board);
    const expression: Expression = {
      kind: "groups",
      of: { kind: "cells", zoneId: l("board") },
      neighbours: {
        kind: "adjacentCells", zoneId: l("board"), cell: item(),
      },
    };
    expect(evaluate(expression, state)).toEqual([
      [cell(0, 0), cell(1, 0), cell(2, 0)],
      [cell(0, 2), cell(1, 2), cell(2, 2)],
    ]);
  });
});

describe("winning conditions written with groups", () => {
  it("writes Hex top-bottom and left-right chains", () => {
    const red = verticalChain(7, 3);
    const redWon = stateWithBoard(definition(7, 7, "hex"));
    withCounters(redWon, red);
    expect(evaluate(hexWin("s1", 7, 7, "red"), redWon)).toBe(true);
    const redNot = stateWithBoard(definition(7, 7, "hex"));
    withCounters(redNot, red.filter((address) => address.row !== 3));
    expect(evaluate(hexWin("s1", 7, 7, "red"), redNot)).toBe(false);

    const blue = horizontalChain(3, 7);
    const blueWon = stateWithBoard(definition(7, 7, "hex"));
    withCounters(blueWon, blue, "s2");
    expect(evaluate(hexWin("s2", 7, 7, "blue"), blueWon)).toBe(true);
    const blueNot = stateWithBoard(definition(7, 7, "hex"));
    withCounters(blueNot, blue.filter((address) => address.column !== 3), "s2");
    expect(evaluate(hexWin("s2", 7, 7, "blue"), blueNot)).toBe(false);
  });

  it("writes Y as a group touching all three sides", () => {
    const missing: CellAddress[] = [];
    for (let row = 0; row < 11; row += 1) {
      for (let column = row + 1; column < 11; column += 1) {
        missing.push(cell(row, column));
      }
    }
    const wonCells = verticalChain(11, 0);
    const won = stateWithBoard(definition(11, 11, "hex", missing));
    withCounters(won, wonCells);
    expect(evaluate(yWin("s1", 11), won)).toBe(true);
    const not = stateWithBoard(definition(11, 11, "hex", missing));
    withCounters(not, wonCells.slice(1));
    expect(evaluate(yWin("s1", 11), not)).toBe(false);
  });

  it("writes five in a line on each hex axis, not a bent chain", () => {
    const missing: CellAddress[] = [];
    for (let row = 0; row < 9; row += 1) {
      for (let column = 0; column < 9; column += 1) {
        if (Math.abs(row - column) > 4) missing.push(cell(row, column));
      }
    }
    const line = Array.from({ length: 5 }, (_, index) => cell(4, index + 2));
    const won = stateWithBoard(definition(9, 9, "hex", missing));
    withCounters(won, line);
    expect(evaluate(lineWin("s1", [0, 1, 2], 5), won)).toBe(true);
    const bent = [
      cell(2, 2), cell(2, 3), cell(3, 3), cell(3, 4), cell(4, 4),
    ];
    const not = stateWithBoard(definition(9, 9, "hex", missing));
    withCounters(not, bent);
    expect(evaluate(lineWin("s1", [0, 1, 2], 5), not)).toBe(false);
  });

  it("writes three in a row on every square axis", () => {
    const lines: CellAddress[][] = [
      [cell(2, 1), cell(2, 2), cell(2, 3)],
      [cell(1, 1), cell(2, 2), cell(3, 3)],
      [cell(1, 2), cell(2, 2), cell(3, 2)],
      [cell(1, 3), cell(2, 2), cell(3, 1)],
    ];
    for (const line of lines) {
      const state = stateWithBoard(definition(5, 5));
      withCounters(state, line);
      expect(evaluate(lineWin("s1", [0, 1, 2, 3], 3), state)).toBe(true);
    }
    const not = stateWithBoard(definition(5, 5));
    withCounters(not, [cell(2, 1), cell(2, 2), cell(3, 2)]);
    expect(evaluate(lineWin("s1", [0, 1, 2, 3], 3), not)).toBe(false);
  });
});

describe("groups validation and performance", () => {
  it("validates the expression and rejects non-array sources or neighbours", () => {
    const state = stateWithBoard(definition());
    state.project.derivedValues = [{
      id: "groups",
      name: "Groups",
      sourceId: "source",
      formula: {
        kind: "groups",
        of: { kind: "cells", zoneId: l("board-def") },
        neighbours: {
          kind: "adjacentCells", zoneId: l("board-def"), cell: item(),
        },
      },
    }];
    expect(() => validateRuleDefinitions(state.project, state.seats)).not.toThrow();
    state.project.derivedValues[0]!.formula = {
      kind: "groups", of: l([1]), neighbours: { kind: "item", depth: 1 },
    };
    expect(() => validateRuleDefinitions(state.project, state.seats)).toThrow(/depth/);
    expect(() => evaluate({
      kind: "groups", of: l(1), neighbours: l([]),
    }, state)).toThrow(/array/);
    expect(() => evaluate({
      kind: "groups", of: l([1]), neighbours: l(1),
    }, state)).toThrow(/array/);
  });

  it("measures 121 cells apart from neighbour expression evaluation", () => {
    const board = definition(11, 11, "hex");
    const values = gridCells(board);
    const adjacent = new Map<JsonValue, readonly JsonValue[]>();
    for (const value of values) {
      adjacent.set(value, adjacentGridCells(board, value));
    }
    const iterations = 100;
    const start = performance.now();
    let result: JsonValue[][] = [];
    for (let iteration = 0; iteration < iterations; iteration += 1) {
      result = connectedGroups(values, (value) => adjacent.get(value) ?? []);
    }
    const elapsed = (performance.now() - start) / iterations;
    console.info(`groups: 121 cells, ${elapsed.toFixed(3)} ms average`);
    expect(result).toHaveLength(1);
  });
});
