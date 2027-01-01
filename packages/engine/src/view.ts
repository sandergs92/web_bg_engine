import { activeSeats } from "./core-actions.js";
import { componentsWithId } from "./component-index.js";
import { evaluateExpression } from "./derived.js";
import { derivedMemoForState } from "./derived-memo.js";
import type { DerivedMemo } from "./derived-memo.js";
import { legalMoves } from "./legal.js";
import { projectHasTopVisible } from "./project-definitions.js";
import {
  CollectedReads,
  audienceAllows,
  componentVisibleTo,
  isVisible,
  readsPublic,
  readsVisibleTo,
  reportModifierReads,
} from "./read-tracker.js";
import type {
  ComponentInstance,
  ComponentRead,
  EventCause,
  Expression,
  GameEvent,
  GameState,
  JsonValue,
  ModifierInstance,
  Move,
  PendingDecision,
  PlayerView,
  SeatId,
  ZoneInstance,
} from "./types.js";

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function derivedValuesFor(
  state: GameState,
  player: SeatId,
  derivedMemo: DerivedMemo,
): Record<string, JsonValue> {
  const values: Record<string, JsonValue> = {};
  const evaluate = (expression: Expression): JsonValue | undefined => {
    const reads = new CollectedReads();
    try {
      const value = evaluateExpression(expression, { state, reads, derivedMemo });
      if (!readsVisibleTo(state, reads, player)) return undefined;
      return cloneJson(value);
    } catch {
      return undefined;
    }
  };

  for (const definition of state.project.derivedValues) {
    if (definition.perSeat === true) {
      for (const seat of state.seats) {
        const value = evaluate({
          kind: "derived",
          derivedValueId: definition.id,
          seatId: { kind: "literal", value: seat.id },
        });
        if (value !== undefined) values[`${definition.id}::${seat.id}`] = value;
      }
    } else {
      const value = evaluate({ kind: "derived", derivedValueId: definition.id });
      if (value !== undefined) values[definition.id] = value;
    }
  }
  return values;
}

function rankingVisibleTo(
  state: GameState,
  player: SeatId,
  derivedMemo: DerivedMemo,
): boolean {
  const scoring = state.project.scoring;
  if (scoring === undefined) return true;
  const reads = new CollectedReads();
  try {
    for (const seat of state.seats) {
      evaluateExpression(scoring.score, {
        state,
        item: { kind: "seat", id: seat.id },
        reads,
        derivedMemo,
      });
      if (state.status === "ended" && projectHasTopVisible(state.project) &&
        scoring.result !== undefined) {
        evaluateExpression(scoring.result, {
          state,
          item: { kind: "seat", id: seat.id },
          reads,
          derivedMemo,
        });
      }
    }
  } catch {
    return false;
  }
  return readsVisibleTo(state, reads, player);
}

type Membership = { component: ComponentInstance; zone: ZoneInstance };

function uniqueZone(state: GameState, zoneId: string): ZoneInstance | undefined {
  const matches = state.zones.filter((zone) => zone.id === zoneId);
  return matches.length === 1 ? matches[0] : undefined;
}

function zoneIsPublic(state: GameState, zoneId: string): boolean {
  const zone = uniqueZone(state, zoneId);
  if (zone === undefined) return false;
  const definitions = state.project.zoneDefinitions.filter(
    (definition) => definition.id === zone.definitionId,
  );
  return definitions.length === 1 && definitions[0]!.visibility === "public";
}

function zoneIsVisible(state: GameState, zoneId: string, player: SeatId): boolean {
  const zone = uniqueZone(state, zoneId);
  return zone !== undefined && isVisible(state, zone, player);
}

function componentIsVisible(
  componentId: string,
  memberships: readonly Membership[],
): boolean {
  return memberships.some((membership) => membership.component.id === componentId);
}

