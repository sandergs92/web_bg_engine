import { describe, expect, it } from "vitest";

import {
  apply,
  initializeGame,
  legalMoves,
  redactEventsFor,
  replayGame,
  viewFor,
} from "../src/index.js";
import type {
  ApplyResult,
  ComponentInstance,
  Move,
  Project,
  Seat,
  Visibility,
  ZoneDefinition,
} from "../src/types.js";

const SEED = 17;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function zone(
  id: string,
  type: ZoneDefinition["type"],
  visibility: Visibility = "public",
  perSeat = false,
): ZoneDefinition {
  return {
    id, name: id, type, visibility, perSeat,
    shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    host: { kind: "table" }, roleGranted: null, owner: null, adjacency: [],
  };
}

function card(
  id: string,
  zoneId: string,
  position: number,
  owner: string | null = null,
): ComponentInstance {
  return {
    id, definitionId: "card", zoneId, position, owner,
    cell: null, state: null, attributes: [], childZoneIds: [],
  };
}

function componentMove(
  id: string,
  componentId: string,
  toZoneId: string,
  position: number | null = null,
): Move {
  return {
    id, type: "component.move", actor: "s1",
    payload: { componentId, toZoneId, position, cell: null },
  };
}

function scoreSet(id: string, value: number, actor = "s1"): Move {
  return {
    id, type: "attribute.set", actor,
    payload: { holder: { kind: "game" }, attributeId: "score", value },
  };
}

function fixture(): { project: Project; seats: Seat[]; moves: Move[] } {
  const project: Project = {
    id: "p", name: "P", description: "core integration",
    table: { width: 100, height: 100, snapGrid: null },
    rulebook: { markdown: "", version: "1", sources: [] },
    componentDefinitions: [{
      id: "card", type: "card", size: { width: 63.5, height: 88 }, quantity: null,
      states: [], icons: [], traits: [], keywords: [], clauses: [],
      attributes: [{ id: "rank", name: "Rank", type: "string", defaultValue: "?" }],
    }],
    zoneDefinitions: [
      zone("deck", "stack"), zone("hand", "hand", "owner-only", true),
      zone("target", "pool"), zone("hidden", "stack", "hidden-from-all"),
    ],
    layouts: [{
      id: "layout", name: "Layout", setupScript: [],
      zones: [
        { id: "deck", definitionId: "deck", seatId: null, componentIds: ["deck-a", "deck-b"] },
        { id: "hand", definitionId: "hand", seatId: null, componentIds: ["owned"] },
        { id: "target", definitionId: "target", seatId: null, componentIds: [] },
        { id: "hidden", definitionId: "hidden", seatId: null, componentIds: ["secret"] },
      ],
      components: [
        card("deck-a", "deck", 0), card("deck-b", "deck", 1),
        card("owned", "hand", 0, "s1"), card("secret", "hidden", 0),
      ],
    }],
    attributes: [{ id: "score", name: "Score", type: "number", defaultValue: 0 }],
    derivedValues: [], coreActions: [], standingRules: [], phases: [],
    effectTemplates: [], vocabulary: [],
  };
  const seats: Seat[] = ["s1", "s2"].map((id) => ({
    id, kind: "human" as const, displayName: id, attributes: [],
  }));
  const moves: Move[] = [
    { id: "shuffle", type: "zone.shuffle", actor: "s1", payload: { zoneId: "deck" } },
    componentMove("draw", "deck-a", "hand", 0),
    scoreSet("score", 9),
    {
      id: "rank", type: "attribute.set", actor: "s1",
      payload: {
        holder: { kind: "component", componentId: "owned" },
        attributeId: "rank", value: "private-ace",
      },
    },
    componentMove("reveal", "secret", "target"),
    scoreSet("fraction", 1.5),
  ];
  return { project, seats, moves };
}

