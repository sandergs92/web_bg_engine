import { matchOfferedMove } from "./selections.js";
import { emit, emitRecorded, Suspended } from "./runtime.js";
import type { Run } from "./runtime.js";
import type { EventCause, Move, SeatId } from "./types.js";

export interface PromptRequest {
  seatId: SeatId;
  prompt: string;
  required: boolean;
  options: Move[];
  cause: EventCause;
}

/** Ask a seat for an answer, replaying answers and rejections already recorded. */
export function askPrompt(run: Run, request: PromptRequest): Move | null {
  const seats = run.state.seats.filter((seat) => seat.id === request.seatId);
  if (seats.length !== 1) {
    throw new Error(seats.length === 0
      ? `Unknown prompt seat "${request.seatId}".`
      : `Ambiguous prompt seat "${request.seatId}".`);
  }
  if (request.options.length === 0) {
    if (request.required) throw new Error(`Prompt for seat "${request.seatId}" has no legal option.`);
    run.answer = { declined: true };
    return null;
  }

  const decisionId = `decision:${run.state.sequence.nextEventSequence}`;
  const prompted = emit(run, {
    type: "decision.prompted",
    actor: request.seatId,
    cause: request.cause,
    payload: { decisionId, seatId: request.seatId, prompt: request.prompt, required: request.required },
    visibility: "owner-only",
    viewers: [request.seatId],
  });

  while (run.cursor < run.entries.length) {
    const entry = run.entries[run.cursor]!;
    if (entry.kind === "rejected") {
      for (const recorded of entry.events) {
        emitRecorded(run, recorded);
      }
      run.cursor += 1;
      continue;
    }

    run.cursor += 1;
    const declined = entry.move.type === "decision.decline";
    let selected: Move | null = null;
    if (!declined) {
      for (const option of request.options) {
        selected = matchOfferedMove(option, entry.move);
        if (selected !== null) break;
      }
      if (selected === null) throw new Error("Replay divergence: unknown prompt answer.");
    }
    emit(run, {
      type: "decision.answered",
      actor: request.seatId,
      cause: { ...prompted.cause, parentSequence: prompted.sequence },
      payload: { decisionId, seatId: request.seatId, moveType: entry.move.type, declined },
      visibility: "owner-only",
      viewers: [request.seatId],
    });
    run.answer = declined ? { declined: true } : selected!.payload;
    return declined ? null : selected;
  }

  run.state.pendingDecision = {
    id: decisionId,
    kind: "prompt",
    seatId: request.seatId,
    moveId: run.move?.id ?? null,
    cause: request.cause,
    options: request.options,
    prompt: request.prompt,
    required: request.required,
  };
  throw new Suspended();
}
