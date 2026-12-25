import { resolveAttributeSet, resolveAttributeTransfer } from "./attributes.js";
import { resolveZoneShuffle } from "./random-actions.js";
import { resolveZoneMove } from "./zones.js";
import type { ApplyResult, GameState, Move } from "./types.js";

/** Return whether a move type has a primitive resolver. */
export function isPrimitiveMove(type: string): boolean {
  return (
    type === "component.move" ||
    type === "attribute.set" ||
    type === "attribute.transfer" ||
    type === "zone.shuffle"
  );
}

/** Dispatch a primitive without adding the public move envelope. */
export function resolvePrimitive(
  state: GameState,
  move: Move,
  authority: "player" | "rules" = "player",
): ApplyResult {
  switch (move.type) {
    case "component.move":
      return resolveZoneMove(state, move, authority);
    case "attribute.set":
      return resolveAttributeSet(state, move, authority);
    case "attribute.transfer":
      return resolveAttributeTransfer(state, move, authority);
    case "zone.shuffle":
      return resolveZoneShuffle(state, move, authority);
    default:
      throw new Error(`Unsupported move type "${move.type}".`);
  }
}

/** Convert resolver diagnostics to fixed, non-sensitive public categories. */
export function resolverReason(error: unknown): string {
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
