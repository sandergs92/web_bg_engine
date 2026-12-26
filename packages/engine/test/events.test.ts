import { describe, expect, it } from "vitest";

import { acceptMove, rejectMove } from "../src/events.js";
import type {
  ApplyResult,
  GameEvent,
  GameState,
  Move,
  Visibility,
} from "../src/types.js";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function makeMove(): Move {
  return {
    id: "m",
    type: "attribute.set",
    actor: "s1",
    payload: { attributeId: "score", value: 2, secret: "do-not-log" },
  };
}

function makeState(): GameState {
  return {
    project: {
      id: "p", name: "P", description: "small fixture",
      table: { width: 20, height: 20, snapGrid: null },
      rulebook: { markdown: "", version: "1", sources: [] },
      componentDefinitions: [{ id: "cd", type: "token", size: { width: 1, height: 1 }, quantity: null, states: [], attributes: [], icons: [], traits: [], keywords: [], clauses: [] }],
      zoneDefinitions: [{ id: "zd", name: "Z", type: "pool", shape: { kind: "rectangle", x: 0, y: 0, width: 20, height: 20 }, host: { kind: "table" }, perSeat: false, roleGranted: null, visibility: "public", owner: null, adjacency: [] }],
      layouts: [{ id: "l", name: "L", zones: [{ id: "z", definitionId: "zd", seatId: null, componentIds: ["token"] }], components: [{ id: "token", definitionId: "cd", zoneId: "z", position: 0, cell: null, state: null, owner: "s1", attributes: [], childZoneIds: [] }], setupScript: [] }],
      attributes: [{ id: "score", name: "Score", type: "number", defaultValue: 1 }],
      derivedValues: [], coreActions: [], standingRules: [], phases: [], effectTemplates: [], vocabulary: [],
    },
    layoutId: "l",
    seats: [{ id: "s1", kind: "human", displayName: "One", attributes: [] }, { id: "s2", kind: "bot", displayName: "Two", attributes: [] }],
    phasePointer: null,
    zones: [{ id: "z", definitionId: "zd", seatId: null, componentIds: ["token"] }],
    components: [{ id: "token", definitionId: "cd", zoneId: "z", position: 0, cell: null, state: null, owner: "s1", attributes: [], childZoneIds: [] }],
    attributes: [{ id: "score", definitionId: "score", name: "Score", type: "number", value: 1 }],
    modifiers: [{ id: "mod", sourceId: "s", ruleId: "r", scope: { kind: "all" }, duration: { kind: "event", eventType: "x" }, value: true }],
    pendingDecision: { id: "d", kind: "choice", seatId: "s1", moveId: "old", cause: { moveId: "old", clauseId: null, effectId: null, parentSequence: 4 }, options: [{ id: "option", type: "attribute.set", actor: "s1", payload: { attributeId: "score", value: 3 } }], prompt: null },
    openWindows: [{ id: "w", name: "when", timing: "when", eventSequence: 4, cause: { moveId: "old", clauseId: null, effectId: null, parentSequence: 4 }, queuedEffects: [{ id: "q", clauseId: "c", effectTemplateId: "e", optional: false, parameters: { x: 1 } }] }],
    generator: { algorithm: "mulberry32", seed: 123, state: 456 },
    sequence: { nextEventSequence: 10, nextMoveSequence: 20 },
  };
}

function event(sequence: number, visibility: Visibility = "public", viewers: string[] = [], parentSequence: number | null = null): GameEvent {
  return { sequence, actor: "s1", type: `event.${sequence}`, cause: { moveId: "resolver", clauseId: "clause", effectId: "effect", parentSequence }, payload: { nested: { sequence } }, visibility, viewers };
}

function resolution(state: GameState, events: GameEvent[]): ApplyResult {
  const next = clone(state);
  next.sequence = { nextEventSequence: state.sequence.nextEventSequence + events.length, nextMoveSequence: state.sequence.nextMoveSequence + 1 };
  return { state: next, events };
}

