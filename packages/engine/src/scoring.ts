import { evaluateExpression } from "./derived.js";
import { DerivedMemo } from "./derived-memo.js";
import { audienceFor, CollectedReads } from "./read-tracker.js";
import { projectHasTopVisible } from "./project-definitions.js";
import type { ReadTracker } from "./read-tracker.js";
import { GameOver, emit } from "./runtime.js";
import type { Run } from "./runtime.js";
import type {
  EventAudience,
  EventCause,
  Expression,
  JsonValue,
  SeatId,
  SeatResult,
} from "./types.js";

function checkedScore(value: number | undefined, seatId: SeatId): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new RangeError(`Score for seat "${seatId}" must be a safe integer.`);
  }
  return value === 0 ? 0 : value;
}

export function rankSeats(
  seats: readonly SeatId[], scores: Record<SeatId, number>,
): { ranking: SeatId[]; ranks: Record<SeatId, number> } {
  const seatOrder = new Map(seats.map((seatId, index) => [seatId, index]));
  const ranking = [...seats].sort((left, right) => {
    const leftScore = checkedScore(scores[left], left);
    const rightScore = checkedScore(scores[right], right);
    if (leftScore !== rightScore) return leftScore > rightScore ? -1 : 1;
    return seatOrder.get(left)! - seatOrder.get(right)!;
  });
  const ranks: Record<SeatId, number> = {};
  let previousScore: number | null = null;
  let rank = 0;
  ranking.forEach((seatId, index) => {
    const score = checkedScore(scores[seatId], seatId);
    if (previousScore === null || score !== previousScore) rank = index + 1;
    ranks[seatId] = rank;
    previousScore = score;
  });
  return { ranking, ranks };
}

function evaluateForSeat(
  run: Run,
  expression: Expression,
  seatId: SeatId,
  reads?: ReadTracker,
): JsonValue {
  return evaluateExpression(expression, {
    state: run.state,
    item: { kind: "seat", id: seatId },
    derivedMemo: new DerivedMemo(),
    ...(run.derivedStack === undefined ? {} : { derivedStack: run.derivedStack }),
    ...(reads === undefined ? {} : { reads }),
  });
}

/** Seats that can see everything a score depends on may see it change. */
function scoreVisibility(
  run: Run,
  reads: CollectedReads,
  topVisible: boolean,
): EventAudience {
  return run.state.status === "ended" && !topVisible
    ? { visibility: "public", viewers: [] }
    : audienceFor(run.state, reads);
}

/** Evaluate all scores again and report whether any changed. */
export function updateScores(run: Run): boolean {
  const scoring = run.state.project.scoring;
  if (scoring === undefined) return false;

  const previousScores = run.state.scores ?? {};
  const nextScores: Record<SeatId, number> = {};
  const topVisible = projectHasTopVisible(run.state.project);
  const readsBySeat = new Map<SeatId, CollectedReads>();
  for (const seat of run.state.seats) {
    const reads = new CollectedReads(run.reads);
    readsBySeat.set(seat.id, reads);
    const value = evaluateForSeat(run, scoring.score, seat.id, reads);
    if (typeof value !== "number") {
      throw new TypeError(`Scoring score for seat "${seat.id}" must be a number.`);
    }
    nextScores[seat.id] = checkedScore(value, seat.id);
  }

  let changed = false;
  for (const seat of run.state.seats) {
    const value = nextScores[seat.id]!;
    const visibility = scoreVisibility(run, readsBySeat.get(seat.id)!, topVisible);
    const stored = previousScores[seat.id];
    const previous = typeof stored === "number" ? stored : null;
    if (previous === value) continue;
    changed = true;
    emit(run, {
      type: "score.changed",
      actor: null,
      cause: {
        moveId: run.move?.id ?? null,
        clauseId: null,
        effectId: null,
        parentSequence: null,
        rule: { kind: "scoring", id: scoring.sourceId },
      },
      payload: { seatId: seat.id, previous, value },
      visibility: visibility.visibility,
      viewers: visibility.viewers,
    });
  }

  const { ranking, ranks } = rankSeats(run.state.seats.map((seat) => seat.id), nextScores);
  run.state.scores = nextScores;
  run.state.ranking = ranking;
  run.state.ranks = ranks;
  return changed;
}

