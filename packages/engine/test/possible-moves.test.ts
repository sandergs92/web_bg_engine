// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  apply, createGenerator, initializeGame, legalMoves, possibleMoves, randomInteger,
} from "../src/index.js";
import type {
  ApplyResult, Expression, GameState, JsonValue, Move, Project, Seat,
} from "../src/index.js";
import { derivedMemoForState, setDerivedMemoEnabled } from "../src/derived-memo.js";
import { expressionState } from "./expressionFixtures.js";
import { start as startRegicide } from "./regicideFixtures.js";

const ticTacToe = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/tic-tac-toe.json", import.meta.url),
  "utf8",
)) as Project;
const ticTacToeSeats: Seat[] = [
  { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
  { id: "s2", kind: "human", displayName: "Player 2", attributes: [] },
];

function shape(move: Move) {
  return { id: move.id, type: move.type, actor: move.actor, payload: move.payload };
}

/** The acceptance rules of legalMovesUsing, including prompt continuations. */
function acceptedResult(state: GameState, move: Move): ApplyResult | null {
  const pending = state.pendingDecision;
  const result = apply(state, move, { values: "rules" });
  if (pending?.continuation !== undefined) {
    return result.events[0]?.type === "decision.answered" ? result : null;
  }
  if (result.events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled")) {
    return null;
  }
  if (pending === null) return result;
  const applied = result.events.some((event) => event.type === "move.applied" || event.type === "move.replaced");
  const suspendedInWhen = result.state.pendingDecision?.continuation !== undefined && !applied;
  return applied || suspendedInWhen ? result : null;
}

function checkPosition(state: GameState): void {
  for (const seat of state.seats) {
    const expected = possibleMoves(state, seat.id)
      .filter((move) => acceptedResult(state, move) !== null)
      .map(shape);
    expect(legalMoves(state, seat.id).map(shape)).toEqual(expected);
  }
}

function randomStep(state: GameState, random: ReturnType<typeof createGenerator>): {
  state: GameState;
  random: ReturnType<typeof createGenerator>;
} | null {
  let seatId = state.pendingDecision?.seatId;
  let moves = seatId === undefined ? [] : possibleMoves(state, seatId);
  if (seatId === undefined) {
    for (const seat of state.seats) {
      moves = possibleMoves(state, seat.id);
      if (moves.length > 0) {
        seatId = seat.id;
        break;
      }
    }
  }
  if (seatId === undefined) return null;
  while (moves.length > 0) {
    const choice = randomInteger(random, 0, moves.length - 1);
    const move = moves[choice.value]!;
    const result = acceptedResult(state, move);
    random = choice.state;
    if (result === null) {
      moves.splice(choice.value, 1);
      continue;
    }
    return { state: result.state, random };
  }
  return null;
}

function checkRandomGame(state: GameState, seed: number): GameState {
  let current = state;
  let random = createGenerator(seed);
  while (current.status !== "ended") {
    checkPosition(current);
    const step = randomStep(current, random);
    if (step === null) break;
    current = step.state;
    random = step.random;
  }
  checkPosition(current);
  expect(current.status).toBe("ended");
  return current;
}

const literal = (value: JsonValue): Expression => ({ kind: "literal", value });

function failingLaterEffect(): GameState {
  const state = expressionState();
  state.project.phases = [];
  state.phasePointer = null;
  state.project.coreActions = [{
    id: "action", name: "Action", condition: literal(true), cost: literal(0), sourceId: "source",
    moves: [{ type: "custom.play", payload: {} }], budgetExempt: false, effectTemplateId: "broken",
  }];
  state.project.effectTemplates = [{
    id: "broken", name: "Broken", textPattern: "", parameters: {}, workspace: {}, sourceId: "source",
    compiled: {
      kind: "prompt", seatId: { kind: "eventActor" }, prompt: "Required", required: true, options: [],
    },
  }];
  return state;
}

describe("possibleMoves", () => {
  it.each([
    { count: 2, seed: 1 }, { count: 2, seed: 2 },
    { count: 3, seed: 1 }, { count: 3, seed: 2 },
  ])("matches legalMoves throughout seeded $count-seat Regicide games", ({ count, seed }) => {
    checkRandomGame(startRegicide(count, seed).state, seed);
  }, 20000);

  it("matches legalMoves throughout a seeded tic-tac-toe game", () => {
    const initial = initializeGame(ticTacToe, "ttt-layout", ticTacToeSeats, 7);
    checkRandomGame(initial.state, 7);
  }, 20000);

  it("reuses offered moves only in the finished-state memo", () => {
    const initial = initializeGame(ticTacToe, "ttt-layout", ticTacToeSeats, 7);
    const first = possibleMoves(initial.state, "s1");
    const memo = derivedMemoForState(initial.state);
    expect(first.length).toBeGreaterThan(0);
    expect(memo.getActions("s1")).toBeDefined();
    expect(possibleMoves(initial.state, "s1")[0]).toBe(first[0]);

    setDerivedMemoEnabled(false);
    try {
      expect(possibleMoves(initial.state, "s1")[0]).not.toBe(first[0]);
    } finally {
      setDerivedMemoEnabled(true);
    }

    const next = apply(initial.state, first[0]!).state;
    possibleMoves(next, "s2");
    expect(derivedMemoForState(next).getActions("s2")).toBeDefined();
    expect(derivedMemoForState(next).getActions("s2")).not.toBe(memo.getActions("s1"));
  });

  it("lists an action whose later required prompt has no options", () => {
    const state = failingLaterEffect();
    const offered = possibleMoves(state, "s1");
    expect(offered).toHaveLength(1);
    expect(apply(state, offered[0]!).events.some((event) => event.type === "move.rejected")).toBe(true);
    expect(legalMoves(state, "s1")).toEqual([]);
  });

  it("returns empty lists for unknown, ended, inactive, and non-runtime cases", () => {
    const state = expressionState();
    expect(possibleMoves(state, "missing")).toEqual([]);
    const option: Move = { id: "option", type: "custom", actor: "s1", payload: {} };
    state.pendingDecision = {
      id: "decision", kind: "choice", seatId: "s1", moveId: null,
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      options: [option, { ...option, id: "other", actor: "s2" }], prompt: null,
    };
    expect(possibleMoves(state, "s1").map((move) => move.id)).toEqual(["option"]);
    expect(possibleMoves(state, "s2")).toEqual([]);
    state.status = "ended";
    expect(possibleMoves(state, "s1")).toEqual([]);
    state.status = "playing";
    state.project.coreActions = [];
    state.project.phases = [];
    state.phasePointer = null;
    expect(possibleMoves(state, "s1").map((move) => move.id)).toEqual(["option"]);
    state.pendingDecision = null;
    expect(possibleMoves(state, "s1")).toEqual([]);
  });

  it("hands out offered moves that cannot be changed", () => {
    const state = startRegicide(2, 7).state;
    const move = possibleMoves(state, "s1")[0]!;
    expect(() => {
      move.payload.componentId = "changed";
    }).toThrow(TypeError);
    expect(possibleMoves(state, "s1")[0]).toEqual(move);
  });
});
