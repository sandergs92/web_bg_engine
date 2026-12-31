import { describe, expect, it } from "vitest";

import {
  apply,
  evaluateExpression,
  initializeGame,
  legalMoves,
  replayGame,
  validateRuleDefinitions,
} from "../src/index.js";
import type { Expression, GameEvent, GameState, Move } from "../src/index.js";
import {
  component,
  gameValue,
  layoutId,
  makeProject,
  makeSeats,
  moveAt,
  playAt,
  scenario,
  start,
  value,
  withGameValues,
  zone,
} from "./hexFixtures.js";

type Cell = { row: number; column: number };
type MoveSpec = readonly [actor: string, row: number, column: number];

function boardId(state: GameState): string {
  const id = gameValue(state, "board");
  if (typeof id !== "string") throw new Error("The board attribute is not a zone ID.");
  return id;
}

function counterAt(state: GameState, seatId: string, cell: Cell): string {
  const id = zone(state, boardId(state)).componentIds.find((candidate) => {
    const counter = component(state, candidate);
    return counter.owner === seatId &&
      counter.cell?.row === cell.row && counter.cell.column === cell.column;
  });
  if (id === undefined) throw new Error(`No ${seatId} counter at ${cell.row},${cell.column}.`);
  return id;
}

function hasSwap(state: GameState, actor: string): boolean {
  return legalMoves(state, actor).some((move) => move.type === "custom.swap");
}

function evaluate(expression: Expression, state: GameState): unknown {
  return evaluateExpression(expression, { state });
}

function playSequence(size: number, sequence: readonly MoveSpec[]) {
  const initial = start(size);
  let state = initial.state;
  const events: GameEvent[] = [...initial.events];
  const moves: Move[] = [];
  for (const [actor, row, column] of sequence) {
    const move = moveAt(state, actor, row, column);
    const result = apply(state, move);
    expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
    state = result.state;
    events.push(...result.events);
    moves.push(move);
  }
  return { state, events, moves };
}

function expectWin(
  size: number,
  game: ReturnType<typeof playSequence>,
  winner: "s1" | "s2",
): void {
  const loser = winner === "s1" ? "s2" : "s1";
  expect(game.state.status).toBe("ended");
  expect(game.state.phasePointer).toBe("end");
  expect(game.state.turn).toBe(game.moves.length);
  expect(game.state.results).toEqual({ [winner]: "win", [loser]: "loss" });
  expect(game.state.ranks).toEqual({ [winner]: 1, [loser]: 2 });
  expect(game.state.ranking).toEqual([winner, loser]);
  expect(replayGame(
    makeProject(size), layoutId(size), makeSeats(), 7, game.moves, game.events,
  )).toEqual({ state: game.state, events: game.events });
}

function openingSwap(size: number, cell: Cell) {
  const initial = start(size);
  const first = playAt(initial.state, "s1", cell.row, cell.column);
  const red = counterAt(first.state, "s1", cell);
  const blue = zone(first.state, "supply::s2").componentIds.at(-1)!;
  const result = apply(first.state, moveAt(first.state, "s2", 0, 0, "swap"));
  return { first, red, blue, result };
}

describe("1. The board", () => {
  it("1.1 and 1.2 set up both sizes through the shared board parameter", () => {
    for (const size of [7, 11]) {
      const id = `board-${size}`;
      const initial = start(size, 7, id);
      expect(gameValue(initial.state, "board")).toBe(id);
      expect(gameValue(initial.state, "currentSeat")).toBe("s1");
      const project = makeProject(size, id);
      expect(() => validateRuleDefinitions(project, makeSeats())).not.toThrow();
      expect(project.zoneDefinitions.find((entry) => entry.id === id)?.grid).toMatchObject({
        rows: size, columns: size, cells: "hex",
      });
    }
  });

  it("1.3 and 1.4 read neighbours and sides from the selected board", () => {
    const state = scenario([], 3);
    const expression: Expression = {
      kind: "adjacentCells",
      zoneId: { kind: "attribute", holder: { kind: "game" }, attributeId: "board" },
      cell: { kind: "literal", value: { row: 1, column: 1 } },
    };
    expect(evaluate(expression, state)).toHaveLength(6);
    const red = scenario([
      { seatId: "s1", row: 0, column: 1 },
      { seatId: "s1", row: 1, column: 1 },
    ], 3);
    expect(value(red, "chains", "s1")).toEqual([
      [{ row: 0, column: 1 }, { row: 1, column: 1 }],
    ]);
    expect(value(red, "hasWon", "s1")).toBe(false);
  });

  it("1.5 lets corner cells serve both colours", () => {
    const red = scenario([
      { seatId: "s1", row: 0, column: 0 },
      { seatId: "s1", row: 1, column: 0 },
      { seatId: "s1", row: 2, column: 0 },
    ], 3);
    expect(value(red, "hasWon", "s1")).toBe(true);
    const blue = scenario([
      { seatId: "s2", row: 0, column: 0 },
      { seatId: "s2", row: 0, column: 1 },
      { seatId: "s2", row: 0, column: 2 },
    ], 3, { currentSeat: "s2" });
    expect(value(blue, "hasWon", "s2")).toBe(true);
  });
});

