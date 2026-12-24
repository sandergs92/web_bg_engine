import type {
  GameState,
  PlayerView,
  SeatId,
  ZoneDefinition,
  ZoneInstance,
} from "./types.js";

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function definitionFor(
  state: GameState,
  zone: ZoneInstance,
): ZoneDefinition | undefined {
  const matches = state.project.zoneDefinitions.filter(
    (definition) => definition.id === zone.definitionId,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

function isVisible(
  state: GameState,
  zone: ZoneInstance,
  player: SeatId,
): boolean {
  const definition = definitionFor(state, zone);
  if (definition === undefined) return false;
  if (definition.visibility === "public") return true;
  if (definition.visibility !== "owner-only") return false;
  return (zone.seatId ?? definition.owner) === player;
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
  };
}
