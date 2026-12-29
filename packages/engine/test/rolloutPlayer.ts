import {
  allSelections,
  apply,
  createGenerator,
  possibleMoves,
  randomInteger,
  randomSelection,
} from "../src/index.js";
import type {
  ApplyResult, GameEvent, GameState, GeneratorState, Move, SeatId,
} from "../src/index.js";

export interface RolloutOptions {
  rollouts: number;
  depth: number;
  evaluate?: (state: GameState, seatId: SeatId) => number;
  policy?: (state: GameState, moves: readonly Move[]) => Move | null;
}

type Choice = { move: Move; state: GameState; random: GeneratorState };

function refused(events: readonly GameEvent[]): boolean {
  return events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
}

/** Apply once and retain only moves accepted by the engine's transaction rules. */
function accepted(state: GameState, move: Move): ApplyResult | null {
  const result = apply(state, move, { values: "rules" });
  const pending = state.pendingDecision;
  if (pending?.continuation !== undefined) {
    return result.events[0]?.type === "decision.answered" ? result : null;
  }
  if (refused(result.events)) return null;
  if (pending === null) return result;
  const applied = result.events.some((event) =>
    event.type === "move.applied" || event.type === "move.replaced");
  const suspended = result.state.pendingDecision?.continuation !== undefined && !applied;
  return applied || suspended ? result : null;
}

function offered(state: GameState): { seatId: SeatId; moves: Move[] } | null {
  const pending = state.pendingDecision;
  let seatId = pending?.seatId;
  let moves = seatId === undefined ? [] : possibleMoves(state, seatId);
  if (seatId === undefined) {
    for (const seat of state.seats) {
      moves = possibleMoves(state, seat.id);
      if (moves.length > 0) {
        seatId = seat.id;
        break;
      }
    }
  }
  if (seatId === undefined) return null;
  if (pending?.required === false) {
    moves.push({ id: "decision.decline", type: "decision.decline", actor: seatId, payload: {} });
  }
  return { seatId, moves };
}

function pick(
  state: GameState,
  random: GeneratorState,
  policy: RolloutOptions["policy"],
): Choice | null {
  const offer = offered(state);
  if (offer === null || offer.moves.length === 0) return null;
  const moves = [...offer.moves];
  for (;;) {
    const policyMove = policy?.(state, moves) ?? null;
    let move: Move;
    let moveIndex = -1;
    if (policyMove === null) {
      const step = randomInteger(random, 0, moves.length - 1);
      random = step.state;
      moveIndex = step.value;
      move = moves[step.value]!;
      if (move.select !== undefined) {
        const selected = randomSelection(move, random);
        random = selected.state;
        move = selected.move;
      }
    } else {
      move = policyMove;
      moveIndex = moves.indexOf(move);
    }
    const result = accepted(state, move);
    if (result !== null) return { move, state: result.state, random };
    const index = moveIndex >= 0 ? moveIndex : moves.indexOf(move);
    if (index < 0) return null;
    moves.splice(index, 1);
    if (moves.length === 0) return null;
  }
}

function defaultEvaluate(state: GameState, seatId: SeatId): number {
  if (state.status !== "ended") return 0.5;
  const result = state.results?.[seatId];
  if (result === "win") return 1;
  if (result === "draw") return 0.5;
  if (result === "loss") return 0;
  return 0.5;
}

function rollout(
  state: GameState,
  random: GeneratorState,
  options: RolloutOptions,
  seatId: SeatId,
): { score: number; random: GeneratorState } {
  let current = state;
  let steps = 0;
  while (current.status !== "ended" && steps < options.depth) {
    const choice = pick(current, random, options.policy);
    if (choice === null) break;
    current = choice.state;
    random = choice.random;
    steps += 1;
  }
  const evaluate = options.evaluate ?? defaultEvaluate;
  return { score: evaluate(current, seatId), random };
}

export function chooseByRollout(
  state: GameState,
  random: GeneratorState,
  options: RolloutOptions,
): { move: Move; random: GeneratorState } {
  const offer = offered(state);
  if (offer === null) throw new Error("No seat has a move to choose.");
  const candidates: Array<{ move: Move; state: GameState }> = [];
  for (const offered of offer.moves) {
    for (const move of allSelections(offered)) {
      const result = accepted(state, move);
      if (result !== null) candidates.push({ move, state: result.state });
    }
  }
  if (candidates.length === 0) throw new Error(`No accepted move for ${offer.seatId}.`);
  if (candidates.length === 1) return { move: candidates[0]!.move, random };

  let best: { move: Move; score: number } | null = null;
  for (const candidate of candidates) {
    let total = 0;
    let highest = -Infinity;
    for (let index = 0; index < options.rollouts; index += 1) {
      const result = rollout(candidate.state, random, options, offer.seatId);
      random = result.random;
      total += result.score;
      highest = Math.max(highest, result.score);
    }
    const score = total / options.rollouts + highest / 2;
    if (best === null || score > best.score) best = { move: candidate.move, score };
  }
  return { move: best!.move, random };
}

export function playByRollout(
  initial: ApplyResult,
  seed: number,
  options: RolloutOptions,
  maximumMoves = 1000,
): { state: GameState; moves: Move[]; events: GameEvent[] } {
  let state = initial.state;
  let random = createGenerator(seed);
  const moves: Move[] = [];
  const events = [...initial.events];
  while (state.status !== "ended") {
    if (moves.length >= maximumMoves) {
      throw new Error(`Rollout game exceeded ${maximumMoves} moves (seed ${seed}).`);
    }
    const choice = chooseByRollout(state, random, options);
    random = choice.random;
    const result = apply(state, choice.move, { values: "rules" });
    if (refused(result.events)) throw new Error(`Rollout chose a refused move (seed ${seed}).`);
    moves.push(choice.move);
    events.push(...result.events);
    state = result.state;
  }
  return { state, moves, events };
}