function play(
  f: ReturnType<typeof fixture>,
  initialized = initializeGame(f.project, "layout", f.seats, SEED),
): ApplyResult {
  let state = initialized.state;
  const events = [...initialized.events];
  for (const move of f.moves) {
    const result = apply(state, move);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

describe("step 1 core integration", () => {
  it("matches direct apply with exact authoritative replay and preserves inputs", () => {
    const f = fixture();
    const inputs = clone(f);
    const initialized = initializeGame(f.project, "layout", f.seats, SEED);
    const initialInputs = clone(initialized);
    const direct = play(f, initialized);

    expect(initialized).toEqual(initialInputs);
    expect(play(f)).toEqual(direct);
    const replayed = replayGame(
      f.project, "layout", f.seats, SEED, f.moves, direct.events,
    );
    expect(replayed).toEqual(direct);
    expect(replayGame(f.project, "layout", f.seats, SEED, f.moves, direct.events)).toEqual(replayed);
    expect(f).toEqual(inputs);
    expect(clone(direct)).toEqual(direct);
    expect(clone(replayed)).toEqual(replayed);
    expect(direct.events.filter((event) => event.type === "move.rejected")).toHaveLength(1);
  });

  it("matches both seat projections and keeps private and hidden history redacted", () => {
    const f = fixture();
    const direct = play(f);
    const replayed = replayGame(f.project, "layout", f.seats, SEED, f.moves, direct.events);

    for (const seat of ["s1", "s2"] as const) {
      const directView = viewFor(direct.state, seat);
      const directStream = redactEventsFor(direct.events, direct.state, seat);
      expect(directView).toEqual(viewFor(replayed.state, seat));
      expect(directStream).toEqual(redactEventsFor(replayed.events, replayed.state, seat));
      expect(viewFor(direct.state, seat)).toEqual(directView);
      expect(redactEventsFor(direct.events, direct.state, seat)).toEqual(directStream);
      expect(clone(directView)).toEqual(directView);
      expect(clone(directStream)).toEqual(directStream);
    }

    const s1View = viewFor(direct.state, "s1");
    const s2View = viewFor(direct.state, "s2");
    expect(s1View.components.find((item) => item.id === "owned")?.attributes
      .find((attribute) => attribute.id === "rank")?.value).toBe("private-ace");
    expect(s1View.zones.find((item) => item.id === "hand::s1")?.componentIds)
      .toEqual(["deck-a", "owned"]);
    expect(s2View.components.some((item) => item.id === "owned")).toBe(false);
    expect(s2View.zones.some((item) => item.id === "hand::s1")).toBe(false);
    expect(JSON.stringify(s2View)).not.toContain("deck-a");
    expect(JSON.stringify(s2View)).not.toContain("private-ace");
    for (const view of [s1View, s2View]) {
      expect(view.zones.find((item) => item.id === "target")?.componentIds).toContain("secret");
    }

    const s1Stream = redactEventsFor(direct.events, direct.state, "s1");
    const s2Stream = redactEventsFor(direct.events, direct.state, "s2");
    expect(s1Stream.some((event) => event.type === "attribute.changed" && event.payload.value === "private-ace")).toBe(true);
    expect(s2Stream.some((event) => event.type === "attribute.changed" && event.payload.value === "private-ace")).toBe(false);
    expect(s1Stream.some((event) => event.type === "component.moved" && event.payload.componentId === "deck-a")).toBe(true);
    expect(s2Stream.some((event) => event.type === "component.moved" && event.payload.componentId === "deck-a")).toBe(false);
    expect(s1Stream.some((event) => event.type === "move.rejected" && event.cause.moveId === "fraction")).toBe(true);
    expect(s2Stream.some((event) => event.type === "move.rejected" && event.cause.moveId === "fraction")).toBe(false);
    for (const stream of [s1Stream, s2Stream]) {
      expect(stream.some((event) => event.type === "game.initialized")).toBe(true);
      expect(stream.some((event) => event.type === "zone.shuffled")).toBe(true);
      expect(stream.some((event) => event.type === "attribute.changed" && event.payload.attributeId === "score" && event.payload.value === 9)).toBe(true);
      expect(stream.some((event) => event.cause.moveId === "reveal" || event.payload.componentId === "secret")).toBe(false);
      expect(JSON.stringify(stream)).not.toContain("reveal");
      expect(JSON.stringify(stream)).not.toContain("secret");
    }
    const hidden = direct.events.filter((event) => event.cause.moveId === "reveal");
    expect(hidden.map((event) => event.type)).toEqual(["move.applied", "component.moved"]);
    expect(hidden.every((event) => event.visibility === "hidden-from-all")).toBe(true);
    expect(direct.state.components.find((item) => item.id === "secret")?.zoneId).toBe("target");
  });

  it("filters only valid injected options on a cloned final state", () => {
    const f = fixture();
    const direct = play(f);
    const replayed = replayGame(f.project, "layout", f.seats, SEED, f.moves, direct.events);
    const prompted = clone(direct.state);
    const valid = scoreSet("valid", 11);
    prompted.pendingDecision = {
      id: "injected", kind: "choice", seatId: "s1", moveId: null,
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      options: [valid, scoreSet("unsafe", 2.5), scoreSet("wrong", 12, "s2")],
      prompt: "injected",
    };

    const legal = legalMoves(prompted, "s1");
    expect(legal).toEqual([valid]);
    expect(legalMoves(prompted, "s2")).toEqual([]);
    expect(legal[0]).not.toBe(valid);
    expect(clone(legal)).toEqual(legal);
    expect(direct.state.pendingDecision).toBeNull();
    expect(replayed.state.pendingDecision).toBeNull();
  });

  it("returns detached JSON-safe views and redacted streams", () => {
    const direct = play(fixture());
    const view = viewFor(direct.state, "s1");
    const stream = redactEventsFor(direct.events, direct.state, "s1");
    const stateBefore = clone(direct.state);
    const eventsBefore = clone(direct.events);
    expect(clone(view)).toEqual(view);
    expect(clone(stream)).toEqual(stream);

    view.components.find((item) => item.id === "owned")!.attributes
      .find((attribute) => attribute.id === "rank")!.value = "changed";
    stream.find((event) => event.type === "attribute.changed" && event.payload.value === "private-ace")!
      .payload.value = "changed";
    expect(direct.state).toEqual(stateBefore);
    expect(direct.events).toEqual(eventsBefore);
  });
});
