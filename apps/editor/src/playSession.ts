import {
  apply,
  initializeGame,
  redactEventsFor,
  replayGame,
  viewFor,
} from "@web-bg/engine";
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

/** A detached, JSON-only local Play session and its authoritative log. */
export interface PlaySession {
  project: Project;
  layoutId: EntityId;
  seats: Seat[];
  seed: number;
  moves: Move[];
  state: GameState;
  events: GameEvent[];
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
  const projectSnapshot = cloneJson(project);
  const seatsSnapshot = cloneJson(seats).map((seat): Seat =>
    seat.kind === "open" ? { ...seat, kind: "bot" } : seat,
  );
  const initialized = initializeGame(projectSnapshot, layoutId, seatsSnapshot, seed);
  return {
    project: projectSnapshot,
    layoutId,
    seats: seatsSnapshot,
    seed: initialized.state.generator.seed,
    moves: [],
    state: initialized.state,
    events: initialized.events,
  };
}

export function applyPlayMove(session: PlaySession, move: Move): PlaySession {
  const result = apply(session.state, cloneJson(move));
  const next = cloneJson(session);
  next.state = result.state;
  next.moves.push(cloneJson(move));
  next.events.push(...cloneJson(result.events));
  return next;
}

export function undoPlayMove(session: PlaySession): PlaySession {
  if (session.moves.length === 0) {
    return createPlaySession(session.project, session.layoutId, session.seats, session.seed);
  }
  const detached = cloneJson(session);
  detached.moves = detached.moves.slice(0, -1);
  const replayed = replayGame(
    detached.project,
    detached.layoutId,
    detached.seats,
    detached.seed,
    detached.moves,
  );
  detached.state = replayed.state;
  detached.events = replayed.events;
  return detached;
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
  const detached = cloneJson(session);
  const replayed = replayGame(
    detached.project,
    detached.layoutId,
    detached.seats,
    detached.seed,
    detached.moves,
    detached.events,
  );
  return {
    project: detached.project,
    layoutId: detached.layoutId,
    seats: detached.seats,
    seed: detached.seed,
    moves: detached.moves,
    state: replayed.state,
    events: replayed.events,
  };
}