function eventMembershipsLegacy(state: GameState, player: SeatId): Membership[] {
  return state.components.flatMap((component) => {
    const memberships = state.zones.flatMap((zone) =>
      zone.componentIds
        .filter((id) => id === component.id)
        .map(() => zone),
    );
    if (
      state.components.filter((candidate) => candidate.id === component.id).length !== 1 ||
      memberships.length !== 1 ||
      memberships[0]!.id !== component.zoneId ||
      !isVisible(state, memberships[0]!, player)
    ) {
      return [];
    }
    return [{ component, zone: memberships[0]! }];
  });
}

function eventMemberships(state: GameState, player: SeatId): Membership[] {
  return state.components.flatMap((component) => {
    const memberships = state.zones.flatMap((zone) =>
      zone.componentIds
        .filter((id) => id === component.id)
        .map(() => zone),
    );
    if (
      state.components.filter((candidate) => candidate.id === component.id).length !== 1 ||
      memberships.length !== 1 ||
      state.zones.filter((candidate) => candidate.id === memberships[0]!.id).length !== 1 ||
      memberships[0]!.id !== component.zoneId ||
      !componentVisibleTo(state, component.id, player)
    ) {
      return [];
    }
    return [{ component, zone: memberships[0]! }];
  });
}

function hiddenComponentIds(
  state: GameState,
  memberships: readonly Membership[],
): ReadonlySet<string> {
  return new Set(state.components
    .filter((component) => !componentIsVisible(component.id, memberships))
    .map((component) => component.id));
}

function containsComponentId(value: unknown, ids: ReadonlySet<string>): boolean {
  if (typeof value === "string") return ids.has(value);
  if (Array.isArray(value)) {
    return value.some((item) => containsComponentId(item, ids));
  }
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).some(([key, item]) =>
      ids.has(key) || containsComponentId(item, ids));
  }
  return false;
}

function visibleMoves(
  state: GameState,
  moves: readonly Move[],
  memberships: readonly Membership[],
): Move[] {
  const hidden = hiddenComponentIds(state, memberships);
  return moves.filter((move) => !containsComponentId(move, hidden));
}

function modifierReads(
  state: GameState,
  modifier: ModifierInstance,
): CollectedReads {
  const reads = new CollectedReads();
  reportModifierReads(state, modifier, reads);
  return reads;
}

function modifierVisible(
  state: GameState,
  modifier: ModifierInstance,
  player: SeatId,
  memberships: readonly Membership[],
): boolean {
  const source = state.components.filter(
    (component) => component.id === modifier.sourceId,
  );
  if (source.length !== 1) return false;
  if (containsComponentId(modifier.value, hiddenComponentIds(state, memberships))) {
    return false;
  }
  const reads = modifierReads(state, modifier);
  const sourceMemberships = state.zones.flatMap((zone) =>
    zone.componentIds.filter((id) => id === source[0]!.id).map(() => zone));
  const sourceHasOneMembership = sourceMemberships.length === 1 &&
    sourceMemberships[0]!.id === source[0]!.zoneId;
  const sourceVisible = componentIsVisible(modifier.sourceId, memberships) ||
    (sourceHasOneMembership && zoneIsPublic(state, source[0]!.zoneId) && readsPublic(state, reads));
  if (!sourceVisible || !readsVisibleTo(state, reads, player)) return false;

  switch (modifier.scope.kind) {
    case "all":
    case "seat":
      return true;
    case "component":
      return componentIsVisible(modifier.scope.componentId, memberships);
    case "zone": {
      const zone = uniqueZone(state, modifier.scope.zoneId);
      return zone !== undefined && isVisible(state, zone, player);
    }
  }
}

function projectCause(
  cause: EventCause,
  memberships: readonly Membership[],
): EventCause {
  const projected = cloneJson(cause);
  if (
    projected.componentId != null &&
    !componentIsVisible(projected.componentId, memberships)
  ) {
    delete projected.componentId;
  }
  return projected;
}

