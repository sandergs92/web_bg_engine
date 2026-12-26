import { describe, expect, it } from "vitest";
import { apply } from "../src/apply.js";
import { replayMoves } from "../src/replay.js";
import { countIteration, createRun, performMove } from "../src/runtime.js";
import { resolveZoneMove } from "../src/zones.js";
import { runMove, usesRuleRuntime } from "../src/transaction.js";
import type { GameEvent, GameState, JsonValue, Move } from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function state(withDerived = true): GameState {
  const result = expressionState();
  delete result.project.scoring;
  result.project.phases = [];
  result.phasePointer = null;
  if (withDerived) {
    result.project.derivedValues.push({
      id: "d", name: "D", formula: { kind: "literal", value: 1 }, sourceId: "source",
    });
  }
  return result;
}

function set(value: JsonValue = 3, id = "set"): Move {
  return {
    id, type: "attribute.set", actor: "s1",
    payload: { holder: { kind: "game" }, attributeId: "game-round", value },
  };
}

function card(id: string, actor: string, toZoneId: string): Move {
  return { id, type: "component.move", actor, payload: { componentId: "card", toZoneId, position: null, cell: null } };
}

function otherHand(): GameState {
  const result = state();
  const table = result.zones.find((zone) => zone.id === "zone")!;
  const hand = result.zones.find((zone) => zone.id === "hand::s2")!;
  table.componentIds = table.componentIds.filter((id) => id !== "card");
  hand.componentIds = ["card"];
  result.components.find((component) => component.id === "card")!.zoneId = hand.id;
  return result;
}

const cause = { moveId: "run", clauseId: null, effectId: null, parentSequence: null };

describe("rule runtime core", () => {
  it("matches legacy events, mirrors turnEvents, and is pure and deterministic", () => {
    const legacy = state(false);
    const runtime = state();
    const before = clone(runtime);
    const move = set();
    const oldResult = apply(legacy, move);
    const result = apply(runtime, move);
    expect(usesRuleRuntime(legacy.project)).toBe(false);
    expect(usesRuleRuntime(runtime.project)).toBe(true);
    expect(result.events.map((event) => event.type)).toEqual([
      "window.opened", "window.closed", "move.applied", "attribute.changed", "window.opened", "window.closed",
    ]);
    expect(result.events.filter((event) => !event.type.startsWith("window.")).map((event) => ({
      type: event.type, payload: event.payload,
    }))).toEqual(oldResult.events.map((event) => ({ type: event.type, payload: event.payload })));
    expect(result.state.turnEvents).toEqual(result.events);
    expect(result.state.turnEvents?.[0]).not.toBe(result.events[0]);
    expect(runtime).toEqual(before);
    expect(apply(runtime, move)).toEqual(result);
  });

  it("keeps contiguous sequences and advances moves once", () => {
    let current = state();
    const sequences: number[] = [];
    for (const [index, value] of [3, 4].entries()) {
      const result = apply(current, set(value, `set-${index}`));
      sequences.push(...result.events.map((event) => event.sequence));
      expect(result.state.sequence.nextMoveSequence).toBe(index + 2);
      current = result.state;
    }
    expect(sequences).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
    expect(current.sequence).toEqual({ nextEventSequence: 13, nextMoveSequence: 3 });
    expect(current.turnEvents?.map((event) => event.sequence)).toEqual(sequences);
  });

  it("rolls back rejections and rejects unknown types", () => {
    const before = state();
    const snapshot = clone(before);
    const result = apply(before, set(1.5, "unsafe"));
    const expected = clone(snapshot);
    expected.sequence = { nextEventSequence: 2, nextMoveSequence: 2 };
    expected.turnEvents = [clone(result.events[0]!)];
    expect(result.events[0]?.payload.reason).toBe("safe integer");
    expect(result.state).toEqual(expected);
    expect(before).toEqual(snapshot);
    const unknown = runMove(before, { ...set(3, "unknown"), type: "not.real" });
    expect(unknown.events[0]?.payload.reason).toBe("Unsupported move type.");
    expect(unknown.state.sequence.nextMoveSequence).toBe(2);
    expect(unknown.state.turnEvents).toEqual(unknown.events);
  });

  it("replays accepted and rejected moves exactly", () => {
    const initial = state();
    const moves = [set(3, "first"), set(1.5, "unsafe"), card("card", "s1", "hand::s1")];
    let current = initial;
    const events: GameEvent[] = [];
    for (const move of moves) {
      const result = apply(current, move);
      current = result.state;
      events.push(...result.events);
    }
    const replayed = replayMoves(initial, moves, events);
    expect(replayed.events.map((event) => event.type)).toEqual([
      "window.opened", "window.closed", "move.applied", "attribute.changed", "window.opened", "window.closed",
      "move.rejected",
      "window.opened", "window.closed", "move.applied", "component.moved", "window.opened", "window.closed",
    ]);
    expect(replayed.state).toEqual(current);
    expect(replayed.state.turnEvents).toEqual(events);
    expect(replayed.state.turnEvents?.[2]).not.toBe(replayed.events[2]);
  });

  it("uses public move envelopes for owner-only and hidden moves", () => {
    const owner = apply(state(), card("owner", "s1", "hand::s1"));
    expect(owner.events.find((event) => event.type === "move.applied"))
      .toMatchObject({ visibility: "public", viewers: [] });
    const hiddenState = state();
    hiddenState.project.zoneDefinitions.find((zone) => zone.id === "zone-def")!.visibility = "hidden-from-all";
    const hidden = apply(hiddenState, card("hidden", "s1", "hand::s1"));
    expect(hidden.events.find((event) => event.type === "move.applied"))
      .toMatchObject({ visibility: "public", viewers: [] });
    expect(hidden.events.find((event) => event.type === "component.moved"))
      .toMatchObject({ visibility: "owner-only", viewers: ["s1"] });
  });

  it("allows rules authority to leave another seat's hand", () => {
    const before = otherHand();
    expect(() => resolveZoneMove(before, card("player", "s1", "zone"))).toThrow(/hand/);
    for (const actor of ["", "unknown-seat"]) {
      const move = card("rules", actor, "zone");
      const run = createRun("move", before, move, []);
      const events = performMove(run, move, { authority: "rules", actor: null, cause });
      expect(events[0]?.actor).toBeNull();
      expect(run.state.components.find((component) => component.id === "card")?.zoneId).toBe("zone");
      expect(run.state.sequence.nextMoveSequence).toBe(before.sequence.nextMoveSequence);
      expect(run.state.turnEvents).toEqual(run.events);
    }
  });

  it("rejects ended games in both paths and enforces the iteration cap", () => {
    for (const withDerived of [false, true]) {
      const ended = state(withDerived);
      ended.status = "ended";
      const result = apply(ended, set());
      expect(result.events[0]?.payload.reason).toBe("Game has ended.");
      expect(result.state.sequence.nextMoveSequence).toBe(2);
      if (withDerived) expect(result.state.turnEvents).toEqual(result.events);
    }
    const current = state();
    current.project.ruleConfig = { maxAutomaticIterations: 2 };
    const run = createRun("move", current, null, []);
    countIteration(run);
    countIteration(run);
    expect(() => countIteration(run)).toThrow(/iteration cap/);
    expect(run.iterations).toBe(3);
  });
});
