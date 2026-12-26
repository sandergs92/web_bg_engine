// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apply, createGenerator, initializeGame, legalMoves } from "../src/index.js";
import type { GameState, Move, Project, Seat } from "../src/index.js";
import { chooseByRollout, playByRollout } from "./rolloutPlayer.js";

const project = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/tic-tac-toe.json", import.meta.url),
  "utf8",
)) as Project;
const seats: Seat[] = [
  { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
  { id: "s2", kind: "human", displayName: "Player 2", attributes: [] },
];
const options = { rollouts: 30, depth: 9 };
type Cell = { row: number; column: number };

function start() {
  return initializeGame(project, "ttt-layout", seats, 7);
}

function moveAt(state: GameState, actor: string, row: number, column: number): Move {
  const move = legalMoves(state, actor).find((candidate) => {
    const cell = candidate.payload.cell as Cell | null;
    return cell?.row === row && cell.column === column;
  });
  if (move === undefined) throw new Error(`No ${actor} move at ${row},${column}.`);
  return move;
}

function position(sequence: ReadonlyArray<readonly [string, number, number]>): GameState {
  let state = start().state;
  for (const [actor, row, column] of sequence) {
    state = apply(state, moveAt(state, actor, row, column)).state;
  }
  return state;
}

function cell(move: Move): Cell | null {
  return move.payload.cell as Cell | null;
}

// The expected cell is the last one offered, so taking the first move fails here.
describe("general rollout player", () => {
  it("takes a win that is one move away", () => {
    const state = position([
      ["s1", 0, 0], ["s2", 0, 1], ["s1", 1, 1], ["s2", 0, 2],
    ]);
    const choice = chooseByRollout(state, createGenerator(7), options);
    expect(cell(choice.move)).toEqual({ row: 2, column: 2 });
  });

  it("blocks the opponent's win that is one move away", () => {
    const state = position([
      ["s1", 0, 0], ["s2", 0, 2], ["s1", 2, 1], ["s2", 1, 2],
    ]);
    const choice = chooseByRollout(state, createGenerator(7), options);
    expect(cell(choice.move)).toEqual({ row: 2, column: 2 });
  });

  it("replays the same game from the same seed", () => {
    const quickOptions = { rollouts: 5, depth: 4 };
    const first = playByRollout(start(), 7, quickOptions);
    const second = playByRollout(start(), 7, quickOptions);
    expect(first.state.status).toBe("ended");
    expect(second.moves).toEqual(first.moves);
    expect(second.state).toEqual(first.state);
    expect(second.events).toEqual(first.events);
    const others = [1, 2, 3, 4].map((seed) => playByRollout(start(), seed, quickOptions).moves);
    expect(others.some((moves) => JSON.stringify(moves) !== JSON.stringify(first.moves))).toBe(true);
  }, 5000);
});