function pendingDecisionFor(
  state: GameState,
  player: SeatId,
  memberships: readonly Membership[],
): PlayerView["pendingDecision"] {
  const pending = state.pendingDecision;
  if (pending === null || pending.seatId !== player) return null;
  const projected = cloneJson(pending) as PendingDecision;
  const canDecline = projected.required === false || projected.continuation?.stage === "move";
  delete projected.continuation;
  projected.cause = projectCause(projected.cause, memberships);
  return { ...projected, canDecline };
}

function openWindowsFor(
  state: GameState,
  memberships: readonly Membership[],
  player: SeatId,
): PlayerView["openWindows"] {
  const hidden = hiddenComponentIds(state, memberships);
  return state.openWindows.flatMap((window) => {
    if (window.orderAudience?.visibility === "hidden-from-all") return [];
    if (window.orderAudience?.visibility === "owner-only" &&
      !window.orderAudience.viewers.includes(player)) return [];
    const projected = {
      id: window.id,
      name: window.name,
      timing: window.timing,
      eventSequence: window.eventSequence,
      cause: projectCause(window.cause, memberships),
    };
    return containsComponentId(projected, hidden) ? [] : [projected];
  });
}

/** Project only the state visible to one seat, without retaining input records. */
export function viewFor(state: GameState, player: SeatId): PlayerView {
  const matchingSeats = state.seats.filter((seat) => seat.id === player);
  if (matchingSeats.length !== 1) {
    throw new Error(
      matchingSeats.length === 0
        ? `Unknown player "${player}".`
        : `Ambiguous player "${player}".`,
    );
  }

  const zones = state.zones.filter(
    (zone) =>
      state.zones.filter((candidate) => candidate.id === zone.id).length === 1 &&
      (isVisible(state, zone, player) ||
        zone.componentIds.some((id) => componentVisibleTo(state, id, player))),
  );
  const zoneIds = zones.map((zone) => zone.id);
  const includedMemberships = eventMemberships(state, player);
  const pendingDecision = state.pendingDecision;
  const hiddenZones = state.zones
    .filter((zone) => !isVisible(state, zone, player))
    .map((zone) => ({
      zoneId: zone.id,
      definitionId: zone.definitionId,
      seatId: zone.seatId,
      count: zone.componentIds.filter(
        (id) => !componentVisibleTo(state, id, player)
      ).length,
    }));
  const derivedMemo = derivedMemoForState(state);
  const showOutcome = (state.status === "ended" && !projectHasTopVisible(state.project)) ||
    rankingVisibleTo(state, player, derivedMemo);

  return {
    seats: cloneJson(state.seats),
    phasePointer: state.phasePointer,
    zones: zones.map((zone) => {
      const clone = cloneJson(zone);
      clone.componentIds = zone.componentIds.filter((id) =>
        includedMemberships.some(
          (membership) =>
            membership.component.id === id && membership.zone === zone,
        ),
      );
      return clone;
    }),
    components: includedMemberships.map(({ component }) => {
      const clone = cloneJson(component);
      clone.childZoneIds = component.childZoneIds.filter((id) =>
        zoneIds.includes(id),
      );
      return clone;
    }),
    attributes: cloneJson(state.attributes),
    modifiers: state.modifiers
      .filter((modifier) => modifierVisible(state, modifier, player, includedMemberships))
      .map((modifier) => cloneJson(modifier)),
    pendingDecision: pendingDecisionFor(state, player, includedMemberships),
    ...(pendingDecision === null ? {} : { waitingFor: pendingDecision.seatId }),
    openWindows: openWindowsFor(state, includedMemberships, player),
    sequence: cloneJson(state.sequence),
    derivedValues: derivedValuesFor(state, player, derivedMemo),
    scores: showOutcome ? cloneJson(state.scores ?? {}) : {},
    ranking: showOutcome ? cloneJson(state.ranking ?? []) : [],
    ranks: showOutcome ? cloneJson(state.ranks ?? {}) : {},
    results: showOutcome ? cloneJson(state.results ?? {}) : {},
    endReason: state.endReason ?? null,
    status: state.status ?? "playing",
    hiddenZones,
    // A prompt offers its options on purpose, also cards the seat gets to see
    // only by being asked. Moves of core actions must not reveal anything.
    legalMoves: pendingDecision === null
      ? visibleMoves(state, legalMoves(state, player), includedMemberships)
      : legalMoves(state, player),
    activeSeats: state.status === "ended"
      ? []
      : activeSeats(state, undefined, undefined, derivedMemo),
  };
}

