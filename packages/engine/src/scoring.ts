import { GameOver, emit } from "./runtime.js";
import type { Run } from "./runtime.js";
import type { EventCause } from "./types.js";

/** Finish the run without turning the end of a game into a rejected move. */
export function finishGame(run: Run, reason: string, cause?: EventCause): never {
  run.state.status = "ended";
  run.state.endReason = reason;
  delete run.state.phaseRequest;
  const scoring = run.state.project.scoring;
  const eventCause: EventCause = cause ?? {
    moveId: run.move?.id ?? null,
    clauseId: null,
    effectId: null,
    parentSequence: null,
    ...(scoring === undefined ? {} : { rule: { kind: "scoring", id: scoring.sourceId } }),
  };
  emit(run, {
    type: "game.ended",
    actor: null,
    cause: eventCause,
    payload: { reason, ranking: run.state.ranking ?? [] },
  });
  throw new GameOver();
}
