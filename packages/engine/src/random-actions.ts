import { NoChangeError } from "./no-change.js";
import { shuffle } from "./random.js";
import type {
  ApplyResult,
  GameEvent,
  GameState,
  Move,
  ZoneInstance,
} from "./types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireOne<T extends { id: string }>(
  items: readonly T[],
  id: string,
  label: string,
): T {
  const matches = items.filter((item) => item.id === id);
  if (matches.length === 0) throw new Error(`Unknown ${label} "${id}".`);
  if (matches.length > 1) throw new Error(`Ambiguous ${label} "${id}".`);
  return matches[0] as T;
}

function readZoneId(move: Move, authority: "player" | "rules"): string {
  if (!isRecord(move) || move.type !== "zone.shuffle") {
    const actual = isRecord(move) ? String(move.type) : "unknown";
    throw new Error(`Unsupported move type "${actual}".`);
  }
  if (typeof move.id !== "string" || move.id.length === 0) {
    throw new Error("Move ID must be a non-empty string.");
  }
  if (typeof move.actor !== "string" || (authority === "player" && move.actor.length === 0)) {
    throw new Error("Move actor must be a non-empty seat ID.");
  }
  if (!isRecord(move.payload)) {
    throw new Error("zone.shuffle payload must be a JSON object.");
  }
  const keys = Object.keys(move.payload);
  if (keys.length !== 1 || !Object.prototype.hasOwnProperty.call(move.payload, "zoneId")) {
    throw new Error("zone.shuffle payload must contain exactly zoneId.");
  }
  const zoneId = move.payload.zoneId;
  if (typeof zoneId !== "string" || zoneId.length === 0) {
    throw new Error("zone.shuffle zoneId must be a non-empty string.");
  }
  return zoneId;
}

function assertActor(state: GameState, move: Move, authority: "player" | "rules"): void {
  if (authority === "rules") return;
  const actors = state.seats.filter((seat) => seat.id === move.actor);
  if (actors.length === 0) throw new Error(`Unknown move actor seat "${move.actor}".`);
  if (actors.length > 1) throw new Error(`Ambiguous move actor seat "${move.actor}".`);
}

function assertStackMembership(state: GameState, zone: ZoneInstance): void {
  if (!Array.isArray(zone.componentIds) || zone.componentIds.some((id) => typeof id !== "string" || id.length === 0)) {
    throw new Error(`Stack "${zone.id}" has invalid component IDs.`);
  }
  for (const id of zone.componentIds) {
    if (zone.componentIds.filter((member) => member === id).length !== 1) {
      throw new Error(`Stack "${zone.id}" contains duplicate component "${id}".`);
    }
    const components = state.components.filter((component) => component.id === id);
    if (components.length === 0) throw new Error(`Unknown component "${id}" in stack "${zone.id}".`);
    if (components.length > 1) throw new Error(`Ambiguous component "${id}" in stack "${zone.id}".`);
    if (components[0]?.zoneId !== zone.id) {
      throw new Error(`Component "${id}" and stack "${zone.id}" disagree about membership.`);
    }
    const memberships = state.zones.filter((candidate) => candidate.componentIds.includes(id));
    if (memberships.length !== 1 || memberships[0]?.id !== zone.id) {
      throw new Error(`Component "${id}" does not have exactly one stack membership.`);
    }
  }
  if (state.components.some((component) => component.zoneId === zone.id && !zone.componentIds.includes(component.id))) {
    throw new Error(`Stack "${zone.id}" omits a component that names it as its zone.`);
  }
  // Last, so that a small but inconsistent stack is still reported as an error.
  if (zone.componentIds.length < 2) {
    throw new NoChangeError(`Stack "${zone.id}" must contain at least two components to shuffle.`);
  }
}

/** Resolve a concrete stack shuffle without exposing resolver diagnostics publicly. */
export function resolveZoneShuffle(state: GameState, move: Move, authority: "player" | "rules" = "player"): ApplyResult {
  const zoneId = readZoneId(move, authority);
  assertActor(state, move, authority);
  const zone = requireOne(state.zones, zoneId, "concrete zone");
  const definition = requireOne(state.project.zoneDefinitions, zone.definitionId, "zone definition");
  if (definition.type !== "stack") throw new Error(`Zone "${zone.id}" is not a stack.`);
  assertStackMembership(state, zone);

  const shuffled = shuffle(zone.componentIds, state.generator);
  const positions = new Map(
    shuffled.items.map((id, position) => [id, position] as const),
  );
  const nextState: GameState = {
    ...state,
    zones: state.zones.map((candidate) => candidate.id === zone.id
      ? { ...candidate, componentIds: [...shuffled.items] }
      : candidate),
    components: state.components.map((component) => {
      const position = positions.get(component.id);
      return position !== undefined && component.position !== position
        ? { ...component, position }
        : component;
    }),
    generator: shuffled.state,
    sequence: {
      nextEventSequence: state.sequence.nextEventSequence + 1,
      nextMoveSequence: state.sequence.nextMoveSequence + 1,
    },
  };

  const owner = zone.seatId ?? definition.owner;
  const event: GameEvent = {
    sequence: state.sequence.nextEventSequence,
    actor:
      authority === "rules" && !state.seats.some((seat) => seat.id === move.actor)
        ? null
        : move.actor,
    type: "zone.shuffled",
    cause: { moveId: move.id, clauseId: null, effectId: null, parentSequence: null },
    payload: { zoneId: zone.id, order: shuffled.items },
    visibility: definition.visibility,
    viewers: definition.visibility === "owner-only" && owner !== null ? [owner] : [],
  };
  return { state: nextState, events: [event] };
}
