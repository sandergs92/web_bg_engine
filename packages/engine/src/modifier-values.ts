import { reportComponentReads } from "./read-tracker.js";
import type { ReadTracker } from "./read-tracker.js";
import type {
  EntityId,
  GameState,
  JsonValue,
  ModifierInstance,
  SeatId,
} from "./types.js";

export interface ModifierSubject {
  seatId?: SeatId | null;
  componentId?: EntityId | null;
}

function applies(
  state: GameState,
  modifier: ModifierInstance,
  subject: ModifierSubject,
  reads?: ReadTracker,
): boolean {
  const scope = modifier.scope;
  switch (scope.kind) {
    case "all":
      return true;
    case "seat":
      return subject.seatId != null && scope.seatId === subject.seatId;
    case "component":
      return subject.componentId != null && scope.componentId === subject.componentId;
    case "zone":
      reportComponentReads(state, subject.componentId, reads);
      return subject.componentId != null && state.components.some(
        (component) => component.id === subject.componentId && component.zoneId === scope.zoneId,
      );
  }
}

/** Return the value of the latest applicable modifier for a rule and subject. */
export function modifierValue(
  state: GameState,
  ruleId: EntityId,
  subject: ModifierSubject,
  reads?: ReadTracker,
): JsonValue | undefined {
  let selected: ModifierInstance | undefined;
  let selectedSequence = -1;
  for (const modifier of state.modifiers) {
    if (modifier.ruleId !== ruleId || !applies(state, modifier, subject, reads)) continue;
    const sequence = modifier.startSequence ?? -1;
    if (selected === undefined || sequence >= selectedSequence) {
      selected = modifier;
      selectedSequence = sequence;
    }
  }
  if (selected === undefined) return undefined;
  if (selected.readZoneIds !== undefined) {
    for (const zoneId of selected.readZoneIds) reads?.zone(zoneId);
  } else {
    reportComponentReads(state, selected.sourceId, reads);
  }
  for (const audience of selected.readAudiences ?? []) reads?.event(audience);
  return selected.value;
}
