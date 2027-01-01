import type { DerivedMemo } from "./derived-memo.js";
import { projectHasTopVisible } from "./project-definitions.js";
import { eventComponentReads } from "./event-reads.js";
import { automaticIterationCap } from "./rules-schema.js";
import { resolvePrimitive } from "./primitives.js";
import type { EffectScope } from "./effects.js";
import { combineAudiences, reportMovePayloadReads } from "./read-tracker.js";
import type { ReadTracker } from "./read-tracker.js";
import type {
  ContinuationEntry,
  DerivedRunSnapshot,
  DerivedValuesMode,
  EffectNode,
  EntityId,
  EventAudience,
  EventCause,
  GameEvent,
  GameState,
  JsonObject,
  JsonValue,
  Move,
  SeatId,
  Visibility,
} from "./types.js";

const errorConstructor = Error as ErrorConstructor & { stackTraceLimit?: number | undefined };

export interface Run {
  stage: "setup" | "move" | "settle";
  state: GameState;
  events: GameEvent[];
  move: Move | null;
  entries: ContinuationEntry[];
  cursor: number;
  iterations: number;
  answer: JsonValue;
  replacement: {
    effect: EffectNode | null;
    scope: EffectScope;
    templateId: EntityId;
  } | null;
  replaceable: boolean;
  derivedBefore?: DerivedRunSnapshot;
  derivedAfter?: DerivedRunSnapshot;
  values: DerivedValuesMode;
  /** Named values and offered moves of the finished state the run starts from. */
  startMemo?: DerivedMemo;
  startState?: GameState;
  /** Expression guards of the evaluation that started a scratch run. */
  derivedStack?: readonly EntityId[];
  reads?: ReadTracker;
  /** Whether this run's project needs event-time component audiences. */
  topVisible?: boolean;
  /** Restriction while an effect with a hidden expression order is running. */
  eventAudience?: EventAudience;
  /** Audiences of events emitted under that restriction, for nested windows. */
  orderAudiences?: Map<number, EventAudience>;
}

export function createRun(
  stage: Run["stage"],
  state: GameState,
  move: Move | null,
  entries: ContinuationEntry[],
  values: DerivedValuesMode = "all",
): Run {
  const { turnEvents, ...rest } = state;
  const nextState: GameState = {
    ...rest,
    ...(turnEvents === undefined ? {} : { turnEvents: [...turnEvents] }),
  };
  return {
    stage,
    state: nextState,
    events: [],
    move,
    entries: [...entries],
    cursor: 0,
    iterations: 0,
    answer: null,
    replacement: null,
    replaceable: false,
    values,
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

function appendEvent(run: Run, event: GameEvent): void {
  run.events.push(event);
  run.state.turnEvents ??= [];
  run.state.turnEvents.push(event);
  run.state.sequence = {
    ...run.state.sequence,
    nextEventSequence: event.sequence + 1,
  };
}

function topVisibleForRun(run: Run): boolean {
  return run.topVisible ??= projectHasTopVisible(run.state.project);
}

export function emit(run: Run, input: EmitEvent): GameEvent {
  // A prompt belongs to its asked seat, even when its order read is hidden.
  const eventAudience = run.eventAudience !== undefined &&
    run.eventAudience.visibility !== "public" && !input.type.startsWith("decision.")
    ? run.eventAudience
    : undefined;
  const visibility = eventAudience === undefined
    ? { visibility: input.visibility ?? "public", viewers: input.viewers ?? [] }
    : combineAudiences({
      visibility: input.visibility ?? "public",
      viewers: input.viewers ?? [],
    }, eventAudience)!;
  const componentReads = run.topVisible === false
    ? undefined
    : eventComponentReads(run.state, input.payload, input.cause, () => topVisibleForRun(run));
  const event: GameEvent = {
    sequence: run.state.sequence.nextEventSequence,
    actor: input.actor,
    type: input.type,
    cause: input.cause,
    payload: input.payload,
    visibility: visibility.visibility,
    viewers: visibility.viewers,
    ...(componentReads === undefined ? {} : { componentReads }),
  };
  if (eventAudience !== undefined && eventAudience.visibility !== "public") {
    run.orderAudiences ??= new Map();
    run.orderAudiences.set(event.sequence, {
      visibility: event.visibility,
      viewers: [...event.viewers],
    });
  }
  appendEvent(run, event);
  return event;
}

/** Replay a recorded event without assigning a new sequence or cause. */
export function emitRecorded(run: Run, event: GameEvent): void {
  const expected = run.state.sequence.nextEventSequence;
  if (event.sequence !== expected) {
    throw new Error(`Replay divergence: expected event sequence ${expected}, got ${event.sequence}.`);
  }
  if (run.eventAudience !== undefined && run.eventAudience.visibility !== "public" &&
    event.visibility !== "public") {
    run.orderAudiences ??= new Map();
    run.orderAudiences.set(event.sequence, {
      visibility: event.visibility,
      viewers: [...event.viewers],
    });
  }
  appendEvent(run, event);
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
  reportMovePayloadReads(previous, move.payload, run.reads);
  const resolution = resolvePrimitive(previous, move, authority);
  run.state = {
    ...resolution.state,
    project: previous.project,
    ...(previous.turnEvents === undefined ? {} : { turnEvents: previous.turnEvents }),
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

export class Suspended extends Error {
  constructor(message?: string) {
    const stackTraceLimit = errorConstructor.stackTraceLimit;
    errorConstructor.stackTraceLimit = 0;
    try { super(message); } finally { errorConstructor.stackTraceLimit = stackTraceLimit; }
  }
}

export class GameOver extends Error {
  constructor(message?: string) {
    const stackTraceLimit = errorConstructor.stackTraceLimit;
    errorConstructor.stackTraceLimit = 0;
    try { super(message); } finally { errorConstructor.stackTraceLimit = stackTraceLimit; }
  }
}
