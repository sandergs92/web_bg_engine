import { componentsWithIdIndexed } from "./component-index.js";
import { componentAudience } from "./read-tracker.js";
import type {
  ComponentRead,
  EventCause,
  GameState,
  JsonObject,
} from "./types.js";

/** Capture component audiences when an event is emitted for topVisible redaction. */
export function eventComponentReads(
  state: GameState,
  payload: JsonObject,
  cause: EventCause,
  topVisible: boolean | (() => boolean),
): ComponentRead[] | undefined {
  // Asked first, so that other projects do not pay for the search.
  const enabled = typeof topVisible === "function" ? topVisible() : topVisible;
  if (!enabled) return undefined;
  const ids = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      ids.add(value);
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item);
    } else if (typeof value === "object" && value !== null) {
      for (const [key, item] of Object.entries(value)) {
        visit(key);
        visit(item);
      }
    }
  };
  visit(payload);
  if (cause.componentId != null) ids.add(cause.componentId);
  if (ids.size === 0) return undefined;
  const reads: ComponentRead[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    for (const component of componentsWithIdIndexed(state.components, id)) {
      const key = JSON.stringify([component.id, component.zoneId]);
      if (seen.has(key)) continue;
      seen.add(key);
      reads.push({
        componentId: component.id,
        zoneId: component.zoneId,
        audience: componentAudience(state, component.id),
      });
    }
  }
  return reads.length === 0 ? undefined : reads;
}
