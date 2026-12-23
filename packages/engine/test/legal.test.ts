import { describe, expect, it } from "vitest";

import { legalMoves } from "../src/index.js";
import type { GameState, JsonValue, Move } from "../src/types.js";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function setMove(
  id: string,
  value: JsonValue,
  actor = "s1",
  attributeId = "game-score",
): Move {
  return {
    id,
    type: "attribute.set",
    actor,
    payload: { holder: { kind: "game" }, attributeId, value },
  };
}

function transferMove(id: string, amount: number): Move {
  return {
    id,
    type: "attribute.transfer",
    actor: "s1",
    payload: {
      fromHolder: { kind: "game" },
      fromAttributeId: "game-score",
      toHolder: { kind: "seat", seatId: "s1" },
      toAttributeId: "seat-score",
      amount,
    },
  };
}

function makeState(): GameState {
  const seat = (id: string, value: number) => ({
    id,
    kind: "human" as const,
    displayName: id,
    attributes: [
      {
        id: "seat-score",
        definitionId: "points",
        name: "Score",
        type: "number" as const,
        value,
      },
    ],
  });
  return {
    project: {
      id: "p",
      name: "P",
      description: "legal option fixture",
      table: { width: 10, height: 10, snapGrid: null },
      rulebook: { markdown: "", version: "1", sources: [] },
      componentDefinitions: [],
      zoneDefinitions: [],
      layouts: [],
      attributes: [
        { id: "points", name: "Points", type: "number", defaultValue: 0 },
      ],
      derivedValues: [],
      coreActions: [],
      standingRules: [],
      phases: [],
      effectTemplates: [],
      vocabulary: [],
    },
    layoutId: "layout",
    seats: [seat("s1", 2), seat("s2", 4)],
    phasePointer: null,
    zones: [],
    components: [],
    attributes: [
      {
        id: "game-score",
        definitionId: "points",
        name: "Score",
        type: "number",
        value: 5,
      },
    ],
    modifiers: [],
    pendingDecision: {
      id: "prompt",
      kind: "prompt",
      seatId: "s1",
      moveId: null,
      cause: {
        moveId: null,
        clauseId: null,
        effectId: null,
        parentSequence: null,
      },
      options: [
        // Setting the balance to zero first proves options use the original state.
        setMove("set-ok", 0),
        transferMove("transfer-ok", 2),
        setMove("unsafe", Number.MAX_SAFE_INTEGER + 1),
        transferMove("insufficient", 6),
        setMove("wrong-actor", 1, "s2"),
        setMove("illegal-target", 1, "s1", "missing"),
        { id: "malformed", type: "attribute.set", actor: "s1", payload: {} },
        { id: "unknown-type", type: "not.real", actor: "s1", payload: {} },
      ],
      prompt: "Choose an option",
    },
    openWindows: [],
    generator: { algorithm: "mulberry32", seed: 1, state: 1 },
    sequence: { nextEventSequence: 1, nextMoveSequence: 1 },
  };
}

describe("legalMoves", () => {
  it("returns only valid options for the prompted seat, independently", () => {
    const state = makeState();
    const before = clone(state);

    expect(legalMoves(state, "s1").map((move) => move.id)).toEqual([
      "set-ok",
      "transfer-ok",
    ]);
    expect(state).toEqual(before);
  });

  it("returns no moves for another seat, an unknown seat, or no prompt", () => {
    const state = makeState();
    expect(legalMoves(state, "s2")).toEqual([]);
    expect(legalMoves(state, "missing")).toEqual([]);
    state.pendingDecision = null;
    expect(legalMoves(state, "s1")).toEqual([]);
  });

  it("deep-clones results and is deterministic, JSON-safe, and input-pure", () => {
    const state = makeState();
    const before = clone(state);
    const first = legalMoves(state, "s1");
    const second = legalMoves(state, "s1");

    expect(second).toEqual(first);
    expect(clone(first)).toEqual(first);
    expect(state).toEqual(before);
    const original = state.pendingDecision!.options[0]!;
    expect(first[0]).not.toBe(original);
    expect(first[0]!.payload).not.toBe(original.payload);
    expect(first[0]!.payload.holder).not.toBe(original.payload.holder);
    (first[0]!.payload.holder as { kind: string }).kind = "changed";
    first[0]!.payload.value = 99;
    expect(state).toEqual(before);
  });
});