// Prompt events are missing on purpose: they are only ever owner-only.
const publicPayloadFields: Record<string, readonly string[]> = {
  "game.initialized": ["layoutId"],
  "move.applied": ["moveType"],
  "move.rejected": ["moveType", "reason"],
  "move.cancelled": ["moveId", "cancelled", "replacementEffectId"],
  "move.replaced": ["moveId", "cancelled", "replacementEffectId"],
  "window.opened": ["windowId", "windowName", "timing", "moveType"],
  "window.closed": ["windowId", "windowName", "timing", "moveType"],
  "effect.queued": ["effectId", "clauseId", "templateId", "optional", "order", "answer"],
  "effect.resolved": ["effectId", "clauseId", "templateId", "optional", "order", "answer"],
  "action.taken": ["actionId", "budgetExempt"],
  "phase.requested": ["phaseId", "nextPhaseId"],
  "phase.exited": ["phaseId", "kind", "nextPhaseId"],
  "phase.entered": ["phaseId", "kind", "nextPhaseId"],
  "turn.changed": ["previous", "turn"],
  "standingRule.checked": ["ruleId", "matched", "iteration"],
  "modifier.started": ["modifierId", "ruleId", "sourceId"],
  "modifier.ended": ["modifierId", "ruleId", "sourceId"],
  "derived.changed": ["derivedValueId", "seatId", "value"],
  "score.changed": ["seatId", "previous", "value"],
  "game.ended": ["reason", "ranking", "ranks", "results"],
  "component.moved": ["componentId", "fromZoneId", "toZoneId", "position", "cell"],
  "component.stateChanged": ["componentId", "previous", "state"],
  "component.rolled": ["componentId", "previous", "state", "value"],
  "attribute.changed": ["holder", "attributeId", "definitionId", "value"],
  "attribute.transferred": [
    "fromHolder",
    "fromAttributeId",
    "toHolder",
    "toAttributeId",
    "definitionId",
    "amount",
    "fromValue",
    "toValue",
  ],
  "zone.shuffled": ["zoneId", "order"],
};

type PublicValue = GameEvent["payload"][string];

function exactRecord(value: unknown, keys: readonly string[]) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  return Object.keys(record).length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(record, key)) ? record : undefined;
}

function projectHolder(value: unknown): PublicValue | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const holder = value as Record<string, unknown>;
  const keys = holder.kind === "game" ? ["kind"] : holder.kind === "seat" ? ["kind", "seatId"] : holder.kind === "component" ? ["kind", "componentId"] : [];
  if (exactRecord(holder, keys) === undefined) return undefined;
  if (holder.kind === "game") return { kind: "game" };
  if (holder.kind === "seat" && typeof holder.seatId === "string" && holder.seatId.length > 0) return { kind: "seat", seatId: holder.seatId };
  if (holder.kind === "component" && typeof holder.componentId === "string" && holder.componentId.length > 0) return { kind: "component", componentId: holder.componentId };
  return undefined;
}

function projectCell(value: unknown): PublicValue | undefined {
  if (value === null) return null;
  const cell = exactRecord(value, ["row", "column"]);
  return cell && typeof cell.row === "number" && typeof cell.column === "number" ? { row: cell.row, column: cell.column } : undefined;
}

