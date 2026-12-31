import type { EntityId, GameState } from "@web-bg/engine";

const BACK_PREFIX = "\u0000back:";

export function backPieceKey(zoneId: EntityId, index: number): string {
  return `${BACK_PREFIX}${zoneId}:${index}`;
}

/** Resolve an opaque back key without putting the component ID in the scene or DOM. */
export function resolvePieceKey(state: GameState, key: string): EntityId | null {
  if (!key.startsWith(BACK_PREFIX)) return key;
  const body = key.slice(BACK_PREFIX.length);
  const split = body.lastIndexOf(":");
  if (split <= 0) return null;
  const zone = state.zones.find((candidate) => candidate.id === body.slice(0, split));
  const index = Number(body.slice(split + 1));
  if (!Number.isInteger(index) || index < 0) return null;
  return zone?.componentIds[index] ?? null;
}