function closeOpenWindows(run: Run): void {
  const windows = [...run.state.openWindows].reverse();
  run.state.openWindows = [];
  for (const window of windows) {
    const opened = run.events.find((event) =>
      event.type === "window.opened" && event.payload.windowId === window.id
    ) ?? run.state.turnEvents?.find((event) =>
      event.type === "window.opened" && event.payload.windowId === window.id
    );
    const payload = opened?.payload ?? {
      windowId: window.id,
      windowName: window.name,
      timing: window.timing,
      moveType: window.name,
    };
    emit(run, {
      type: "window.closed",
      actor: opened?.actor ?? null,
      cause: opened === undefined
        ? { ...window.cause, parentSequence: window.eventSequence }
        : { ...opened.cause, parentSequence: opened.sequence },
      payload,
    });
  }
}

function defaultResult(run: Run, seatId: SeatId): SeatResult {
  const ranks = run.state.ranks ?? {};
  if (ranks[seatId] !== 1) return "loss";
  const winners = run.state.seats.filter((seat) => ranks[seat.id] === 1).length;
  return winners === 1 ? "win" : "draw";
}

function authoredResult(run: Run, expression: Expression, seatId: SeatId): SeatResult {
  const value = evaluateForSeat(run, expression, seatId, run.reads);
  if (value === "win" || value === "loss" || value === "draw") return value;
  throw new TypeError(`Scoring result for seat "${seatId}" must be win, loss or draw.`);
}

/** Audience of the final outcome, including its ranking and results. */
function gameEndedAudience(run: Run): EventAudience {
  const scoring = run.state.project.scoring;
  if (scoring === undefined || !projectHasTopVisible(run.state.project)) {
    return { visibility: "public", viewers: [] };
  }
  const reads = new CollectedReads(run.reads);
  try {
    for (const seat of run.state.seats) {
      evaluateForSeat(run, scoring.score, seat.id, reads);
      if (scoring.result !== undefined) {
        evaluateForSeat(run, scoring.result, seat.id, reads);
      }
    }
  } catch {
    return { visibility: "hidden-from-all", viewers: [] };
  }
  return audienceFor(run.state, reads);
}

/** Finish the run without turning the end of a game into a rejected move. */
export function finishGame(run: Run, reason: string, cause?: EventCause): never {
  run.state.status = "ended";
  run.state.endReason = reason;
  delete run.state.phaseRequest;
  const scoring = run.state.project.scoring;
  if (scoring === undefined) {
    run.state.ranking = [];
    run.state.ranks = {};
    run.state.results = {};
  } else {
    updateScores(run);
    const results: Record<SeatId, SeatResult> = {};
    for (const seat of run.state.seats) {
      results[seat.id] = scoring.result === undefined
        ? defaultResult(run, seat.id)
        : authoredResult(run, scoring.result, seat.id);
    }
    run.state.results = results;
  }

  closeOpenWindows(run);
  const eventCause: EventCause = cause ?? {
    moveId: run.move?.id ?? null,
    clauseId: null,
    effectId: null,
    parentSequence: null,
    ...(scoring === undefined ? {} : { rule: { kind: "scoring", id: scoring.sourceId } }),
  };
  emit(run, {
    ...gameEndedAudience(run),
    type: "game.ended",
    actor: null,
    cause: eventCause,
    payload: {
      reason,
      ranking: run.state.ranking ?? [],
      ranks: run.state.ranks ?? {},
      results: run.state.results ?? {},
    },
  });
  throw new GameOver();
}
