import { rejectMove } from "./events.js";
import { isPrimitiveMove, resolvePrimitive, resolverReason } from "./primitives.js";
import { createRun, emit, performMove } from "./runtime.js";
import type { ApplyResult, GameEvent, GameState, Move, Project, SeatId, Visibility } from "./types.js";

export function usesRuleRuntime(project: Project): boolean {
  return project.phases.length > 0 || project.coreActions.length > 0 ||
    project.standingRules.length > 0 || project.derivedValues.length > 0 ||
    project.effectTemplates.some((template) => template.trigger !== undefined);
}

export function rejectRuntimeMove(state: GameState, move: Move, reason: string): ApplyResult {
  const rejection = rejectMove(state, move, reason).events[0]!;
  const run = createRun("move", state, null, []);
  run.state.sequence = { ...run.state.sequence, nextMoveSequence: state.sequence.nextMoveSequence + 1 };
  emit(run, rejection);
  return { state: run.state, events: run.events };
}

function envelopeVisibility(events: readonly GameEvent[]): { visibility: Visibility; viewers: SeatId[] } {
  if (events.some((event) => event.visibility === "hidden-from-all")) {
    return { visibility: "hidden-from-all", viewers: [] };
  }
  const ownerOnly = events.filter((event) => event.visibility === "owner-only");
  if (ownerOnly.length === 0) return { visibility: "public", viewers: [] };
  const viewers: SeatId[] = [];
  for (const event of ownerOnly) {
    for (const viewer of event.viewers) {
      if (!viewers.includes(viewer)) viewers.push(viewer);
    }
  }
  return { visibility: "owner-only", viewers };
}

export function runMove(state: GameState, move: Move): ApplyResult {
  if (!isPrimitiveMove(move.type)) {
    return rejectRuntimeMove(state, move, "Unsupported move type.");
  }
  try {
    // The pure resolver result determines the envelope before emission.
    const resolution = resolvePrimitive(state, move);
    const visibility = envelopeVisibility(resolution.events);
    const cause = { moveId: move.id, clauseId: null, effectId: null };
    const run = createRun("move", state, move, []);
    run.state.sequence = { ...run.state.sequence, nextMoveSequence: state.sequence.nextMoveSequence + 1 };
    const applied = emit(run, {
      type: "move.applied",
      actor: move.actor,
      cause: { ...cause, parentSequence: null },
      payload: { moveType: move.type },
      visibility: visibility.visibility,
      viewers: visibility.viewers,
    });
    performMove(run, move, {
      authority: "player",
      actor: move.actor,
      cause: { ...cause, parentSequence: applied.sequence },
    });
    return { state: run.state, events: run.events };
  } catch (error) {
    return rejectRuntimeMove(state, move, resolverReason(error));
  }
}
