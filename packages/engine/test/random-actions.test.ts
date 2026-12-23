import { describe, expect, it } from "vitest";

import { apply } from "../src/apply.js";
import { resolveZoneShuffle } from "../src/random-actions.js";
import { shuffle } from "../src/random.js";
import type { GameState, Move, ZoneDefinition } from "../src/types.js";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function zoneDefinition(): ZoneDefinition {
  return { id: "zd", name: "Deck", type: "stack", shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 }, host: { kind: "table" }, perSeat: false, roleGranted: null, visibility: "public", owner: null, adjacency: [] };
}

function component(id: string, position: number) {
  return { id, definitionId: "card", zoneId: "z", position, cell: null, state: null, owner: null, attributes: [], childZoneIds: [] };
}

function seat(id: string) {
  return { id, kind: "human" as const, displayName: id, attributes: [] };
}

function makeState(): GameState {
  return {
    project: {
      id: "p", name: "P", description: "shuffle fixture", table: { width: 10, height: 10, snapGrid: null },
      rulebook: { markdown: "", version: "1", sources: [] },
      componentDefinitions: [{ id: "card", type: "card", size: { width: 1, height: 1 }, quantity: null, states: [], attributes: [], icons: [], traits: [], keywords: [], clauses: [] }],
      zoneDefinitions: [zoneDefinition()], layouts: [], attributes: [], derivedValues: [], coreActions: [], standingRules: [], phases: [], effectTemplates: [], vocabulary: [],
    },
    layoutId: "l", seats: [seat("s1"), seat("s2")], phasePointer: null,
    zones: [{ id: "z", definitionId: "zd", seatId: null, componentIds: ["a", "b", "c"] }],
    components: [component("a", 0), component("b", 1), component("c", 2)],
    attributes: [], modifiers: [], pendingDecision: null, openWindows: [],
    generator: { algorithm: "mulberry32", seed: 42, state: 42 }, sequence: { nextEventSequence: 5, nextMoveSequence: 7 },
  };
}

function shuffleMove(zoneId = "z"): Move {
  return { id: "m", type: "zone.shuffle", actor: "s1", payload: { zoneId } };
}

function expectRefusal(state: GameState, move: Move): void {
  const before = clone(state);
  const result = apply(state, move);
  expect(state).toEqual(before);
  expect(result.state).toEqual({ ...before, sequence: { nextEventSequence: 6, nextMoveSequence: 8 } });
  expect(result.events).toHaveLength(1);
  expect(result.events[0]?.type).toBe("move.rejected");
  expect(result.events[0]?.payload.reason).toEqual(expect.any(String));
}

describe("seeded zone shuffle", () => {
  it("matches direct shuffle, reindexes, advances once, and preserves JSON inputs", () => {
    const before = makeState();
    const move = shuffleMove();
    const input = clone({ before, move });
    const expected = shuffle(before.zones[0]!.componentIds, before.generator);
    const first = resolveZoneShuffle(before, move);
    expect(resolveZoneShuffle(before, move)).toEqual(first);
    expect(first.state.zones[0]?.componentIds).toEqual(expected.items);
    expect(first.state.generator).toEqual(expected.state);
    expected.items.forEach((id, position) => expect(first.state.components.find((item) => item.id === id)?.position).toBe(position));
    expect(first.events[0]).toMatchObject({ sequence: 5, actor: "s1", type: "zone.shuffled", cause: { moveId: "m", clauseId: null, effectId: null, parentSequence: null }, payload: { zoneId: "z", order: expected.items }, visibility: "public", viewers: [] });
    expect(first.state.sequence).toEqual({ nextEventSequence: 6, nextMoveSequence: 8 });
    expect({ before, move }).toEqual(input);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
  });

  it("accepts an unchanged permutation when randomness advances", () => {
    let seed = 0;
    let expected = shuffle(["a", "b", "c"], { algorithm: "mulberry32", seed, state: seed });
    while (expected.items.some((id, index) => id !== ["a", "b", "c"][index])) {
      seed += 1;
      expected = shuffle(["a", "b", "c"], { algorithm: "mulberry32", seed, state: seed });
    }
    const state = makeState();
    state.generator = { algorithm: "mulberry32", seed, state: seed };
    const result = resolveZoneShuffle(state, shuffleMove());
    expect(result.state.zones[0]?.componentIds).toEqual(["a", "b", "c"]);
    expect(result.state.generator).toEqual(expected.state);
    expect(result.events).toHaveLength(1);
  });

  it("adds the public move envelope with ordered causes and sequences", () => {
    const result = apply(makeState(), shuffleMove());
    expect(result.events.map((event) => event.type)).toEqual(["move.applied", "zone.shuffled"]);
    expect(result.events.map((event) => event.sequence)).toEqual([5, 6]);
    expect(result.events[1]?.cause).toEqual({ moveId: "m", clauseId: null, effectId: null, parentSequence: 5 });
    expect(result.state.sequence).toEqual({ nextEventSequence: 7, nextMoveSequence: 8 });
  });

  it("uses concrete-seat, definition-owner, and hidden visibility", () => {
    const state = makeState();
    state.project.zoneDefinitions[0]!.visibility = "owner-only";
    state.project.zoneDefinitions[0]!.owner = "s1";
    state.zones[0]!.seatId = "s2";
    expect(resolveZoneShuffle(state, shuffleMove()).events[0]).toMatchObject({ visibility: "owner-only", viewers: ["s2"] });
    state.zones[0]!.seatId = null;
    expect(resolveZoneShuffle(state, shuffleMove()).events[0]).toMatchObject({ visibility: "owner-only", viewers: ["s1"] });
    state.project.zoneDefinitions[0]!.visibility = "hidden-from-all";
    expect(resolveZoneShuffle(state, shuffleMove()).events[0]).toMatchObject({ visibility: "hidden-from-all", viewers: [] });
  });

  it("sanitizes and rolls back unknown, malformed, non-stack, and one-card moves", () => {
    expectRefusal(makeState(), shuffleMove("missing"));
    expectRefusal(makeState(), shuffleMove("zd"));
    expectRefusal(makeState(), { ...shuffleMove(), payload: { zoneId: "z", extra: true } });
    const nonStack = makeState();
    nonStack.project.zoneDefinitions[0]!.type = "pool";
    expectRefusal(nonStack, shuffleMove());
    const oneCard = makeState();
    oneCard.zones[0]!.componentIds = ["a"];
    oneCard.components = [oneCard.components[0]!];
    expectRefusal(oneCard, shuffleMove());
    expect(() => resolveZoneShuffle(makeState(), shuffleMove("missing"))).toThrow(/Unknown concrete zone/);
    expect(() => resolveZoneShuffle(nonStack, shuffleMove())).toThrow(/not a stack/);
    expect(() => resolveZoneShuffle(oneCard, shuffleMove())).toThrow(/at least two/);
  });
});
