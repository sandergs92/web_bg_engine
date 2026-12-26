// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  apply,
  createGenerator,
  initializeGame,
  legalMoves,
  randomInteger,
  replayGame,
  viewFor,
} from "../src/index.js";
import type {
  ApplyResult,
  GameEvent,
  GameState,
  Move,
  Project,
  Seat,
} from "../src/index.js";

const project = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/tic-tac-toe.json", import.meta.url),
  "utf8",
)) as Project;
const layoutId = "ttt-layout";
const seats: Seat[] = [
  { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
  { id: "s2", kind: "open", displayName: "Player 2", attributes: [] },
];

type MoveSpec = readonly [actor: string, row: number, column: number];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function start(seed = 7): ApplyResult {
  return initializeGame(project, layoutId, seats, seed);
}

function moveAt(state: GameState, actor: string, row: number, column: number): Move {
  const move = legalMoves(state, actor).find((candidate) => {
    const cell = candidate.payload.cell as { row: number; column: number } | null;
    return cell?.row === row && cell?.column === column;
  });
  if (move === undefined) throw new Error(`No ${actor} move at ${row},${column}.`);
  return move;
}

function play(state: GameState, actor: string, row: number, column: number): ApplyResult {
  return apply(state, moveAt(state, actor, row, column));
}

function playGame(sequence: readonly MoveSpec[], seed = 7): {
  state: GameState;
  events: GameEvent[];
  moves: Move[];
} {
  const initialized = start(seed);
  let state = initialized.state;
  const events = [...initialized.events];
  const moves: Move[] = [];
  for (const [actor, row, column] of sequence) {
    const move = moveAt(state, actor, row, column);
    const result = apply(state, move);
    state = result.state;
    events.push(...result.events);
    moves.push(move);
  }
  return { state, events, moves };
}

function gameData(state: GameState): unknown {
  return {
    project: state.project,
    layoutId: state.layoutId,
    seats: state.seats,
    phasePointer: state.phasePointer,
    phaseRequest: state.phaseRequest,
    zones: state.zones,
    components: state.components,
    attributes: state.attributes,
    modifiers: state.modifiers,
    pendingDecision: state.pendingDecision,
    openWindows: state.openWindows,
    generator: state.generator,
    turn: state.turn,
    status: state.status,
    scores: state.scores,
    ranking: state.ranking,
    ranks: state.ranks,
    results: state.results,
    endReason: state.endReason,
  };
}

function expectWin(game: ReturnType<typeof playGame>, winner: "s1" | "s2"): void {
  const loser = winner === "s1" ? "s2" : "s1";
  expect(game.state.status).toBe("ended");
  expect(game.state.phasePointer).toBe("end");
  expect(game.state.endReason).toBe("Game over");
  expect(viewFor(game.state, "s1").derivedValues?.winner).toBe(winner);
  expect(viewFor(game.state, "s2").derivedValues?.winner).toBe(winner);
  expect(game.state.ranking).toEqual([winner, loser]);
  expect(game.state.ranks).toEqual({ [winner]: 1, [loser]: 2 });
  expect(game.state.results).toEqual({ [winner]: "win", [loser]: "loss" });
  expect(game.events.at(-1)?.type).toBe("game.ended");
}

const s1Wins: Record<string, MoveSpec[]> = {
  row: [
    ["s1", 0, 0], ["s2", 1, 0], ["s1", 0, 1], ["s2", 1, 1], ["s1", 0, 2],
  ],
  column: [
    ["s1", 0, 0], ["s2", 0, 1], ["s1", 1, 0], ["s2", 1, 1], ["s1", 2, 0],
  ],
  diagonal: [
    ["s1", 0, 0], ["s2", 0, 1], ["s1", 1, 1], ["s2", 0, 2], ["s1", 2, 2],
  ],
};

const draw: MoveSpec[] = [
  ["s1", 0, 0], ["s2", 0, 1], ["s1", 0, 2], ["s2", 1, 1], ["s1", 1, 0],
  ["s2", 1, 2], ["s1", 2, 1], ["s2", 2, 0], ["s1", 2, 2],
];

describe("tic-tac-toe project JSON", () => {
  it("alternates seats and offers empty cells only to the active seat", () => {
    const initial = start();
    expect(legalMoves(initial.state, "s1")).toHaveLength(9);
    expect(legalMoves(initial.state, "s2")).toEqual([]);
    expect(viewFor(initial.state, "s1").derivedValues).toMatchObject({
      winner: null,
      boardFull: false,
      winningLines: [],
    });
    expect(viewFor(initial.state, "s1").derivedValues?.lines).toHaveLength(8);

    const first = play(initial.state, "s1", 0, 0);
    expect(legalMoves(first.state, "s1")).toEqual([]);
    expect(legalMoves(first.state, "s2")).toHaveLength(8);
    expect(legalMoves(first.state, "s2").some((move) =>
      JSON.stringify(move.payload.cell) === JSON.stringify({ row: 0, column: 0 })
    )).toBe(false);

    const second = play(first.state, "s2", 1, 0);
    expect(legalMoves(second.state, "s1")).toHaveLength(7);
    expect(legalMoves(second.state, "s2")).toEqual([]);
  });

  it("refuses an occupied cell and the wrong seat without changing game data", () => {
    const initial = start();
    const before = clone(initial.state);
    const wrongSeat = { ...moveAt(initial.state, "s1", 0, 0), id: "wrong-seat", actor: "s2" };
    const refusedSeat = apply(initial.state, wrongSeat);
    expect(refusedSeat.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(gameData(refusedSeat.state)).toEqual(gameData(initial.state));
    expect(initial.state).toEqual(before);

    const first = play(initial.state, "s1", 0, 0);
    const offered = legalMoves(first.state, "s2")[0]!;
    const occupied = {
      ...offered,
      id: "occupied-cell",
      payload: { ...offered.payload, cell: { row: 0, column: 0 } },
    };
    const beforeOccupied = clone(first.state);
    const refusedCell = apply(first.state, occupied);
    expect(refusedCell.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(gameData(refusedCell.state)).toEqual(gameData(first.state));
    expect(first.state).toEqual(beforeOccupied);
  });

  for (const [name, sequence] of Object.entries(s1Wins)) {
    it(`s1 wins with a ${name} and replays exactly`, () => {
      const game = playGame(sequence);
      expectWin(game, "s1");
      expect(viewFor(game.state, "s1").derivedValues?.winningLines).toHaveLength(1);
      expect(replayGame(project, layoutId, seats, 7, game.moves, game.events)).toEqual({
        state: game.state,
        events: game.events,
      });
    });
  }

  it("s2 wins once with the same outcome and replay guarantees", () => {
    const game = playGame([
      ["s1", 0, 0], ["s2", 1, 0], ["s1", 0, 1],
      ["s2", 1, 1], ["s1", 2, 0], ["s2", 1, 2],
    ]);
    expectWin(game, "s2");
    expect(replayGame(project, layoutId, seats, 7, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });

  it("ends a full board without a line as a draw and replays exactly", () => {
    const game = playGame(draw);
    expect(game.state.status).toBe("ended");
    expect(game.state.phasePointer).toBe("end");
    expect(game.state.endReason).toBe("Game over");
    expect(viewFor(game.state, "s1").derivedValues).toMatchObject({
      winner: null,
      boardFull: true,
      winningLines: [],
    });
    expect(game.state.ranking).toEqual(["s1", "s2"]);
    expect(game.state.ranks).toEqual({ s1: 1, s2: 1 });
    expect(game.state.results).toEqual({ s1: "draw", s2: "draw" });
    expect(replayGame(project, layoutId, seats, 7, game.moves, game.events)).toEqual({
      state: game.state,
      events: game.events,
    });
  });

  it("ends all 20 seeded random games", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      let state = start(seed).state;
      let random = createGenerator(seed);
      for (let ply = 0; ply < 12 && state.status !== "ended"; ply += 1) {
        const moves = [...legalMoves(state, "s1"), ...legalMoves(state, "s2")];
        expect(moves.length).toBeGreaterThan(0);
        const choice = randomInteger(random, 0, moves.length - 1);
        random = choice.state;
        const result = apply(state, moves[choice.value]!);
        expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
        state = result.state;
      }
      expect(state.status).toBe("ended");
      expect(legalMoves(state, "s1")).toEqual([]);
      expect(legalMoves(state, "s2")).toEqual([]);
    }
  });

  it("rejects every move after the end", () => {
    const game = playGame(s1Wins.row!);
    const afterEnd = apply(game.state, { ...game.moves[0]!, id: "after-end" });
    expect(afterEnd.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(afterEnd.events[0]?.payload.reason).toBe("Game has ended.");
    expect(gameData(afterEnd.state)).toEqual(gameData(game.state));
    expect(legalMoves(afterEnd.state, "s1")).toEqual([]);
    expect(legalMoves(afterEnd.state, "s2")).toEqual([]);
  });
});
