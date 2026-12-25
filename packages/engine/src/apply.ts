import { acceptMove, rejectMove } from "./events.js";
import { isPrimitiveMove, resolvePrimitive, resolverReason } from "./primitives.js";
import { rejectRuntimeMove, runMove, usesRuleRuntime } from "./transaction.js";
import type { ApplyResult, GameState, Move } from "./types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateMove(state: GameState, move: unknown): asserts move is Move {
  if (!isRecord(move)) {
    throw new Error("Move must be a non-array object.");
  }
  for (const field of ["id", "type", "actor"] as const) {
    if (typeof move[field] !== "string" || move[field].length === 0) {
      throw new Error(`Move ${field} must be a non-empty string.`);
    }
  }
  const actors = state.seats.filter((seat) => seat.id === move.actor);
  if (actors.length !== 1) {
    throw new Error(
      actors.length === 0
        ? `Unknown move actor seat "${move.actor}".`
        : `Ambiguous move actor seat "${move.actor}".`,
    );
  }
  if (!isRecord(move.payload)) {
    throw new Error("Move payload must be a non-array object.");
  }
}

/** Validate and dispatch one primitive move as an atomic public transaction. */
export function apply(state: GameState, move: Move): ApplyResult {
  const runtime = usesRuleRuntime(state.project);
  const reject = (reason: string): ApplyResult =>
    runtime ? rejectRuntimeMove(state, move, reason) : rejectMove(state, move, reason);
  try {
    validateMove(state, move);
  } catch {
    return reject("Invalid move structure or actor.");
  }

  if (state.status === "ended") return reject("Game has ended.");
  if (runtime) return runMove(state, move);

  if (!isPrimitiveMove(move.type)) return reject("Unsupported move type.");

  let resolution: ApplyResult;
  try {
    resolution = resolvePrimitive(state, move);
  } catch (error) {
    return reject(resolverReason(error));
  }

  try {
    return acceptMove(state, move, resolution);
  } catch {
    return reject("Move envelope failed; rolled back.");
  }
}
