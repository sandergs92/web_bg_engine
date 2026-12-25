import { automaticIterationCap } from "./rules-schema.js";
import { resolvePrimitive } from "./primitives.js";
import type { ContinuationEntry, EventCause, GameEvent, GameState, JsonObject, JsonValue, Move, SeatId, Visibility } from "./types.js";

export interface Run {
  stage: "setup" | "move" | "settle";
  state: GameState;
  events: GameEvent[];
  move: Move | null;
  entries: ContinuationEntry[];
  cursor: number;
  iterations: number;
  answer: JsonValue;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createRun(stage: Run["stage"], state: GameState, move: Move | null, entries: ContinuationEntry[]): Run {
  const working = cloneJson(state);
  return {
    stage,
    state: { ...working, project: state.project },
    events: [],
    move: move === null ? null : cloneJson(move),
    entries: cloneJson(entries),
    cursor: 0,
    iterations: 0,
    answer: null,
  };
}

interface EmitEvent {
  type: string;
  actor: SeatId | null;
  cause: EventCause;
  payload: JsonObject;
  visibility?: Visibility;
  viewers?: SeatId[];
}

export function emit(run: Run, input: EmitEvent): GameEvent {
  const event: GameEvent = {
    sequence: run.state.sequence.nextEventSequence,
    actor: input.actor,
    type: input.type,
    cause: cloneJson(input.cause),
    payload: cloneJson(input.payload),
    visibility: input.visibility ?? "public",
    viewers: [...(input.viewers ?? [])],
  };
  run.state.sequence = { ...run.state.sequence, nextEventSequence: event.sequence + 1 };
  run.events.push(cloneJson(event));
  run.state.turnEvents ??= [];
  run.state.turnEvents.push(cloneJson(event));
  return event;
}

export function performMove(
  run: Run,
  move: Move,
  { authority = "player", actor, cause }: {
    authority?: "player" | "rules";
    actor: SeatId | null;
    cause: EventCause;
  },
): GameEvent[] {
  const previous = run.state;
  const resolution = resolvePrimitive(previous, move, authority);
  run.state = {
    ...resolution.state,
    project: previous.project,
    turnEvents: cloneJson(previous.turnEvents ?? []),
    sequence: {
      nextEventSequence: previous.sequence.nextEventSequence,
      nextMoveSequence: previous.sequence.nextMoveSequence,
    },
  };
  return resolution.events.map((event) => emit(run, {
    type: event.type,
    actor,
    cause,
    payload: event.payload,
    visibility: event.visibility,
    viewers: event.viewers,
  }));
}

export function countIteration(run: Run): void {
  run.iterations += 1;
  if (run.iterations > automaticIterationCap(run.state.project)) {
    throw new Error("Automatic iteration cap exceeded.");
  }
}

export class Suspended extends Error {}
export class GameOver extends Error {}
