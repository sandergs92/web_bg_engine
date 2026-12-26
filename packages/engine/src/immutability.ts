import type { ApplyResult } from "./types.js";

let enabled = false;

/** Enable or disable freezing at the engine's public result boundaries. */
export function setImmutabilityGuard(value: boolean): void {
  enabled = value;
}

export function immutabilityGuardEnabled(): boolean {
  return enabled;
}

function deepFreeze(value: unknown): void {
  // The guard freezes every record it encounters all the way down.
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
}

/** Freeze returned data when the guard is enabled. */
export function guardResult(result: ApplyResult): ApplyResult {
  if (!enabled) return result;
  deepFreeze(result.state);
  deepFreeze(result.events);
  return result;
}

const frozenWrite = /read.only|not extensible|Cannot (delete|redefine) property|can't (delete|define|redefine)/i;

/**
 * The engine turns errors into refused moves. A write to frozen data is a
 * mistake in the engine, never a refusal, so with the guard on it stays loud.
 */
export function rethrowFrozenWrite(error: unknown): void {
  if (enabled && error instanceof TypeError && frozenWrite.test(error.message)) throw error;
}
