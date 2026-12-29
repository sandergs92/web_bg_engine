import { randomInteger } from "./random.js";
import type { EntityId, GeneratorState, Move, MoveSelection } from "./types.js";

export interface RandomSelectionResult {
  state: GeneratorState;
  move: Move;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepEqual(first: unknown, second: unknown): boolean {
  if (first === second) return true;
  if (
    typeof first !== "object" ||
    first === null ||
    typeof second !== "object" ||
    second === null
  ) {
    return false;
  }
  if (Array.isArray(first) || Array.isArray(second)) {
    if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) {
      return false;
    }
    return first.every((value, index) => deepEqual(value, second[index]));
  }
  const firstRecord = first as Record<string, unknown>;
  const secondRecord = second as Record<string, unknown>;
  const firstKeys = Object.keys(firstRecord);
  const secondKeys = Object.keys(secondRecord);
  return (
    firstKeys.length === secondKeys.length &&
    firstKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(secondRecord, key) &&
        deepEqual(firstRecord[key], secondRecord[key]),
    )
  );
}

function assertSelection(select: MoveSelection): void {
  if (!isRecord(select) || typeof select.field !== "string" || select.field.length === 0) {
    throw new Error("Move selection field must be a non-empty string.");
  }
  if (
    !Array.isArray(select.of) ||
    select.of.some((id) => typeof id !== "string" || id.length === 0)
  ) {
    throw new Error("Move selection of must be an array of component IDs.");
  }
  if (new Set(select.of).size !== select.of.length) {
    throw new Error("Move selection of must not contain duplicate component IDs.");
  }
  if (
    !Number.isSafeInteger(select.minimum) ||
    select.minimum < 0 ||
    !Number.isSafeInteger(select.maximum) ||
    select.maximum < select.minimum
  ) {
    throw new Error(
      "Move selection bounds must be nonnegative whole numbers with minimum <= maximum.",
    );
  }
  if ("label" in select && (typeof select.label !== "string" || select.label.length === 0)) {
    throw new Error("Move selection label must be a non-empty string.");
  }
}

/** Return the chosen IDs in the order of the offered `of` array. */
export function normalizeSelectionIds(select: MoveSelection, value: unknown): EntityId[] | null {
  assertSelection(select);
  if (!Array.isArray(value)) return null;
  const chosen = new Set<EntityId>();
  for (const id of value) {
    if (typeof id !== "string" || !select.of.includes(id) || chosen.has(id)) return null;
    chosen.add(id);
  }
  if (chosen.size < select.minimum || chosen.size > select.maximum) return null;
  return select.of.filter((id) => chosen.has(id));
}

function setPayloadField(payload: Move["payload"], field: string, value: EntityId[]): void {
  if (field === "__proto__") {
    Object.defineProperty(payload, field, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
    return;
  }
  payload[field] = value;
}

/** Put a valid choice into a move without changing any other field. */
export function withSelection(move: Move, value: unknown): Move | null {
  if (move.select === undefined) return move;
  const ids = normalizeSelectionIds(move.select, value);
  if (ids === null) return null;
  const payload = { ...move.payload };
  setPayloadField(payload, move.select.field, ids);
  return { ...move, payload };
}

/** Match a player's move to an offered move, returning its canonical selection. */
export function matchOfferedMove(offered: Move, player: Move): Move | null {
  if (offered.actor !== player.actor || offered.type !== player.type) return null;
  if (offered.select === undefined) {
    if (player.select !== undefined) return null;
    return deepEqual(offered.payload, player.payload) ? player : null;
  }
  // Selection metadata is offered data; a content-only move may omit it.
  if (player.select !== undefined && !deepEqual(offered.select, player.select)) return null;
  try {
    assertSelection(offered.select);
  } catch {
    return null;
  }
  const field = offered.select.field;
  const offeredOther = { ...offered.payload };
  const playerOther = { ...player.payload };
  delete offeredOther[field];
  delete playerOther[field];
  if (!deepEqual(offeredOther, playerOther)) return null;
  const normalized = normalizeSelectionIds(offered.select, player.payload[field]);
  if (normalized === null) return null;
  const payload = { ...player.payload };
  setPayloadField(payload, field, normalized);
  return { ...player, payload };
}

/** Use the proposed choice when valid, otherwise the first minimum IDs. */
export function legalSelection(move: Move): Move | null {
  if (move.select === undefined) return move;
  const proposed = normalizeSelectionIds(move.select, move.payload[move.select.field]);
  if (proposed !== null) return withSelection(move, proposed);
  return withSelection(move, move.select.of.slice(0, move.select.minimum));
}

/** List every allowed subset in deterministic size and `of` order. */
export function allSelections(move: Move): Move[] {
  if (move.select === undefined) return [move];
  assertSelection(move.select);
  const select = move.select;
  const result: Move[] = [];
  const maximum = Math.min(select.maximum, select.of.length);
  for (let size = select.minimum; size <= maximum; size += 1) {
    const chosen: EntityId[] = [];
    const visit = (start: number): void => {
      if (chosen.length === size) {
        const selected = withSelection(move, chosen);
        if (selected !== null) result.push(selected);
        return;
      }
      const needed = size - chosen.length;
      for (let index = start; index <= select.of.length - needed; index += 1) {
        chosen.push(select.of[index]!);
        visit(index + 1);
        chosen.pop();
      }
    };
    visit(0);
  }
  return result;
}

const GENERATOR_RANGE = 2 ** 32;

/** The number of ways to choose `size` of `count` pieces. */
function combinations(count: number, size: number): number {
  let result = 1;
  for (let step = 1; step <= size; step += 1) {
    result = (result * (count - size + step)) / step;
  }
  return Math.round(result);
}

/** How many of the remaining choices have an allowed size, with `chosen` pieces taken already. */
function remainingChoices(select: MoveSelection, remaining: number, chosen: number): number {
  let total = 0;
  const highest = Math.min(select.maximum - chosen, remaining);
  for (let size = Math.max(0, select.minimum - chosen); size <= highest; size += 1) {
    total += combinations(remaining, size);
  }
  return total;
}

/**
 * Choose uniformly among all allowed subsets and advance the supplied generator. It decides piece
 * by piece, weighing how many choices are left on each side, so it never lists the subsets.
 */
export function randomSelection(move: Move, generator: GeneratorState): RandomSelectionResult {
  const select = move.select;
  if (select === undefined) return { state: generator, move };
  assertSelection(select);
  const count = select.of.length;
  const total = remainingChoices(select, count, 0);
  if (total === 0) throw new Error("Move selection has no allowed choice.");
  // Beyond about 1,000 pieces the number of choices no longer fits a number.
  if (!Number.isFinite(total)) throw new Error("Move selection has too many pieces.");
  const chosen: EntityId[] = [];
  let state = generator;
  for (let index = 0; index < count; index += 1) {
    const left = count - index - 1;
    const taken = remainingChoices(select, left, chosen.length + 1);
    const skipped = remainingChoices(select, left, chosen.length);
    const all = taken + skipped;
    // The generator draws from at most 2^32 numbers. Beyond that the chance is off by less than
    // one in four billion.
    const range = Math.min(all, GENERATOR_RANGE);
    const threshold = all <= GENERATOR_RANGE ? taken : Math.round((taken / all) * range);
    const step = randomInteger(state, 0, range - 1);
    state = step.state;
    if (step.value < threshold) chosen.push(select.of[index]!);
  }
  return { state, move: withSelection(move, chosen)! };
}
