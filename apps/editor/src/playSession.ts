import {
  apply,
  redactEventsFor,
  replayGame,
  viewFor,
  withoutAssets,
} from "@web-bg/engine";
import { initializeEditorGame } from "./game.js";
import type {
  EntityId,
  GameEvent,
  GameState,
  Move,
  PlayerView,
  Project,
  Seat,
  SeatId,
} from "@web-bg/engine";

/** A local Play session and log; earlier states are shared immutable memory. */
export interface PlaySession {
  project: Project;
  layoutId: EntityId;
  seats: Seat[];
  seed: number;
  moves: Move[];
  undone: Move[];
  state: GameState;
  /** The immutable state before each move, aligned with moves. */
  states: GameState[];
  events: GameEvent[];
  /** The log length before each move, aligned with moves. */
  eventCounts: number[];
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createPlaySession(
  project: Project,
  layoutId: EntityId,
  seats: readonly Seat[],
  seed: number,
): PlaySession {
  const projectSnapshot = cloneJson(withoutAssets(project));
  const seatsSnapshot = cloneJson(seats).map((seat): Seat =>
    seat.kind === "open" ? { ...seat, kind: "bot" } : seat,
  );
  const initialized = initializeEditorGame(project, layoutId, seatsSnapshot, seed);
  return {
    project: projectSnapshot,
    layoutId,
    seats: seatsSnapshot,
    seed: initialized.state.generator.seed,
    moves: [],
    undone: [],
    state: initialized.state,
    states: [],
    events: initialized.events,
    eventCounts: [],
  };
}

/** Replace presentation data without replaying or resetting the running game. */
export function replaceProjectInSession(session: PlaySession, project: Project): PlaySession {
  const gameProject = withoutAssets(project);
  return {
    ...session,
    project: gameProject,
    state: { ...session.state, project: gameProject },
    states: session.states.map((state) => ({ ...state, project: gameProject })),
  };
}

export function applyPlayMove(session: PlaySession, move: Move): PlaySession {
  const recordedMove = cloneJson(move);
  const result = apply(session.state, recordedMove);
  return {
    ...session,
    moves: [...session.moves, recordedMove],
    undone: [],
    state: result.state,
    states: [...session.states, session.state],
    events: [...session.events, ...result.events],
    eventCounts: [...session.eventCounts, session.events.length],
  };
}

/**
 * The last move was refused and changed nothing. Nothing changes without an event, so any other
 * event means that something happened, such as a rule that settles after a cancelled move. Taking
 * back an unfinished move is refused by the engine as well, but it ends the open question.
 */
export function lastMoveRefused(before: PlaySession, after: PlaySession): boolean {
  const events = after.events.slice(before.events.length);
  const refused =
    events.length > 0 &&
    events.every((event) => event.type === "move.rejected" || event.type === "move.cancelled");
  const open = before.state.pendingDecision?.id ?? null;
  return refused && open === (after.state.pendingDecision?.id ?? null);
}

export function undoPlayMove(session: PlaySession): PlaySession {
  if (session.moves.length === 0) {
    if (session.undone.length > 0) return session;
    return createPlaySession(session.project, session.layoutId, session.seats, session.seed);
  }
  const index = session.moves.length - 1;
  const move = session.moves[index]!;
  const eventCount = session.eventCounts[index]!;
  return {
    ...session,
    moves: session.moves.slice(0, index),
    undone: [...session.undone, move],
    state: session.states[index]!,
    states: session.states.slice(0, index),
    events: session.events.slice(0, eventCount),
    eventCounts: session.eventCounts.slice(0, index),
  };
}

export function redoPlayMove(session: PlaySession): PlaySession {
  const index = session.undone.length - 1;
  if (index < 0) return session;
  const move = session.undone[index]!;
  const remaining = session.undone.slice(0, index);
  return { ...applyPlayMove(session, move), undone: remaining };
}

export function playView(
  session: PlaySession,
  player: SeatId,
  fullLog: boolean,
): { state: PlayerView; events: GameEvent[] } {
  return {
    state: viewFor(session.state, player),
    events: fullLog
      ? cloneJson(session.events)
      : redactEventsFor(session.events, session.state, player),
  };
}

export function replayPlaySession(session: PlaySession): PlaySession {
  const project = cloneJson(withoutAssets(session.project));
  const seats = cloneJson(session.seats);
  const moves = cloneJson(session.moves);
  const events = cloneJson(session.events);
  const replayed = replayGame(
    project,
    session.layoutId,
    seats,
    session.seed,
    moves,
    events,
  );
  return {
    ...session,
    project,
    seats,
    moves,
    state: replayed.state,
    events: replayed.events,
    undone: cloneJson(session.undone),
    states: [...session.states],
    eventCounts: [...session.eventCounts],
  };
}
