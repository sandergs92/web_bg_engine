import { apply, legalMoves } from "../src/index.js";
import type { GameEvent, GameState, Move } from "../src/index.js";
import { attribute, cardAttribute, hand, start, zone } from "./regicideFixtures.js";

type Candidate = { moves: Move[]; state: GameState; score: number };

function actor(state: GameState): string {
  const seat = state.pendingDecision?.seatId ?? attribute(state, "currentSeat");
  if (typeof seat !== "string" || seat.length === 0) {
    throw new Error("Regicide has no seat to act.");
  }
  return seat;
}

function numberAttribute(state: GameState, id: string): number {
  const value = attribute(state, id);
  if (typeof value !== "number") throw new Error(`Missing numeric attribute ${id}.`);
  return value;
}

function cardValue(state: GameState, id: string): number {
  const value = cardAttribute(state, id, "value");
  if (typeof value !== "number") throw new Error(`Missing value for ${id}.`);
  return value;
}

function cardSuit(state: GameState, id: string): string {
  const value = cardAttribute(state, id, "suit");
  return typeof value === "string" ? value : "";
}

function handValue(state: GameState, seatId: string): number {
  return hand(state, seatId).reduce((sum, id) => sum + cardValue(state, id), 0);
}

function enemyId(state: GameState): string | undefined {
  return zone(state, "enemy").componentIds.at(-1);
}

function incomingDamage(state: GameState): number {
  const id = enemyId(state);
  if (id === undefined) return 0;
  const attack = cardAttribute(state, id, "attack");
  if (typeof attack !== "number") throw new Error(`Missing attack for ${id}.`);
  const activeShields = numberAttribute(state, "spadesPlayed");
  const immune = cardSuit(state, id) === "spades" && attribute(state, "immunityCancelled") !== true;
  return Math.max(0, attack - (immune ? 0 : activeShields));
}

function sameMove(left: Move, right: Move): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function offeredMove(offered: readonly Move[], move: Move | undefined): Move {
  if (move === undefined) throw new Error("No Regicide move was selected.");
  const found = offered.find((candidate) => candidate === move || sameMove(candidate, move));
  if (found === undefined) throw new Error("The chosen Regicide move is not legal.");
  return found;
}

function isDamagePrompt(state: GameState): boolean {
  const pending = state.pendingDecision;
  return (
    pending?.required === true &&
    pending.options.length > 0 &&
    pending.options.every(
      (move) => move.type === "component.move" && move.payload.toZoneId === "discard-pile",
    )
  );
}

function isAttackPrompt(state: GameState): boolean {
  return state.pendingDecision?.options.some((move) => move.type === "attack.done") === true;
}

/** Choose a subset with the least damage overpayment, then preserve high cards. */
function paymentSubset(state: GameState): string[] {
  const ids = hand(state, actor(state));
  const owed = numberAttribute(state, "owed");
  let best: { ids: string[]; sum: number; maximum: number } | null = null;
  for (let mask = 1; mask < 2 ** ids.length; mask += 1) {
    const selected = ids.filter((_, index) => (mask & (1 << index)) !== 0);
    const sum = selected.reduce((total, id) => total + cardValue(state, id), 0);
    if (sum < owed) continue;
    const maximum = Math.max(...selected.map((id) => cardValue(state, id)));
    if (
      best === null ||
      sum < best.sum ||
      (sum === best.sum && maximum < best.maximum) ||
      (sum === best.sum && maximum === best.maximum && selected.length < best.ids.length) ||
      (sum === best.sum &&
        maximum === best.maximum &&
        selected.length === best.ids.length &&
        JSON.stringify(selected) < JSON.stringify(best.ids))
    ) {
      best = { ids: selected, sum, maximum };
    }
  }
  return (
    best?.ids ?? [...ids].sort((left, right) => cardValue(state, right) - cardValue(state, left))
  );
}

function choosePayment(state: GameState, offered: readonly Move[]): Move {
  const subset = new Set(paymentSubset(state));
  const chosen = offered.find(
    (move) =>
      move.type === "component.move" &&
      typeof move.payload.componentId === "string" &&
      subset.has(move.payload.componentId),
  );
  return offeredMove(offered, chosen ?? offered[0]);
}

function shouldFlip(state: GameState): boolean {
  const pending = state.pendingDecision;
  const owed =
    pending !== null && typeof attribute(state, "owed") === "number"
      ? numberAttribute(state, "owed")
      : incomingDamage(state);
  return handValue(state, actor(state)) < owed;
}

