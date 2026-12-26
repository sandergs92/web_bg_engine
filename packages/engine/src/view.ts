import { evaluateExpression } from "./derived.js";
import { CollectedReads, isVisible, readsVisibleTo } from "./read-tracker.js";
import type {
  Expression,
  GameEvent,
  GameState,
  JsonValue,
  PlayerView,
  SeatId,
} from "./types.js";

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function derivedValuesFor(
  state: GameState,
  player: SeatId,
): Record<string, JsonValue> {
  const values: Record<string, JsonValue> = {};
  const evaluate = (expression: Expression): JsonValue | undefined => {
    const reads = new CollectedReads();
    try {
      const value = evaluateExpression(expression, { state, reads });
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

function rankingVisibleTo(state: GameState, player: SeatId): boolean {
  const scoring = state.project.scoring;
  if (scoring === undefined) return true;
  const reads = new CollectedReads();
  try {
    for (const seat of state.seats) {
      evaluateExpression(scoring.score, {
        state,
        item: { kind: "seat", id: seat.id },
        reads,
      });
    }
  } catch {
    return false;
  }
  return readsVisibleTo(state, reads, player);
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
      isVisible(state, zone, player),
  );
  const zoneIds = zones.map((zone) => zone.id);
  const includedMemberships = state.components.flatMap((component) => {
    const memberships = state.zones.flatMap((zone) =>
      zone.componentIds
        .filter((id) => id === component.id)
        .map(() => zone),
    );
    const zone = memberships[0];
    if (
      state.components.filter((candidate) => candidate.id === component.id)
        .length !== 1 ||
      memberships.length !== 1 ||
      zone === undefined ||
      zone.id !== component.zoneId ||
      !zones.includes(zone)
    ) {
      return [];
    }
    return [{ component, zone }];
  });
  const pendingDecision = state.pendingDecision;
  const hiddenZones = state.zones
    .filter((zone) => !isVisible(state, zone, player))
    .map((zone) => ({
      zoneId: zone.id,
      definitionId: zone.definitionId,
      seatId: zone.seatId,
      count: zone.componentIds.length,
    }));
  const showOutcome = state.status === "ended" || rankingVisibleTo(state, player);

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
    modifiers: [],
    pendingDecision:
      pendingDecision !== null && pendingDecision.seatId === player
        ? cloneJson(pendingDecision)
        : null,
    openWindows: [],
    sequence: cloneJson(state.sequence),
    derivedValues: derivedValuesFor(state, player),
    ranking: showOutcome ? cloneJson(state.ranking ?? []) : [],
    ranks: showOutcome ? cloneJson(state.ranks ?? {}) : {},
    results: showOutcome ? cloneJson(state.results ?? {}) : {},
    endReason: state.endReason ?? null,
    status: state.status ?? "playing",
    hiddenZones,
  };
}

const publicPayloadFields: Record<string, readonly string[]> = {
  "game.initialized": ["layoutId", "seed"],
  "move.applied": ["moveType"],
  "component.moved": ["componentId", "fromZoneId", "toZoneId", "position", "cell"],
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

function projectValue(field: string, value: unknown): PublicValue | undefined {
  if (field === "cell") return projectCell(value);
  if (field === "holder" || field === "fromHolder" || field === "toHolder") return projectHolder(value);
  if (field === "order") return Array.isArray(value) && Array.from(value).every((item) => typeof item === "string") ? Array.from(value) : undefined;
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : undefined;
}

/** Copy an owner-only event; a cause may name a card this viewer cannot see. */
function projectOwnerEvent(event: GameEvent, state: GameState, player: SeatId): GameEvent {
  const projected = cloneJson(event);
  const componentId = projected.cause.componentId;
  if (typeof componentId !== "string") return projected;
  const component = state.components.find((candidate) => candidate.id === componentId);
  const zone = state.zones.find((candidate) => candidate.id === component?.zoneId);
  if (zone === undefined || !isVisible(state, zone, player)) delete projected.cause.componentId;
  return projected;
}

function projectEvent(event: GameEvent, state: GameState, player: SeatId): GameEvent | null {
  if (event.visibility === "hidden-from-all") return null;
  if (event.visibility === "owner-only") {
    return event.viewers.length === 1 && event.viewers[0] === player ? projectOwnerEvent(event, state, player) : null;
  }
  if (event.visibility !== "public") return null;
  const fields = Object.prototype.hasOwnProperty.call(publicPayloadFields, event.type) ? publicPayloadFields[event.type] : undefined;
  if (fields === undefined) return null;

  const payload: GameEvent["payload"] = {};
  for (const field of fields) {
    const value = event.payload[field];
    if (value === undefined || !Object.prototype.hasOwnProperty.call(event.payload, field)) return null;
    const projected = projectValue(field, value);
    if (projected === undefined) return null;
    payload[field] = projected;
  }
  return cloneJson({
    sequence: event.sequence,
    actor: event.actor,
    type: event.type,
    cause: {
      moveId: event.cause.moveId,
      clauseId: event.cause.clauseId,
      effectId: event.cause.effectId,
      parentSequence: event.cause.parentSequence,
    },
    payload,
    visibility: event.visibility,
    viewers: event.viewers,
  });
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
  const retained = events.map((event) =>
    sequenceCounts.get(event.sequence) === 1
      ? projectEvent(event, state, player)
      : null,
  );

  let changed = true;
  while (changed) {
    changed = false;
    const retainedSequences = new Set(
      retained.flatMap((event) => (event === null ? [] : [event.sequence])),
    );
    events.forEach((event, index) => {
      const parentSequence = event.cause.parentSequence;
      if (retained[index] === null || parentSequence === null) return;
      const parents = events.filter(
        (candidate) => candidate.sequence === parentSequence,
      );
      const parent = parents.length === 1 ? parents[0] : undefined;
      if (
        parent === undefined ||
        parent.sequence >= event.sequence ||
        !retainedSequences.has(parentSequence)
      ) {
        retained[index] = null;
        changed = true;
      }
    });
  }
  return retained.flatMap((event) => (event === null ? [] : [event]));
}