function projectStringArray(value: unknown): PublicValue | undefined {
  return Array.isArray(value) && Array.from(value).every((item) => typeof item === "string")
    ? Array.from(value)
    : undefined;
}

function projectFlatRecord(value: unknown): PublicValue | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const projected: Record<string, JsonValue> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === null || typeof item === "string" || typeof item === "boolean" ||
      (typeof item === "number" && Number.isFinite(item))) {
      projected[key] = item;
    } else {
      return undefined;
    }
  }
  return projected;
}

function projectValue(field: string, value: unknown, eventType: string): PublicValue | undefined {
  if (field === "cell") return projectCell(value);
  if (field === "holder" || field === "fromHolder" || field === "toHolder") return projectHolder(value);
  if ((field === "order" && eventType === "zone.shuffled") || field === "ranking") return projectStringArray(value);
  if (field === "ranks" || field === "results") return projectFlatRecord(value);
  return value === null || typeof value === "string" || typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value)) ? value : undefined;
}

function projectEventCause(
  event: GameEvent,
  memberships: readonly Membership[],
  componentVisible?: boolean,
): EventCause {
  const projected = componentVisible === undefined
    ? projectCause(event.cause, memberships)
    : cloneJson(event.cause);
  if (componentVisible === false) delete projected.componentId;
  const cause: EventCause = {
    moveId: projected.moveId,
    clauseId: projected.clauseId,
    effectId: projected.effectId,
    parentSequence: projected.parentSequence,
  };
  if (projected.rule !== undefined) cause.rule = cloneJson(projected.rule);
  if (projected.componentId !== undefined) cause.componentId = projected.componentId;
  return cause;
}

function projectedEvent(
  event: GameEvent,
  payload: GameEvent["payload"],
  memberships: readonly Membership[],
  componentVisible?: boolean,
): GameEvent {
  return cloneJson({
    sequence: event.sequence,
    actor: event.actor,
    type: event.type,
    cause: projectEventCause(event, memberships, componentVisible),
    payload,
    visibility: event.visibility,
    viewers: [...event.viewers],
  });
}

function containsKnownComponent(state: GameState, value: unknown): boolean {
  if (typeof value === "string") {
    return componentsWithId(state.components, value).length > 0;
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsKnownComponent(state, item));
  }
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).some(([key, item]) =>
      containsKnownComponent(state, key) || containsKnownComponent(state, item)
    );
  }
  return false;
}

function causeVisibleForEvent(
  event: GameEvent,
  player: SeatId,
  memberships: readonly Membership[],
  topVisible: boolean,
): boolean | undefined {
  const componentId = event.cause.componentId;
  if (componentId == null) return undefined;
  if (!topVisible) return componentIsVisible(componentId, memberships);
  const reads = event.componentReads?.filter((read) =>
    read.componentId === componentId
  ) ?? [];
  return reads.length > 0 && reads.every((read) =>
    audienceAllows(read.audience, player)
  );
}

function eventPayloadAllowed(
  event: GameEvent,
  state: GameState,
  player: SeatId,
): boolean {
  if (!audienceAllows(event, player)) return false;
  const reads: ComponentRead[] | undefined = event.componentReads;
  if (reads === undefined) return !containsKnownComponent(state, event.payload);
  if (event.viewers.length > 1) {
    return event.viewers.every((viewer) => reads.every((read) =>
      audienceAllows(read.audience, viewer)
    ));
  }
  return reads.every((read) => audienceAllows(read.audience, player));
}

/**
 * Copy an owner-only event for a listed viewer. With several viewers one of
 * them may not know every card in it, such as a transfer between two hands;
 * that viewer does not get the event.
 */
