import type { EntityId } from "./types.js";

/**
 * Find the one item with an ID. A plain loop: this runs many times per move,
 * so it creates neither a list nor a message unless the lookup fails.
 */
export function requireById<T extends { id: EntityId }>(
  items: readonly T[],
  id: EntityId,
  label: string,
): T {
  let found: T | undefined;
  for (const item of items) {
    if (item.id !== id) continue;
    if (found !== undefined) throw new Error(`Ambiguous ${label} "${id}".`);
    found = item;
  }
  if (found === undefined) throw new Error(`Unknown ${label} "${id}".`);
  return found;
}
