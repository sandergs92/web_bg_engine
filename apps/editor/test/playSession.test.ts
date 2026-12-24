import type { Move } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import {
  applyPlayMove,
  createPlaySession,
  playView,
  replayPlaySession,
  undoPlayMove,
} from "../src/playSession.js";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function componentMove(id: string, actor: string, componentId = "token"): Move {
  return {
    id,
    type: "component.move",
    actor,
    payload: { componentId, toZoneId: "pool", position: null, cell: null },
  };
}

describe("local Play session controller", () => {
  it("clones creation inputs and fills only open seats with bots", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const inputs = clone({ project, seats });
    const session = createPlaySession(project, "layout-default", seats, 42);

    expect(session.seats.map((seat) => [seat.id, seat.kind, seat.displayName])).toEqual([
      ["s1", "human", "Player 1"],
      ["s2", "bot", "Player 2"],
    ]);
    expect(session.state.seats[1]?.kind).toBe("bot");
    expect(session.moves).toEqual([]);
    expect(session.events).toHaveLength(1);
    expect(session.events[0]?.type).toBe("game.initialized");
    expect(session.project).not.toBe(project);
    expect(session.seats).not.toBe(seats);
    expect({ project, seats }).toEqual(inputs);

    session.project.name = "changed";
    session.seats[1]!.displayName = "changed";
    expect({ project, seats }).toEqual(inputs);
  });

  it("records accepted and rejected moves without mutating prior sessions", () => {
    const initial = createPlaySession(createDefaultProject(), "layout-default", createDefaultSeats(), 42);
    const valid = componentMove("valid", "s1");
    const invalid = componentMove("invalid", "s1", "missing");
    const initialBefore = clone(initial);
    const validBefore = clone(valid);

    const accepted = applyPlayMove(initial, valid);
    expect(initial).toEqual(initialBefore);
    expect(valid).toEqual(validBefore);
    expect(accepted).not.toBe(initial);
    expect(accepted.moves).toEqual([valid]);
    expect(accepted.events.map((event) => event.type)).toEqual([
      "game.initialized", "move.applied", "component.moved",
    ]);
    expect(accepted.state.components.find((component) => component.id === "token")?.zoneId).toBe("pool");

    const acceptedBefore = clone(accepted);
    const rejected = applyPlayMove(accepted, invalid);
    expect(accepted).toEqual(acceptedBefore);
    expect(rejected.moves).toEqual([valid, invalid]);
    expect(rejected.events).toHaveLength(accepted.events.length + 1);
    expect(rejected.events[rejected.events.length - 1]).toMatchObject({
      type: "move.rejected", actor: "s1", viewers: ["s1"],
    });
    expect(rejected.state.components.find((component) => component.id === "token")?.zoneId).toBe("pool");
    expect(clone(rejected)).toEqual(rejected);
  });

  it("undoes the latest move by replaying the truncated stream purely", () => {
    const initial = createPlaySession(createDefaultProject(), "layout-default", createDefaultSeats(), 42);
    const first = applyPlayMove(initial, componentMove("first", "s1"));
    const second = applyPlayMove(first, componentMove("second", "s1", "missing"));
    const before = clone(second);

    const undone = undoPlayMove(second);
    expect(undone).toEqual(first);
    expect(undone.moves).toEqual(first.moves);
    expect(undone.state).toEqual(first.state);
    expect(undone.events).toEqual(first.events);
    expect(second).toEqual(before);
    expect(undone).not.toBe(second);
    expect(undone.project).not.toBe(second.project);
    expect(undone.seats).not.toBe(second.seats);
    expect(undone.moves).not.toBe(second.moves);
    expect(undone.state).not.toBe(second.state);
    expect(undone.events).not.toBe(second.events);
    expect(replayPlaySession(undone)).toEqual(undone);
  });

  it("returns a fresh detached initialization when there are no moves", () => {
    const session = createPlaySession(createDefaultProject(), "layout-default", createDefaultSeats(), 42);
    const before = clone(session);
    const undone = undoPlayMove(session);

    expect(undone).toEqual(createPlaySession(session.project, session.layoutId, session.seats, session.seed));
    expect(undone).not.toBe(session);
    expect(undone.project).not.toBe(session.project);
    expect(undone.seats).not.toBe(session.seats);
    expect(undone.state).not.toBe(session.state);
    expect(undone.events).not.toBe(session.events);
    expect(session).toEqual(before);
    expect(replayPlaySession(undone)).toEqual(undone);
  });

  it("provides full logs and per-seat state and event redaction", () => {
    let session = createPlaySession(createDefaultProject(), "layout-default", createDefaultSeats(), 42);
    session = applyPlayMove(session, componentMove("valid", "s1"));
    session = applyPlayMove(session, componentMove("private-s1", "s1", "missing"));
    session = applyPlayMove(session, componentMove("private-s2", "s2", "missing"));

    const full = playView(session, "s2", true);
    expect(full.events).toEqual(session.events);
    expect(full.events).not.toBe(session.events);
    expect(full.events.some((event) => event.cause.moveId === "private-s1")).toBe(true);
    expect(full.state.components.some((component) => component.id === "card")).toBe(false);

    const s2 = playView(session, "s2", false);
    expect(s2.state.zones.some((zone) => zone.id === "hand::s1")).toBe(false);
    expect(s2.state.components.some((component) => component.id === "card")).toBe(false);
    expect(s2.events.some((event) => event.cause.moveId === "private-s1")).toBe(false);
    expect(s2.events.some((event) => event.cause.moveId === "private-s2")).toBe(true);
    expect(JSON.stringify(s2.events)).not.toContain("private-s1");

    const s1 = playView(session, "s1", false);
    expect(s1.state.zones.some((zone) => zone.id === "hand::s1")).toBe(true);
    expect(s1.events.some((event) => event.cause.moveId === "private-s1")).toBe(true);
    expect(s1.events.some((event) => event.cause.moveId === "private-s2")).toBe(false);

    full.events[0]!.payload.seed = 999;
    expect(session.events[0]?.payload.seed).toBe(42);
  });

  it("normalizes negative zero seeds for exact JSON replay", () => {
    const session = createPlaySession(createDefaultProject(), "layout-default", createDefaultSeats(), -0);
    const before = clone(session);

    expect(session.seed).toBe(0);
    expect(Object.is(session.seed, -0)).toBe(false);
    expect(replayPlaySession(session)).toEqual(session);
    expect(session).toEqual(before);
  });

  it("replays the exact authoritative stream deterministically and purely", () => {
    let session = createPlaySession(createDefaultProject(), "layout-default", createDefaultSeats(), 42);
    session = applyPlayMove(session, componentMove("valid", "s1"));
    session = applyPlayMove(session, componentMove("invalid", "s2", "missing"));
    const before = clone(session);

    const replayed = replayPlaySession(session);
    expect(replayed).toEqual(session);
    expect(replayPlaySession(session)).toEqual(replayed);
    expect(session).toEqual(before);
    expect(replayed).not.toBe(session);
    expect(replayed.state).not.toBe(session.state);
    expect(replayed.events).not.toBe(session.events);
    expect(replayed.moves).not.toBe(session.moves);
    expect(clone(replayed)).toEqual(replayed);

    replayed.moves[0]!.payload.toZoneId = "changed";
    expect(session.moves[0]?.payload.toZoneId).toBe("pool");
  });
});
