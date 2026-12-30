import { randomInteger } from "./random.js";
import { projectById } from "./project-definitions.js";
import type {
  ComponentDefinition,
  ComponentInstance,
  EntityId,
  EventCause,
  GameEvent,
  GameState,
  GeneratorState,
  SeatId,
  Visibility,
  ZoneDefinition,
  ZoneInstance,
} from "./types.js";

export interface PossibleState {
  id: EntityId;
  value: number | null;
}

export interface StateResolution {
  state: GameState;
  event: GameEvent | null;
}

function requireOne<T extends { id: EntityId }>(
  items: readonly T[],
  id: EntityId,
  label: string,
): T {
  const matches = items.filter((item) => item.id === id);
  if (matches.length === 0) throw new Error(`Unknown ${label} "${id}".`);
  if (matches.length > 1) throw new Error(`Ambiguous ${label} "${id}".`);
  return matches[0] as T;
}

/** The states a definition can show, with the value exposed by a die face. */
export function possibleStates(definition: ComponentDefinition): PossibleState[] {
  if (definition.type === "die") {
    if (definition.appearance?.kind !== "die") {
      throw new Error(`Die "${definition.id}" has no faces.`);
    }
    return definition.appearance.faces.map((face) => ({
      id: face.id,
      value: face.value,
    }));
  }
  return definition.states.map((state) => ({
    id: state.id,
    value: null,
  }));
}

interface ComponentLocation {
  component: ComponentInstance;
  zone: ZoneInstance;
  componentDefinition: ComponentDefinition;
  zoneDefinition: ZoneDefinition;
}

function componentLocation(
  state: GameState,
  componentId: EntityId,
): ComponentLocation {
  const component = requireOne(state.components, componentId, "component");
  const zone = requireOne(state.zones, component.zoneId, "zone for component");
  const componentDefinition = projectById(
    state.project,
    "componentDefinitions",
    state.project.componentDefinitions,
    component.definitionId,
    "component definition",
  );
  const zoneDefinition = projectById(
    state.project,
    "zoneDefinitions",
    state.project.zoneDefinitions,
    zone.definitionId,
    "zone definition",
  );
  return { component, zone, componentDefinition, zoneDefinition };
}

function visibilityFor(
  zone: ZoneInstance,
  definition: ZoneDefinition,
): { visibility: Visibility; viewers: SeatId[] } {
  if (definition.visibility === "owner-only") {
    const owner = zone.seatId ?? definition.owner;
    return {
      visibility: "owner-only",
      viewers: owner === null ? [] : [owner],
    };
  }
  return { visibility: definition.visibility, viewers: [] };
}

function resolution(
  state: GameState,
  location: ComponentLocation,
  next: PossibleState | null,
  actor: SeatId | null,
  cause: EventCause,
  type: "component.stateChanged" | "component.rolled",
  generator?: GeneratorState,
): StateResolution {
  const { component, zone, zoneDefinition } = location;
  const nextState = next?.id ?? null;
  const nextGameState: GameState = {
    ...state,
    components: state.components.map((candidate) =>
      candidate.id === component.id
        ? { ...candidate, state: nextState }
        : candidate
    ),
    ...(generator === undefined ? {} : { generator }),
  };
  const visibility = visibilityFor(zone, zoneDefinition);
  const payload = type === "component.rolled"
    ? {
        componentId: component.id,
        previous: component.state,
        state: nextState,
        value: next?.value ?? null,
      }
    : {
        componentId: component.id,
        previous: component.state,
        state: nextState,
      };
  const event: GameEvent = {
    sequence: state.sequence.nextEventSequence,
    actor,
    type,
    cause,
    payload,
    visibility: visibility.visibility,
    viewers: visibility.viewers,
  };
  return { state: nextGameState, event };
}

/** Set a state or die face, or clear it with null. */
export function setState(
  state: GameState,
  componentId: EntityId,
  nextState: EntityId | null,
  actor: SeatId | null,
  cause: EventCause,
): StateResolution {
  const location = componentLocation(state, componentId);
  const options = possibleStates(location.componentDefinition);
  const next = nextState === null
    ? null
    : options.find((option) => option.id === nextState);
  if (nextState !== null && next === undefined) {
    throw new Error(
      `Unknown state "${nextState}" for component "${componentId}".`,
    );
  }
  if (location.component.state === nextState) return { state, event: null };
  return resolution(
    state,
    location,
    next ?? null,
    actor,
    cause,
    "component.stateChanged",
  );
}

/** Roll one of the states available to a component. */
export function roll(
  state: GameState,
  componentId: EntityId,
  actor: SeatId | null,
  cause: EventCause,
): StateResolution {
  const location = componentLocation(state, componentId);
  const options = possibleStates(location.componentDefinition);
  if (options.length === 0) {
    throw new Error(`Component "${componentId}" has no states to roll.`);
  }
  const step = randomInteger(state.generator, 0, options.length - 1);
  const next = options[step.value];
  if (next === undefined) throw new Error("The roll selected no state.");
  return resolution(
    state,
    location,
    next,
    actor,
    cause,
    "component.rolled",
    step.state,
  );
}