function projectOwnerEvent(
  event: GameEvent,
  state: GameState,
  player: SeatId,
  memberships: readonly Membership[],
  topVisible: boolean,
): GameEvent | null {
  if (!topVisible) {
    if (
      event.viewers.length > 1 &&
      containsComponentId(event.payload, hiddenComponentIds(state, memberships))
    ) return null;
    const projected = cloneJson(event);
    projected.cause = projectEventCause(event, memberships);
    if (projected.type === "game.initialized") delete projected.payload.seed;
    return projected;
  }
  if (!eventPayloadAllowed(event, state, player)) return null;
  const projected = cloneJson(event);
  delete projected.componentReads;
  projected.cause = projectEventCause(
    event,
    memberships,
    causeVisibleForEvent(event, player, memberships, true),
  );
  if (projected.type === "game.initialized") delete projected.payload.seed;
  return projected;
}

function projectPayload(
  event: GameEvent,
  fields: readonly string[],
): GameEvent["payload"] | undefined {
  const payload: GameEvent["payload"] = {};
  for (const field of fields) {
    const value = event.payload[field];
    if (value === undefined || !Object.prototype.hasOwnProperty.call(event.payload, field)) {
      return undefined;
    }
    const projected = projectValue(field, value, event.type);
    if (projected === undefined) return undefined;
    payload[field] = projected;
  }
  return payload;
}

function projectEventLegacy(
  event: GameEvent,
  state: GameState,
  player: SeatId,
  memberships: readonly Membership[],
): GameEvent | null {
  if (event.type === "component.moved") {
    const payload = projectPayload(event, publicPayloadFields["component.moved"]!);
    if (payload === undefined) return null;
    const canSeeSource = typeof payload.fromZoneId === "string" &&
      zoneIsVisible(state, payload.fromZoneId, player);
    const canSeeTarget = typeof payload.toZoneId === "string" &&
      zoneIsVisible(state, payload.toZoneId, player);
    const canSeeComponent = canSeeSource || canSeeTarget;
    const causeComponentVisible = event.cause.componentId == null
      ? undefined
      : componentIsVisible(event.cause.componentId, memberships);
    if (!canSeeComponent) {
      payload.componentId = null;
      payload.position = null;
      payload.cell = null;
    }
    return projectedEvent(event, payload, memberships, causeComponentVisible);
  }

  if (event.type === "zone.shuffled") {
    const payload = projectPayload(event, publicPayloadFields["zone.shuffled"]!);
    if (payload === undefined) return null;
    if (typeof payload.zoneId !== "string" || !zoneIsVisible(state, payload.zoneId, player)) {
      delete payload.order;
    }
    return projectedEvent(event, payload, memberships);
  }

  if (event.visibility === "hidden-from-all") return null;
  if (event.visibility === "owner-only") {
    return event.viewers.includes(player)
      ? projectOwnerEvent(event, state, player, memberships, false)
      : null;
  }
  if (event.visibility !== "public") return null;
  const fields = Object.prototype.hasOwnProperty.call(publicPayloadFields, event.type) ? publicPayloadFields[event.type] : undefined;
  if (fields === undefined) return null;
  const payload = projectPayload(event, fields);
  return payload === undefined ? null : projectedEvent(event, payload, memberships);
}

