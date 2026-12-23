import { resolveAttributeSet, resolveAttributeTransfer } from "./attributes.js";
import { acceptMove, rejectMove } from "./events.js";
import { resolveZoneMove } from "./zones.js";
import { resolveZoneShuffle } from "./random-actions.js";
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

type Resolver = (state: GameState, move: Move) => ApplyResult;

/** Convert resolver diagnostics to fixed, non-sensitive public categories. */
function resolverReason(error: unknown): string {
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (message.includes("insufficient")) return "insufficient";
  if (message.includes("per-seat hand") || message.includes("hand access")) return "hand access";
  if (message.includes("descendant") || message.includes("cyclic") || message.includes("cycle")) return "descendant/cycle";
  if (
    message.includes("position") ||
    message.includes("cell") ||
    message.includes("placement") ||
    message.includes("grid") ||
    message.includes("pool") ||
    message.includes("componentid") ||
    message.includes("tozoneid")
  ) return "placement";
  if (message.includes("safe integer") || message.includes("non-integer")) return "safe integer";
  if (message.includes("unknown") || message.includes("ambiguous")) return "unknown/ambiguous";
  if (message.includes("already") || message.includes("no-op")) return "no-op";
  return "resolver refused";
}

/** Validate and dispatch one primitive move as an atomic public transaction. */
export function apply(state: GameState, move: Move): ApplyResult {
  try {
    validateMove(state, move);
  } catch {
    return rejectMove(state, move, "Invalid move structure or actor.");
  }

  let resolver: Resolver;
  switch (move.type) {
    case "component.move":
      resolver = resolveZoneMove;
      break;
    case "attribute.set":
      resolver = resolveAttributeSet;
      break;
    case "attribute.transfer":
      resolver = resolveAttributeTransfer;
      break;
    case "zone.shuffle":
      resolver = resolveZoneShuffle;
      break;
    default:
      return rejectMove(state, move, "Unsupported move type.");
  }

  let resolution: ApplyResult;
  try {
    resolution = resolver(state, move);
  } catch (error) {
    return rejectMove(state, move, resolverReason(error));
  }

  try {
    return acceptMove(state, move, resolution);
  } catch {
    return rejectMove(state, move, "Move envelope failed; rolled back.");
  }
}
