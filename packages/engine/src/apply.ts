import { acceptMove, rejectMove } from "./events.js";
import { guardResult, rethrowFrozenWrite } from "./immutability.js";
import { isPrimitiveMove, resolvePrimitive, resolverReason } from "./primitives.js";
import { answerDecision, rejectAnswer, rejectRuntimeMove, runMove, usesRuleRuntime } from "./transaction.js";
import type { RunBody } from "./transaction.js";
import type {
  ApplyOptions,
  ApplyResult,
  DerivedValuesMode,
  GameState,
  Move,
} from "./types.js";

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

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
  if (Object.prototype.hasOwnProperty.call(move, "label") &&
    (typeof move.label !== "string" || move.label.length === 0)) {
    throw new Error("Move label must be a non-empty string.");
  }
}

/** Validate and dispatch one move as an atomic public transaction. */
export function apply(
  state: GameState,
  move: Move,
  options: ApplyOptions = {},
): ApplyResult {
  const mode = options.values ?? "all";
  return guardResult(applyWithBodyImpl(state, move, undefined, mode));
}

/** Internal: `body` replaces the registered run body when a decision resumes. */
export function applyWithBody(
  state: GameState,
  move: Move,
  body?: RunBody,
  options: ApplyOptions = {},
): ApplyResult {
  const mode = options.values ?? "all";
  return guardResult(applyWithBodyImpl(state, move, body, mode));
}

function applyWithBodyImpl(
  state: GameState,
  move: Move,
  body?: RunBody,
  mode: DerivedValuesMode = "all",
): ApplyResult {
  const runtime = usesRuleRuntime(state.project);
  const reject = (reason: string): ApplyResult => {
    if (state.pendingDecision?.continuation) return rejectAnswer(state, move, reason);
    return runtime ? rejectRuntimeMove(state, move, reason) : rejectMove(state, move, reason);
  };
  try {
    validateMove(state, move);
    // The caller may change its own move object later.
    move = cloneJson(move);
  } catch {
    return reject("Invalid move structure or actor.");
  }

  if (state.status === "ended") return reject("Game has ended.");
  if (state.pendingDecision?.continuation) return answerDecision(state, move, body, mode);
  if (runtime) return runMove(state, move, mode);

  if (!isPrimitiveMove(move.type)) return reject("Unsupported move type.");

  let resolution: ApplyResult;
  try {
    resolution = resolvePrimitive(state, move);
  } catch (error) {
    rethrowFrozenWrite(error);
    return reject(resolverReason(error));
  }

  try {
    return acceptMove(state, move, resolution);
  } catch {
    return reject("Move envelope failed; rolled back.");
  }
}