describe("move event envelopes", () => {
  it("orders events and remaps root, nested, and external causes", () => {
    const before = makeState();
    const res = resolution(before, [event(10), event(11, "public", [], 10), event(12, "public", [], 7)]);
    const result = acceptMove(before, makeMove(), res);
    expect(result.events.map((item) => item.sequence)).toEqual([10, 11, 12, 13]);
    expect(result.events.map((item) => item.type)).toEqual(["move.applied", "event.10", "event.11", "event.12"]);
    expect(result.events[0]).toMatchObject({ actor: "s1", cause: { moveId: "m", clauseId: null, effectId: null, parentSequence: null }, payload: { moveType: "attribute.set" }, visibility: "public", viewers: [] });
    expect(result.events[0]?.payload).toEqual({ moveType: "attribute.set" });
    expect(result.events[1]?.cause.parentSequence).toBe(10);
    expect(result.events[2]?.cause.parentSequence).toBe(11);
    expect(result.events[2]?.cause).toMatchObject({ moveId: "resolver", clauseId: "clause", effectId: "effect" });
    expect(result.events[3]?.cause.parentSequence).toBe(7);
    expect(result.state.sequence).toEqual({ nextEventSequence: 14, nextMoveSequence: 21 });
  });

  it("keeps move envelopes public without changing resolver event visibility", () => {
    const before = makeState();
    const publicResult = acceptMove(before, makeMove(), resolution(before, [event(10)]));
    expect(publicResult.events[0]).toMatchObject({ visibility: "public", viewers: [] });
    const ownerResult = acceptMove(before, makeMove(), resolution(before, [event(10, "owner-only", ["s2", "s1", "s2"]), event(11, "owner-only", ["s1", "s2"]), event(12)]));
    expect(ownerResult.events[0]).toMatchObject({ visibility: "public", viewers: [] });
    expect(ownerResult.events[1]).toMatchObject({ visibility: "owner-only", viewers: ["s2", "s1", "s2"] });
    const hiddenResult = acceptMove(before, makeMove(), resolution(before, [event(10, "owner-only", ["s1"]), event(11, "hidden-from-all")]));
    expect(hiddenResult.events[0]).toMatchObject({ visibility: "public", viewers: [] });
    expect(hiddenResult.events[2]).toMatchObject({ visibility: "hidden-from-all" });
  });

  it("rejects inconsistent resolver metadata", () => {
    const before = makeState();
    let res = resolution(before, [event(10)]);
    res.state.sequence.nextMoveSequence = 22;
    expect(() => acceptMove(before, makeMove(), res)).toThrow(/nextMoveSequence/);
    res = resolution(before, []);
    expect(() => acceptMove(before, makeMove(), res)).toThrow(/nonempty/);
    res = resolution(before, [event(11)]);
    expect(() => acceptMove(before, makeMove(), res)).toThrow(/contiguous/);
    res = resolution(before, [event(10)]);
    res.state.sequence.nextEventSequence = 12;
    expect(() => acceptMove(before, makeMove(), res)).toThrow(/nextEventSequence/);
  });

  it("rolls back every game field and logs only actor-visible rejection data", () => {
    const before = makeState();
    const result = rejectMove(before, makeMove(), "refused");
    const expected = clone(before);
    expected.sequence = { nextEventSequence: 11, nextMoveSequence: 21 };
    expect(result.state).toEqual(expected);
    expect(result.events).toEqual([{ sequence: 10, actor: "s1", type: "move.rejected", cause: { moveId: "m", clauseId: null, effectId: null, parentSequence: null }, payload: { moveType: "attribute.set", reason: "refused" }, visibility: "owner-only", viewers: ["s1"] }]);
    expect(JSON.stringify(result)).not.toContain("do-not-log");
  });

  it("preserves inputs and is deterministic with JSON-round-trippable outputs", () => {
    const before = makeState();
    const move = makeMove();
    const res = resolution(before, [event(10, "owner-only", ["s1"])]);
    const acceptedInputs = clone({ before, move, res });
    const first = acceptMove(before, move, res);
    expect(acceptMove(before, move, res)).toEqual(first);
    expect({ before, move, res }).toEqual(acceptedInputs);
    expect(JSON.parse(JSON.stringify(acceptedInputs))).toEqual(acceptedInputs);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
    expect(first.state).not.toBe(res.state);
    expect(first.events[1]).not.toBe(res.events[0]);
    const rejectedInputs = clone({ before, move });
    const rejected = rejectMove(before, move, "no");
    expect(rejectMove(before, move, "no")).toEqual(rejected);
    expect({ before, move }).toEqual(rejectedInputs);
    expect(JSON.parse(JSON.stringify(rejectedInputs))).toEqual(rejectedInputs);
    expect(JSON.parse(JSON.stringify(rejected))).toEqual(rejected);
    expect(rejected.state).not.toBe(before);
  });
});