describe("2. Players and turns", () => {
  it("2.1 and 2.2 allow two players, with red first", () => {
    const project = makeProject(3);
    expect(() => initializeGame(project, layoutId(3), makeSeats().slice(0, 1), 7)).toThrow();
    const threeSeats = [
      ...makeSeats(),
      { id: "s3", kind: "human" as const, displayName: "Player 3", attributes: [] },
    ];
    expect(() => initializeGame(project, layoutId(3), threeSeats, 7)).toThrow();
    const initial = start(3);
    expect(gameValue(initial.state, "currentSeat")).toBe("s1");
    expect(legalMoves(initial.state, "s1").length).toBe(9);
    expect(legalMoves(initial.state, "s2")).toEqual([]);
  });

  it("2.3 places in empty cells and offers no pass", () => {
    const initial = start(3);
    const first = playAt(initial.state, "s1", 1, 1);
    expect(gameValue(first.state, "placed")).toBe(1);
    expect(gameValue(first.state, "currentSeat")).toBe("s2");
    expect(counterAt(first.state, "s1", { row: 1, column: 1 })).toBeDefined();
    const offered = legalMoves(first.state, "s2");
    expect(offered).toHaveLength(9);
    expect(offered.every((move) => move.type === "component.move" || move.type === "custom.swap"))
      .toBe(true);
    expect(offered.some((move) =>
      move.type === "component.move" &&
      JSON.stringify(move.payload.cell) === JSON.stringify({ row: 1, column: 1 })
    )).toBe(false);
  });

  it("2.4 leaves earlier counters in place during ordinary turns", () => {
    const first = playAt(start(3).state, "s1", 0, 0);
    const red = counterAt(first.state, "s1", { row: 0, column: 0 });
    const second = playAt(first.state, "s2", 2, 2);
    expect(component(second.state, red).zoneId).toBe("board");
    expect(component(second.state, red).cell).toEqual({ row: 0, column: 0 });
  });
});

