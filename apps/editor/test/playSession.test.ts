import type { Move } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import { offeredMoves, seatToAct } from "../src/playMoves.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import {
  applyPlayMove,
  createPlaySession,
  lastMoveRefused,
  playView,
  redoPlayMove,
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

function playSample(id: string, stopAtPrompt = false) {
  const sample = samples.find((candidate) => candidate.id === id)!;
  const project = sample.load();
  let session = createPlaySession(
    project,
    project.layouts[0]!.id,
    createDefaultSeats(2),
    42,
  );
  for (let index = 0; index < 150; index += 1) {
    if (session.state.status === "ended") return session;
    if (stopAtPrompt && index > 0 && session.state.pendingDecision !== null) return session;
    const actor = seatToAct(session.state, "s1");
    const moves = offeredMoves(session.state, actor);
    const move = moves.find((candidate) => candidate.type !== "decision.decline") ?? moves[0];
    if (move === undefined) throw new Error(`No move for ${id} at step ${index}.`);
    session = applyPlayMove(session, move);
  }
  throw new Error(`Sample ${id} did not reach the requested state.`);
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

  it("tells a refused move from one after which something happened", () => {
    const project = createDefaultProject();
    const layoutId = project.layouts[0]!.id;
    const start = createPlaySession(project, layoutId, createDefaultSeats(2), 7);
    const accepted = applyPlayMove(start, componentMove("good", "s1"));
    const rejected = applyPlayMove(start, componentMove("bad", "s1", "missing"));
    expect(lastMoveRefused(start, accepted)).toBe(false);
    expect(lastMoveRefused(start, rejected)).toBe(true);
    // A standing rule may still change something after a move was cancelled.
    const settled = {
      ...rejected,
      events: [...rejected.events, accepted.events.at(-1)!],
    };
    expect(lastMoveRefused(start, settled)).toBe(false);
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
    expect(accepted.project).toBe(initial.project);
    expect(accepted.seats).toBe(initial.seats);
    expect(accepted.states).toHaveLength(1);
    expect(accepted.states[0]).toBe(initial.state);
    expect(accepted.eventCounts).toEqual([initial.events.length]);
    expect(accepted.events[0]).toBe(initial.events[0]);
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

  it("undoes and redoes the latest move without replaying or cloning history", () => {
    const initial = createPlaySession(
      createDefaultProject(), "layout-default", createDefaultSeats(), 42,
    );
    const first = applyPlayMove(initial, componentMove("first", "s1"));
    const second = applyPlayMove(first, componentMove("second", "s1", "missing"));
    const before = clone(second);

    const undone = undoPlayMove(second);
    expect(undone.moves).toEqual(first.moves);
    expect(undone.state).toBe(first.state);
    expect(undone.events).toEqual(first.events);
    expect(undone.undone).toEqual([second.moves[1]]);
    expect(undone.project).toBe(second.project);
    expect(undone.seats).toBe(second.seats);
    expect(second).toEqual(before);
    expect(undone).not.toBe(second);
    expect(undone.moves).not.toBe(second.moves);
    expect(undone.state).not.toBe(second.state);
    expect(undone.events).not.toBe(second.events);
    expect(replayPlaySession(undone)).toEqual(undone);

    const redone = redoPlayMove(undone);
    expect(redone.state).toEqual(second.state);
    expect(redone.events).toEqual(second.events);
    expect(redone.moves).toEqual(second.moves);
    expect(redone.undone).toEqual([]);
    expect(replayPlaySession(redone)).toEqual(redone);
  });

  it("returns a fresh initialization when there are no moves", () => {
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
    expect(redoPlayMove(session)).toBe(session);

    const played = applyPlayMove(session, componentMove("only", "s1"));
    const initial = undoPlayMove(played);
    expect(undoPlayMove(initial)).toBe(initial);
    expect(redoPlayMove(initial).state).toEqual(played.state);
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

  it("clears redo history when a new move is played", () => {
    const initial = createPlaySession(
      createDefaultProject(), "layout-default", createDefaultSeats(), 42,
    );
    const first = applyPlayMove(initial, componentMove("first", "s1"));
    const second = applyPlayMove(first, componentMove("second", "s1"));
    const undone = undoPlayMove(second);
    const replacement = applyPlayMove(undone, componentMove("replacement", "s1"));

    expect(replacement.undone).toEqual([]);
    expect(redoPlayMove(replacement)).toBe(replacement);
    expect(replacement.moves[1]?.id).toBe("replacement");
  });

  it("undoes and redoes an answer to a prompt", () => {
    const prompted = playSample("regicide", true);
    const actor = seatToAct(prompted.state, "s1");
    const moves = offeredMoves(prompted.state, actor);
    const answer = moves.find((candidate) => candidate.type !== "decision.decline") ?? moves[0];
    if (answer === undefined) throw new Error("The prompt has no answer.");
    const answered = applyPlayMove(prompted, answer);
    const undone = undoPlayMove(answered);

    expect(undone.state).toBe(prompted.state);
    expect(undone.events).toEqual(prompted.events);
    const redone = redoPlayMove(undone);
    expect(redone.state).toEqual(answered.state);
    expect(redone.events).toEqual(answered.events);
    expect(redone.moves).toEqual(answered.moves);
  });

  it("undoes and redoes the move that ends a game", () => {
    const ended = playSample("tic-tac-toe");
    expect(ended.state.status).toBe("ended");
    const undone = undoPlayMove(ended);
    expect(undone.state.status).not.toBe("ended");
    const redone = redoPlayMove(undone);

    expect(redone.state).toEqual(ended.state);
    expect(redone.events).toEqual(ended.events);
    expect(redone.moves).toEqual(ended.moves);
  });
});
