import type { ApplyResult, GameEvent, GameState, Move } from "./types.js";

/** Clone through JSON so no returned transaction retains mutable input data. */
function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function assertResolverMetadata(before: GameState, resolution: ApplyResult): void {
  const start = before.sequence.nextEventSequence;
  const sequence = resolution.state.sequence;
  if (sequence.nextMoveSequence !== before.sequence.nextMoveSequence + 1) {
    throw new Error(
      `Resolver nextMoveSequence ${sequence.nextMoveSequence} must equal before + 1 (${before.sequence.nextMoveSequence + 1}).`,
    );
  }
  if (resolution.events.length === 0) {
    throw new Error("Resolver must return a nonempty event list.");
  }
  resolution.events.forEach((event, index) => {
    if (event.sequence !== start + index) {
      throw new Error(
        `Resolver event ${index} has sequence ${event.sequence}; expected ${start + index} (events must be contiguous).`,
      );
    }
  });
  if (sequence.nextEventSequence !== start + resolution.events.length) {
    throw new Error(
      `Resolver nextEventSequence ${sequence.nextEventSequence} must equal before + event count (${start + resolution.events.length}).`,
    );
  }
}

/** Add the public move envelope without spending either sequence twice. */
export function acceptMove(
  before: GameState,
  move: Move,
  resolution: ApplyResult,
): ApplyResult {
  assertResolverMetadata(before, resolution);
  const start = before.sequence.nextEventSequence;
  const hidden = resolution.events.some(
    (event) => event.visibility === "hidden-from-all",
  );
  const ownerOnly = resolution.events.filter(
    (event) => event.visibility === "owner-only",
  );
  const visibility: GameEvent["visibility"] = hidden
    ? "hidden-from-all"
    : ownerOnly.length > 0
      ? "owner-only"
      : "public";
  const viewers: GameEvent["viewers"] = [];
  if (!hidden && ownerOnly.length > 0) {
    for (const event of ownerOnly) {
      for (const viewer of event.viewers) {
        if (!viewers.includes(viewer)) viewers.push(viewer);
      }
    }
  }

  const events = resolution.events.map((event) => {
    const cloned = cloneJson(event);
    cloned.sequence += 1;
    const parent = event.cause.parentSequence;
    cloned.cause.parentSequence =
      parent === null
        ? start
        : resolution.events.some((candidate) => candidate.sequence === parent)
          ? parent + 1
          : parent;
    return cloned;
  });
  const state = cloneJson(resolution.state);
  state.sequence = {
    nextEventSequence: resolution.state.sequence.nextEventSequence + 1,
    nextMoveSequence: resolution.state.sequence.nextMoveSequence,
  };
  return {
    state,
    events: [
      {
        sequence: start,
        actor: move.actor,
        type: "move.applied",
        cause: {
          moveId: move.id,
          clauseId: null,
          effectId: null,
          parentSequence: null,
        },
        payload: { moveType: move.type },
        visibility,
        viewers,
      },
      ...events,
    ],
  };
}

/** Roll back all game data while retaining an actor-visible rejection event. */
export function rejectMove(
  state: GameState,
  move: Move,
  reason: string,
): ApplyResult {
  const nextState = cloneJson(state);
  nextState.sequence = {
    nextEventSequence: state.sequence.nextEventSequence + 1,
    nextMoveSequence: state.sequence.nextMoveSequence + 1,
  };
  return {
    state: nextState,
    events: [
      {
        sequence: state.sequence.nextEventSequence,
        actor: move.actor,
        type: "move.rejected",
        cause: {
          moveId: move.id,
          clauseId: null,
          effectId: null,
          parentSequence: null,
        },
        payload: { moveType: move.type, reason },
        visibility: "owner-only",
        viewers: [move.actor],
      },
    ],
  };
}