/** Resolve payment and optional solo flips without entering another attack. */
function settle(state: GameState, moves: Move[]): { state: GameState; moves: Move[] } {
  let current = state;
  const recorded = [...moves];
  for (let step = 0; step < 30; step += 1) {
    const pending = current.pendingDecision;
    if (current.status === "ended" || pending === null || isAttackPrompt(current)) break;
    const offered = legalMoves(current, pending.seatId);
    let move: Move | undefined;
    if (isDamagePrompt(current)) move = choosePayment(current, offered);
    else if (offered.some((candidate) => candidate.type === "jester.flip")) {
      move = shouldFlip(current)
        ? offered.find((candidate) => candidate.type === "jester.flip")
        : offered.find((candidate) => candidate.type === "decision.decline");
    } else if (offered.some((candidate) => candidate.type === "decision.decline")) {
      move = offered.find((candidate) => candidate.type === "decision.decline");
    }
    if (move === undefined) break;
    const result = apply(current, move);
    recorded.push(move);
    current = result.state;
  }
  return { state: current, moves: recorded };
}

function attackCards(state: GameState, moves: readonly Move[]): string[] {
  const ids = [...zone(state, "attack").componentIds];
  for (const move of moves) {
    if (
      move.type === "component.move" &&
      move.payload.toZoneId === "attack" &&
      typeof move.payload.componentId === "string"
    )
      ids.push(move.payload.componentId);
  }
  return ids;
}

function positionScore(before: GameState, after: GameState, moves: readonly Move[]): number {
  if (after.status === "ended") return attribute(after, "won") === true ? 1_000_000 : -1_000_000;
  const oldEnemy = enemyId(before);
  const newEnemy = enemyId(after);
  const defeated = oldEnemy !== undefined && oldEnemy !== newEnemy;
  const oldHealth =
    oldEnemy === undefined ? 0 : (cardAttribute(before, oldEnemy, "health") as number);
  const oldDamage = numberAttribute(before, "damageDealt");
  const newDamage = numberAttribute(after, "damageDealt");
  const damage = defeated ? oldHealth : Math.max(0, newDamage - oldDamage);
  const oldRemaining =
    zone(before, "castle-deck").componentIds.length + (oldEnemy === undefined ? 0 : 1);
  const newRemaining =
    zone(after, "castle-deck").componentIds.length + (newEnemy === undefined ? 0 : 1);
  const current = String(attribute(after, "currentSeat"));
  const currentHand = handValue(after, current);
  const owed = incomingDamage(after);
  const cards = attackCards(before, moves);
  const attack = cards.reduce((sum, id) => sum + cardValue(before, id), 0);
  const enemySuit = oldEnemy === undefined ? "" : cardSuit(before, oldEnemy);
  const cancelled = attribute(before, "immunityCancelled") === true;
  let score = (oldRemaining - newRemaining) * 100_000 + damage * 100;
  score += currentHand * 2 + hand(after, current).length * 4;
  score -= Math.max(0, owed - currentHand) * 80;
  score += numberAttribute(after, "spadesPlayed") * 3;
  score += zone(after, "tavern-deck").componentIds.length * 0.2;
  score += zone(after, "discard-pile").componentIds.length * 0.1;
  if (
    defeated &&
    oldEnemy !== undefined &&
    zone(after, "tavern-deck").componentIds.includes(oldEnemy)
  ) {
    score += 500;
  }
  if (enemySuit !== "clubs" || cancelled) score += attack * 2;
  if (enemySuit !== "spades" || cancelled) score += attack * 3;
  if (enemySuit !== "diamonds" || cancelled)
    score += attack * (hand(after, current).length < 5 ? 2 : 0.5);
  if (
    (enemySuit !== "hearts" || cancelled) &&
    zone(before, "discard-pile").componentIds.length >
      zone(before, "tavern-deck").componentIds.length
  )
    score += attack * 2;
  return score;
}

function candidate(before: GameState, settled: { state: GameState; moves: Move[] }): Candidate {
  return { ...settled, score: positionScore(before, settled.state, settled.moves) };
}

function bestOf(candidates: Candidate[]): Candidate | undefined {
  return [...candidates].sort(
    (left, right) =>
      right.score - left.score ||
      JSON.stringify(left.moves).localeCompare(JSON.stringify(right.moves)),
  )[0];
}

function completeAttacks(
  before: GameState,
  state: GameState,
  moves: Move[],
  output: Candidate[],
): void {
  const pending = state.pendingDecision;
  if (pending === null || !isAttackPrompt(state)) {
    output.push(candidate(before, settle(state, moves)));
    return;
  }
  const offered = legalMoves(state, pending.seatId);
  const done = offered.find((move) => move.type === "attack.done");
  if (done !== undefined) {
    const result = apply(state, done);
    output.push(candidate(before, settle(result.state, [...moves, done])));
  }
  for (const move of offered) {
    if (move.type !== "component.move") continue;
    const result = apply(state, move);
    completeAttacks(before, result.state, [...moves, move], output);
  }
}

