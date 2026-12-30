// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { apply, viewFor, initializeGame, legalMoves } from "../src/index.js";
import type { ApplyResult, GameState, Move, Project, Seat } from "../src/index.js";
import { setDerivedMemoEnabled } from "../src/derived-memo.js";
import { setComponentIndexEnabled } from "../src/component-index.js";
import { setExpressionCacheEnabled } from "../src/expression-cache.js";
import { expressionState } from "./expressionFixtures.js";
import { layoutId, project, seats as regicideSeats, start } from "./regicideFixtures.js";

type PinnedGame = { seats: number; seed: number; moves: Move[] };
type MoveSpec = readonly [actor: string, row: number, column: number];

const pinned = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("./fixtures/regicide-games.json", import.meta.url), "utf8",
)) as { win2: PinnedGame };
const ticTacToeProject = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/tic-tac-toe.json", import.meta.url),
  "utf8",
)) as Project;
const ticTacToeSeats: Seat[] = [
  { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
  { id: "s2", kind: "open", displayName: "Player 2", attributes: [] },
];
const draw: MoveSpec[] = [
  ["s1", 0, 0], ["s2", 0, 1], ["s1", 0, 2], ["s2", 1, 1], ["s1", 1, 0],
  ["s2", 1, 2], ["s1", 2, 1], ["s2", 2, 0], ["s1", 2, 2],
];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function playMoves(initial: ApplyResult, moves: readonly Move[], copy: boolean): ApplyResult {
  let state = initial.state;
  const events = [...initial.events];
  for (const move of moves) {
    const result = apply(copy ? clone(state) : state, move);
    const refused = result.events.find((event) => event.type === "move.rejected");
    if (refused !== undefined) throw new Error(`Refused: ${JSON.stringify(refused.payload)}`);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

function ticTacToeMoves(): Move[] {
  let state = initializeGame(ticTacToeProject, "ttt-layout", ticTacToeSeats, 7).state;
  const moves: Move[] = [];
  for (const [actor, row, column] of draw) {
    const move = legalMoves(state, actor).find((candidate) => {
      const cell = candidate.payload.cell as { row: number; column: number } | null;
      return cell?.row === row && cell?.column === column;
    });
    if (move === undefined) throw new Error(`No ${actor} move at ${row},${column}.`);
    moves.push(move);
    state = apply(state, move).state;
  }
  return moves;
}

function eventCountState(): GameState {
  const state = clone(expressionState());
  state.project.phases = [];
  state.phasePointer = null;
  delete state.project.scoring;
  state.project.derivedValues = [{
    id: "event-count", name: "Event count", sourceId: "source",
    formula: { kind: "add", args: [
      { kind: "eventCount", eventType: "attribute.changed" },
      { kind: "eventCount", eventType: "derived.changed" },
    ] },
  }];
  state.turnEvents = [];
  return state;
}

describe("derived snapshot cache", () => {
  it("matches a pinned Regicide win with and without JSON state copies", () => {
    const initial = start(pinned.win2.seats, pinned.win2.seed);
    const normal = playMoves(initial, pinned.win2.moves, false);
    const copied = playMoves(initial, pinned.win2.moves, true);
    expect(copied).toEqual(normal);
  }, 60_000);

  it("matches a pinned Regicide win with the named-value memo disabled", () => {
    const initial = start(pinned.win2.seats, pinned.win2.seed);
    const expected = playMoves(initial, pinned.win2.moves, false);
    setDerivedMemoEnabled(false);
    try {
      expect(playMoves(initial, pinned.win2.moves, false)).toEqual(expected);
    } finally {
      setDerivedMemoEnabled(true);
    }
  });

  it("matches a tic-tac-toe game with and without JSON state copies", () => {
    const initial = initializeGame(ticTacToeProject, "ttt-layout", ticTacToeSeats, 7);
    const moves = ticTacToeMoves();
    const normal = playMoves(initial, moves, false);
    const copied = playMoves(initial, moves, true);
    expect(copied).toEqual(normal);
  }, 60_000);

  it("matches a pinned tic-tac-toe game with performance caches disabled", () => {
    const initial = initializeGame(ticTacToeProject, "ttt-layout", ticTacToeSeats, 7);
    const moves = ticTacToeMoves();
    const expected = playMoves(initial, moves, false);
    setDerivedMemoEnabled(false);
    setComponentIndexEnabled(false);
    setExpressionCacheEnabled(false);
    try {
      expect(JSON.stringify(playMoves(initial, moves, false))).toBe(JSON.stringify(expected));
    } finally {
      setDerivedMemoEnabled(true);
      setComponentIndexEnabled(true);
      setExpressionCacheEnabled(true);
    }
  });

  it("does not cache values changed by derived.changed events", () => {
    const moves: Move[] = [3, 4].map((value) => ({
      id: `set-${value}`, type: "attribute.set", actor: "s1",
      payload: { holder: { kind: "game" }, attributeId: "game-round", value },
    }));
    const initial: ApplyResult = { state: eventCountState(), events: [] };
    const normal = playMoves(initial, moves, false);
    const copied = playMoves(initial, moves, true);
    expect(copied).toEqual(normal);
  });

  it("recalculates a value that reads an event count through another value", () => {
    const state = eventCountState();
    state.project.derivedValues.push({
      id: "nested", name: "Nested", sourceId: "source",
      formula: { kind: "derived", derivedValueId: "event-count" },
    });
    const move: Move = {
      id: "set-3", type: "attribute.set", actor: "s1",
      payload: { holder: { kind: "game" }, attributeId: "game-round", value: 3 },
    };
    const next = apply(state, move).state;
    const values = viewFor(next, "s1").derivedValues ?? {};
    expect(values["event-count"]).toBe(3);
    expect(values.nested).toBe(3);
    expect(values).toEqual(viewFor(clone(next), "s1").derivedValues);
  });

  it("reuses only initializeGame's own project snapshots", () => {
    const first = start(2, 7);
    const second = initializeGame(first.state.project, layoutId, regicideSeats(2), 7);
    expect(second.state.project).toBe(first.state.project);
    expect(second).toEqual(first);
    expect(() => initializeGame(first.state.project, "missing", regicideSeats(2), 7))
      .toThrow(/unknown layout/i);

    const badSeats = regicideSeats(2);
    badSeats[0]!.attributes.push({
      id: "note", definitionId: "note", name: "Note", type: "json",
      value: { bad: undefined } as never,
    });
    expect(() => initializeGame(first.state.project, layoutId, badSeats, 7)).toThrow(/JSON/);
    expect(() => initializeGame(project, layoutId, badSeats, 7)).toThrow(/JSON/);

    const caller = clone(project);
    const third = initializeGame(caller, layoutId, regicideSeats(2), 7);
    expect(third.state.project).not.toBe(caller);
    const invalid = clone(caller);
    invalid.layouts[0]!.zones[0]!.definitionId = "missing";
    expect(() => initializeGame(invalid, layoutId, regicideSeats(2), 7))
      .toThrow(/unknown zone definition/i);
  });
});
