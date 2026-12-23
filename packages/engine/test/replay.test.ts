import { describe, expect, it } from "vitest";

import {
  apply,
  initializeGame,
  replayGame,
  replayMoves,
} from "../src/index.js";
import type {
  ApplyResult,
  ComponentInstance,
  GameEvent,
  GameState,
  Move,
  Project,
  Seat,
  ZoneDefinition,
} from "../src/types.js";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function zone(id: string, type: ZoneDefinition["type"]): ZoneDefinition {
  return { id, name: id, type, shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 }, host: { kind: "table" }, perSeat: false, roleGranted: null, visibility: "public", owner: null, adjacency: [] };
}

function component(id: string, zoneId: string, position: number): ComponentInstance {
  return { id, definitionId: "token", zoneId, position, cell: null, state: null, owner: null, attributes: [], childZoneIds: [] };
}

function fixture(): { project: Project; seats: Seat[]; moves: Move[] } {
  const project: Project = {
    id: "p", name: "P", description: "replay fixture",
    table: { width: 10, height: 10, snapGrid: null },
    rulebook: { markdown: "", version: "1", sources: [] },
    componentDefinitions: [{ id: "token", type: "token", size: { width: 1, height: 1 }, quantity: null, states: [], attributes: [], icons: [], traits: [], keywords: [], clauses: [] }],
    zoneDefinitions: [zone("deck", "stack"), zone("target", "pool")],
    layouts: [{ id: "l", name: "L", zones: [
      { id: "deck", definitionId: "deck", seatId: null, componentIds: ["a", "b"] },
      { id: "target", definitionId: "target", seatId: null, componentIds: [] },
    ], components: [component("a", "deck", 0), component("b", "deck", 1)], setupScript: [] }],
    attributes: [{ id: "score", name: "Score", type: "number", defaultValue: 1 }],
    derivedValues: [], coreActions: [], standingRules: [], phases: [], effectTemplates: [], vocabulary: [],
  };
  const seats: Seat[] = [{ id: "s1", kind: "human", displayName: "One", attributes: [] }];
  const moves: Move[] = [
    { id: "shuffle", type: "zone.shuffle", actor: "s1", payload: { zoneId: "deck" } },
    { id: "set", type: "attribute.set", actor: "s1", payload: { holder: { kind: "game" }, attributeId: "score", value: 2 } },
    { id: "move", type: "component.move", actor: "s1", payload: { componentId: "a", toZoneId: "target", position: null, cell: null } },
    { id: "unsafe", type: "attribute.set", actor: "s1", payload: { holder: { kind: "game" }, attributeId: "score", value: 1.5 } },
  ];
  return { project, seats, moves };
}

function direct(initial: GameState, moves: readonly Move[]): ApplyResult {
  let state = initial;
  const events: GameEvent[] = [];
  for (const move of moves) {
    const result = apply(state, move);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

function directGame(f: ReturnType<typeof fixture>): ApplyResult {
  const initialized = initializeGame(f.project, "l", f.seats, 7);
  const result = direct(initialized.state, f.moves);
  return { state: result.state, events: [...initialized.events, ...result.events] };
}

function reverseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reverseKeys);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reverseKeys(item)]));
  }
  return value;
}

function replayError(run: () => unknown): string {
  try { run(); } catch (error) { return String(error); }
  return "did not throw";
}

describe("deterministic replay", () => {
  it("matches direct apply and collects accepted and rejected events", () => {
    const f = fixture();
    const inputs = clone(f);
    const initial = initializeGame(f.project, "l", f.seats, 7).state;
    expect(replayMoves(initial, f.moves)).toEqual(direct(initial, f.moves));
    const result = replayGame(f.project, "l", f.seats, 7, f.moves);
    expect(result).toEqual(directGame(f));
    expect(result.events[0]?.type).toBe("game.initialized");
    expect(result.events.map((event) => event.type)).toEqual(expect.arrayContaining(["zone.shuffled", "attribute.changed", "component.moved", "move.rejected"]));
    expect(result.events.filter((event) => event.type === "move.rejected")).toHaveLength(1);
    expect(f).toEqual(inputs);
    expect(clone(result)).toEqual(result);
  });

  it("accepts exact expected streams independent of object key order", () => {
    const f = fixture();
    const initial = initializeGame(f.project, "l", f.seats, 7).state;
    const expected = direct(initial, f.moves).events;
    expect(() => replayMoves(initial, f.moves, reverseKeys(expected) as GameEvent[])).not.toThrow();
    expect(() => replayGame(f.project, "l", f.seats, 7, f.moves, directGame(f).events)).not.toThrow();
  });

  it("rejects tampered and wrong-length streams without payload dumps", () => {
    const f = fixture();
    const initial = initializeGame(f.project, "l", f.seats, 7).state;
    const expected = direct(initial, f.moves).events;
    const tampered = clone(expected);
    tampered[1]!.payload = { secret: "do-not-dump" };
    const mismatch = replayError(() => replayMoves(initial, f.moves, tampered));
    expect(mismatch).toMatch(/index 1/);
    expect(mismatch).not.toContain("do-not-dump");
    const wrongLength = [...expected, { ...expected[0]!, payload: { secret: "length-secret" } }];
    const lengthError = replayError(() => replayMoves(initial, f.moves, wrongLength));
    expect(lengthError).toMatch(/length mismatch: expected \d+, actual \d+/);
    expect(lengthError).not.toContain("length-secret");
  });

  it("clones the initial state even with zero moves", () => {
    const f = fixture();
    const initial = initializeGame(f.project, "l", f.seats, 7).state;
    const result = replayMoves(initial, []);
    expect(result).toEqual({ state: initial, events: [] });
    expect(result.state).not.toBe(initial);
    expect(result.state.project).not.toBe(initial.project);
    expect(result.state.zones[0]).not.toBe(initial.zones[0]);
    expect(result.state.zones[0]?.componentIds).not.toBe(initial.zones[0]?.componentIds);
    result.state.zones[0]!.componentIds.push("changed");
    expect(initial.zones[0]?.componentIds).toEqual(["a", "b"]);
  });

  it("preserves inputs and is deterministic and JSON-round-trippable", () => {
    const f = fixture();
    const inputs = clone(f);
    const initial = initializeGame(f.project, "l", f.seats, 7).state;
    const initialBefore = clone(initial);
    const expected = direct(initial, f.moves).events;
    const expectedBefore = clone(expected);
    const first = replayMoves(initial, f.moves, expected);
    expect(replayMoves(initial, f.moves, expected)).toEqual(first);
    expect(f).toEqual(inputs);
    expect(initial).toEqual(initialBefore);
    expect(expected).toEqual(expectedBefore);
    expect(clone(first)).toEqual(first);
  });
});
