// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apply, initializeGame, legalMoves } from "../src/index.js";
import type { ApplyResult, GameEvent, GameState, Move, Project, Seat } from "../src/index.js";

type PinnedGame = { seats: number; seed: number; moves: Move[] };
type MoveSpec = readonly [actor: string, row: number, column: number];

const regicideProject = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/regicide.json", import.meta.url), "utf8",
)) as Project;
const ticTacToeProject = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/tic-tac-toe.json", import.meta.url), "utf8",
)) as Project;
const pinned = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("./fixtures/regicide-games.json", import.meta.url), "utf8",
)) as { win2: PinnedGame };

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function deepFreeze<T>(value: T): T {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function seats(count: number): Seat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`, kind: "human", displayName: `Player ${index + 1}`, attributes: [],
  }));
}

function freezeResult(result: ApplyResult): void {
  deepFreeze(result.state.project);
  deepFreeze(result.state);
  for (const event of result.events) deepFreeze(event);
}

function play(
  initial: ApplyResult,
  moveFor: (state: GameState, index: number) => Move,
  count: number,
  freeze: boolean,
): { state: GameState; events: GameEvent[] } {
  let state = initial.state;
  const events = [...initial.events];
  if (freeze) freezeResult(initial);
  for (let index = 0; index < count; index += 1) {
    const result = apply(state, moveFor(state, index));
    expect(result.events.some((event) =>
      event.type === "move.rejected" || event.type === "move.cancelled")).toBe(false);
    state = result.state;
    events.push(...result.events);
    if (freeze) freezeResult(result);
  }
  return { state, events };
}

function ticTacToeMove(state: GameState, [actor, row, column]: MoveSpec): Move {
  const move = legalMoves(state, actor).find((candidate) => {
    const cell = candidate.payload.cell as { row: number; column: number } | null;
    return cell?.row === row && cell?.column === column;
  });
  if (move === undefined) throw new Error(`No ${actor} move at ${row},${column}.`);
  return move;
}

const draw: MoveSpec[] = [
  ["s1", 0, 0], ["s2", 0, 1], ["s1", 0, 2], ["s2", 1, 1], ["s1", 1, 0],
  ["s2", 1, 2], ["s1", 2, 1], ["s2", 2, 0], ["s1", 2, 2],
];

describe("immutable returned data", () => {
  it("replays pinned Regicide with frozen projects, states, and events", () => {
    const game = pinned.win2;
    const initial = () => initializeGame(
      clone(regicideProject), "regicide-layout", seats(game.seats), game.seed,
    );
    const moveFor = (_state: GameState, index: number): Move => game.moves[index]!;
    const baseline = play(initial(), moveFor, game.moves.length, false);
    const frozen = play(initial(), moveFor, game.moves.length, true);
    expect(frozen.state.status).toBe("ended");
    expect(frozen).toEqual(baseline);
  }, 60_000);

  it("replays a full tic-tac-toe game with frozen projects, states, and events", () => {
    const initial = () => initializeGame(clone(ticTacToeProject), "ttt-layout", seats(2), 7);
    const moveFor = (state: GameState, index: number): Move => ticTacToeMove(state, draw[index]!);
    const baseline = play(initial(), moveFor, draw.length, false);
    const frozen = play(initial(), moveFor, draw.length, true);
    expect(frozen.state.status).toBe("ended");
    expect(frozen).toEqual(baseline);
  }, 60_000);

  it("does not retain the caller's move payload in recorded events", () => {
    const initial = initializeGame(clone(regicideProject), "regicide-layout", seats(2), 4);
    const move = clone(pinned.win2.moves[0]!);
    const result = apply(initial.state, move);
    const events = clone(result.events);
    move.payload.componentId = "changed-after-apply";
    expect(result.events).toEqual(events);
  });
});