function bestAttack(state: GameState): Candidate | undefined {
  const seat = actor(state);
  const offered = legalMoves(state, seat);
  const output: Candidate[] = [];
  for (const move of offered) {
    if (move.type !== "component.move") continue;
    const result = apply(state, move);
    if (isAttackPrompt(result.state)) completeAttacks(state, result.state, [move], output);
    else output.push(candidate(state, settle(result.state, [move])));
  }
  return bestOf(output);
}

function bestCompletion(state: GameState): Candidate | undefined {
  const output: Candidate[] = [];
  completeAttacks(state, state, [], output);
  return bestOf(output);
}

function chooseSeat(state: GameState, offered: readonly Move[]): Move {
  const choices = offered.filter((move) => move.type === "seat.choose");
  const ranked = [...choices].sort((left, right) => {
    const leftSeat = String(left.payload.seatId);
    const rightSeat = String(right.payload.seatId);
    return (
      handValue(state, rightSeat) - handValue(state, leftSeat) || leftSeat.localeCompare(rightSeat)
    );
  });
  return offeredMove(offered, ranked[0]);
}

/** A deterministic, full-information heuristic used only by the Regicide tests. */
export function chooseRegicideMove(state: GameState): Move {
  const seat = actor(state);
  const offered = legalMoves(state, seat);
  if (offered.length === 0) throw new Error(`No legal Regicide move for ${seat}.`);
  if (isDamagePrompt(state)) return choosePayment(state, offered);
  if (isAttackPrompt(state)) {
    const best = bestCompletion(state);
    if (best !== undefined) return offeredMove(offered, best.moves[0]);
  }
  if (offered.some((move) => move.type === "seat.choose")) return chooseSeat(state, offered);
  if (offered.some((move) => move.type === "jester.flip")) {
    if (shouldFlip(state))
      return offeredMove(
        offered,
        offered.find((move) => move.type === "jester.flip"),
      );
    const decline = offered.find((move) => move.type === "decision.decline");
    if (decline !== undefined) return decline;
  }
  if (
    state.pendingDecision === null &&
    offered.some((move) => move.type === "jester.flip") &&
    shouldFlip(state)
  )
    return offered.find((move) => move.type === "jester.flip")!;
  const best = bestAttack(state);
  if (best !== undefined && best.moves[0] !== undefined) return offeredMove(offered, best.moves[0]);
  return offered.find((move) => move.type !== "turn.yield") ?? offered[0]!;
}

/** A deliberately losing policy: the first seat plays, the other seat yields. */
export function chooseStuckMove(state: GameState): Move {
  const seat = actor(state);
  const offered = legalMoves(state, seat);
  if (isDamagePrompt(state)) {
    const options = offered.filter((move) => move.type === "component.move");
    return [...options].sort(
      (left, right) =>
        cardValue(state, String(right.payload.componentId)) -
        cardValue(state, String(left.payload.componentId)),
    )[0]!;
  }
  if (isAttackPrompt(state))
    return offeredMove(
      offered,
      offered.find((move) => move.type === "attack.done"),
    );
  if (seat === "s1") {
    const play = offered.find((move) => move.type === "component.move");
    if (play !== undefined) return play;
  } else {
    const yieldMove = offered.find((move) => move.type === "turn.yield");
    if (yieldMove !== undefined) return yieldMove;
  }
  return offered.find((move) => move.type !== "turn.yield") ?? offered[0]!;
}

export function playRegicide(
  count: number,
  seed: number,
  choose: (state: GameState) => Move = chooseRegicideMove,
): { state: GameState; moves: Move[]; events: GameEvent[] } {
  const initial = start(count, seed);
  let state = initial.state;
  const moves: Move[] = [];
  const events = [...initial.events];
  while (state.status !== "ended") {
    if (moves.length >= 1000) throw new Error(`Regicide game exceeded 1000 moves (seed ${seed}).`);
    const move = choose(state);
    const result = apply(state, move);
    if (
      result.events.some(
        (event) => event.type === "move.rejected" || event.type === "move.cancelled",
      )
    ) {
      throw new Error(`Regicide chooser returned an illegal move (seed ${seed}).`);
    }
    moves.push(move);
    events.push(...result.events);
    state = result.state;
  }
  return { state, moves, events };
}