describe("3. The opening swap", () => {
  it("3.1 and 3.2 swap D2 to B4 and return red's counter", () => {
    const { first, red, blue, result } = openingSwap(7, { row: 5, column: 3 });
    expect(hasSwap(first.state, "s2")).toBe(true);
    expect(component(result.state, red).zoneId).toBe("supply::s1");
    expect(component(result.state, blue).zoneId).toBe("board");
    expect(component(result.state, blue).cell).toEqual({ row: 3, column: 1 });
    expect(zone(result.state, "board").componentIds).toEqual([blue]);
    expect(gameValue(result.state, "placed")).toBe(2);
    expect(gameValue(result.state, "currentSeat")).toBe("s1");
  });

  it("3.2 swaps a diagonal cell without duplicating the counter", () => {
    for (const cell of [{ row: 6, column: 0 }, { row: 3, column: 3 }]) {
      const { red, blue, result } = openingSwap(7, cell);
      expect(component(result.state, red).zoneId).toBe("supply::s1");
      expect(component(result.state, blue).cell).toEqual(cell);
      expect(zone(result.state, "board").componentIds).toEqual([blue]);
    }
  });

  it("3.3 and 3.4 allow no later swap and no swap by the first player", () => {
    const initial = start(3);
    expect(hasSwap(initial.state, "s1")).toBe(false);
    const first = playAt(initial.state, "s1", 0, 0);
    const second = playAt(first.state, "s2", 2, 2);
    expect(hasSwap(second.state, "s1")).toBe(false);
    const firstAgain = scenario(
      [{ seatId: "s1", row: 0, column: 0 }], 3, { currentSeat: "s1", placed: 1 },
    );
    expect(hasSwap(firstAgain, "s1")).toBe(false);
  });

  it("3.4 turns the swap setting off", () => {
    const first = playAt(start(3).state, "s1", 0, 0);
    const swap = moveAt(first.state, "s2", 0, 0, "swap");
    const off = withGameValues(first.state, { swapAllowed: false });
    expect(hasSwap(off, "s2")).toBe(false);
    const refused = apply(off, { ...swap, id: "swap-disabled" });
    expect(refused.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(zone(refused.state, "board").componentIds).toEqual(
      zone(first.state, "board").componentIds,
    );
  });
});

describe("4. Winning", () => {
  it("4.1 recognizes a bent red chain and a horizontal blue chain", () => {
    const red = scenario([
      { seatId: "s1", row: 0, column: 2 },
      { seatId: "s1", row: 1, column: 2 },
      { seatId: "s1", row: 1, column: 3 },
      { seatId: "s1", row: 2, column: 3 },
      { seatId: "s1", row: 3, column: 3 },
      { seatId: "s1", row: 4, column: 3 },
      { seatId: "s1", row: 5, column: 3 },
      { seatId: "s1", row: 6, column: 3 },
    ], 7);
    expect(value(red, "chains", "s1")).toHaveLength(1);
    expect(value(red, "hasWon", "s1")).toBe(true);
    const blue = scenario(
      Array.from({ length: 7 }, (_, column) => ({ seatId: "s2", row: 3, column })),
      7,
      { currentSeat: "s2" },
    );
    expect(value(blue, "hasWon", "s2")).toBe(true);
  });

  it("4.1 does not join two separate chains into a win", () => {
    const red = scenario([
      { seatId: "s1", row: 0, column: 1 },
      { seatId: "s1", row: 6, column: 1 },
    ], 7);
    expect(value(red, "chains", "s1")).toHaveLength(2);
    expect(value(red, "hasWon", "s1")).toBe(false);
    const blue = scenario([
      { seatId: "s2", row: 2, column: 0 },
      { seatId: "s2", row: 2, column: 6 },
    ], 7, { currentSeat: "s2" });
    expect(value(blue, "chains", "s2")).toHaveLength(2);
    expect(value(blue, "hasWon", "s2")).toBe(false);
  });

  it("4.1 and 4.2 end immediately for red and replay exactly", () => {
    const game = playSequence(3, [
      ["s1", 0, 1], ["s2", 0, 0], ["s1", 1, 1],
      ["s2", 0, 2], ["s1", 2, 1],
    ]);
    expectWin(3, game, "s1");
  });

  it("4.1 exposes a bent winning chain as pieces only to the interface", () => {
    const quiet = scenario([{ seatId: "s1", row: 0, column: 0 }], 7);
    expect(value(quiet, "winningChainPieces", "s1")).toEqual([]);
    const red = scenario(
      [
        { seatId: "s1", row: 0, column: 2 },
        { seatId: "s1", row: 1, column: 2 },
        { seatId: "s1", row: 1, column: 3 },
        { seatId: "s1", row: 2, column: 3 },
        { seatId: "s1", row: 3, column: 3 },
        { seatId: "s1", row: 4, column: 3 },
        { seatId: "s1", row: 5, column: 3 },
        { seatId: "s1", row: 6, column: 3 },
      ],
      7,
    );
    const pieces = value(red, "winningChainPieces", "s1");
    expect(pieces).toHaveLength(8);
    for (const id of pieces as string[]) {
      expect(component(red, id).zoneId).toBe("board");
    }
  });

  it("4.1 and 4.2 end immediately for blue and replay exactly", () => {
    const game = playSequence(3, [
      ["s1", 0, 0], ["s2", 1, 0], ["s1", 0, 2],
      ["s2", 1, 1], ["s1", 2, 0], ["s2", 1, 2],
    ]);
    expectWin(3, game, "s2");
  });
});
