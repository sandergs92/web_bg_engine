import { describe, expect, it } from "vitest";

import { cloneState } from "../src/state-clone.js";
import type { GameState } from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

function suspended(): GameState {
  const state = expressionState();
  const originalState = { ...expressionState(), project: state.project };
  state.pendingDecision = {
    id: "decision:1", kind: "prompt", seatId: "s1", moveId: null,
    cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
    options: [{ id: "a", type: "a", actor: "s1", payload: { list: [1] } }], prompt: "Choose",
    continuation: { stage: "settle", originalState, move: null, entries: [], emittedCount: 1 },
  };
  return state;
}

describe("cloneState", () => {
  it("copies everything that changes and shares only the project", () => {
    for (const state of [expressionState(), suspended()]) {
      const copy = cloneState(state);
      expect(copy).toEqual(state);
      expect(copy.project).toBe(state.project);
      for (const key of ["zones", "components", "attributes", "seats", "modifiers", "sequence", "generator"] as const) {
        expect(copy[key]).not.toBe(state[key]);
      }
      expect(copy.components[0]!.attributes).not.toBe(state.components[0]!.attributes);
      expect(JSON.parse(JSON.stringify(copy))).toEqual(JSON.parse(JSON.stringify(state)));
    }
  });

  it("copies a pending decision and the state it would resume from", () => {
    const state = suspended();
    const copy = cloneState(state);
    const before = state.pendingDecision!.continuation!.originalState;
    const after = copy.pendingDecision!.continuation!.originalState;
    expect(after).not.toBe(before);
    expect(after.zones).not.toBe(before.zones);
    expect(after.project).toBe(state.project);
    copy.pendingDecision!.options[0]!.payload.list = [2];
    expect(state.pendingDecision!.options[0]!.payload.list).toEqual([1]);
  });
});