function projectEventTopVisible(
  event: GameEvent,
  state: GameState,
  player: SeatId,
  memberships: readonly Membership[],
): GameEvent | null {
  const causeComponentVisible = causeVisibleForEvent(event, player, memberships, true);
  if (event.type === "component.moved") {
    const payload = projectPayload(event, publicPayloadFields["component.moved"]!);
    if (payload === undefined) return null;
    const canSeeSource = typeof payload.fromZoneId === "string" &&
      zoneIsVisible(state, payload.fromZoneId, player);
    const canSeeTarget = typeof payload.toZoneId === "string" &&
      zoneIsVisible(state, payload.toZoneId, player);
    if (!audienceAllows(event, player)) payload.componentId = null;
    if (!canSeeSource && !canSeeTarget) {
      payload.position = null;
      payload.cell = null;
    }
    return projectedEvent(event, payload, memberships, causeComponentVisible);
  }

  if (event.type === "zone.shuffled") {
    const payload = projectPayload(event, publicPayloadFields["zone.shuffled"]!);
    if (payload === undefined) return null;
    if (typeof payload.zoneId !== "string" || !zoneIsVisible(state, payload.zoneId, player)) {
      delete payload.order;
    }
    return projectedEvent(event, payload, memberships, causeComponentVisible);
  }

  if (event.visibility === "hidden-from-all") return null;
  if (event.visibility === "owner-only") {
    return event.viewers.includes(player)
      ? projectOwnerEvent(event, state, player, memberships, true)
      : null;
  }
  if (event.visibility !== "public") return null;
  const fields = Object.prototype.hasOwnProperty.call(publicPayloadFields, event.type) ? publicPayloadFields[event.type] : undefined;
  if (fields === undefined) return null;
  const payload = projectPayload(event, fields);
  if (payload === undefined || !eventPayloadAllowed(event, state, player)) return null;
  return projectedEvent(event, payload, memberships, causeComponentVisible);
}

function projectEvent(
  event: GameEvent,
  state: GameState,
  player: SeatId,
  memberships: readonly Membership[],
  topVisible: boolean,
): GameEvent | null {
  return topVisible
    ? projectEventTopVisible(event, state, player, memberships)
    : projectEventLegacy(event, state, player, memberships);
}

function nearestVisibleParent(
  event: GameEvent,
  eventsBySequence: ReadonlyMap<number, GameEvent>,
  retainedSequences: ReadonlySet<number>,
): number | null {
  let parentSequence = event.cause.parentSequence;
  let nearest: number | null = null;
  const visited = new Set<number>([event.sequence]);
  while (parentSequence !== null) {
    if (visited.has(parentSequence)) return null;
    visited.add(parentSequence);
    const parent = eventsBySequence.get(parentSequence);
    if (parent === undefined || parent.sequence >= event.sequence) return nearest;
    if (nearest === null && retainedSequences.has(parentSequence)) {
      nearest = parentSequence;
    }
    parentSequence = parent.cause.parentSequence;
  }
  return nearest;
}

/** Project an authoritative stream without changing its events or state. */
export function redactEventsFor(
  events: readonly GameEvent[],
  state: GameState,
  player: SeatId,
): GameEvent[] {
  const matchingSeats = state.seats.filter((seat) => seat.id === player);
  if (matchingSeats.length !== 1) {
    throw new Error(
      matchingSeats.length === 0
        ? `Unknown player "${player}".`
        : `Ambiguous player "${player}".`,
    );
  }

  const sequenceCounts = new Map<number, number>();
  for (const event of events) {
    sequenceCounts.set(
      event.sequence,
      (sequenceCounts.get(event.sequence) ?? 0) + 1,
    );
  }
  const eventsBySequence = new Map<number, GameEvent>();
  for (const event of events) {
    if (sequenceCounts.get(event.sequence) === 1) {
      eventsBySequence.set(event.sequence, event);
    }
  }
  const topVisible = projectHasTopVisible(state.project);
  const memberships = topVisible
    ? eventMemberships(state, player)
    : eventMembershipsLegacy(state, player);
  const retained = events.map((event) =>
    sequenceCounts.get(event.sequence) === 1
      ? projectEvent(event, state, player, memberships, topVisible)
      : null,
  );
  const retainedSequences = new Set(
    retained.flatMap((event) => (event === null ? [] : [event.sequence])),
  );
  retained.forEach((projected, index) => {
    if (projected === null) return;
    projected.cause.parentSequence = nearestVisibleParent(
      events[index]!,
      eventsBySequence,
      retainedSequences,
    );
  });
  return retained.flatMap((event) => {
    if (event === null) return [];
    if (event.type === "game.initialized") delete event.payload.seed;
    return [event];
  });
}
