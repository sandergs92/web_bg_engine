import { usesRuleRuntime, viewFor } from "@web-bg/engine";
import { cellNameForState } from "./cellNames.js";
import type { CellAddress, EntityId, GameState, Move, PlayerView, SeatId } from "@web-bg/engine";
import { formatValue } from "./eventSentences.js";
import { manualLegalMoves } from "./manualMoves.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cellAddress(value: unknown): CellAddress | null {
  if (!isRecord(value)) return null;
  if (typeof value.row !== "number" || typeof value.column !== "number") return null;
  return { row: value.row, column: value.column };
}

/** Legal moves for the selected seat, using the runtime when the project has rules. */
export function offeredMoves(state: GameState, player: SeatId): Move[] {
  if (state.pendingDecision !== null || usesRuleRuntime(state.project)) {
    return viewFor(state, player).legalMoves ?? [];
  }
  return manualLegalMoves(state, player);
}

/** Follow a prompt first, then the active seat, without changing the supplied current seat. */
export function seatToAct(state: GameState, current: SeatId): SeatId {
  const view = viewFor(state, current);
  if (view.waitingFor !== undefined) return view.waitingFor;
  if (view.activeSeats.includes(current)) return current;
  return view.activeSeats[0] ?? current;
}

/** Fill prompt values from the redacted view, never from authoritative state. */
export function promptText(state: GameState, view: PlayerView, prompt: string): string {
  const values = view.derivedValues ?? {};
  return prompt.replace(/\{([^{}]+)\}/g, (_placeholder, valueId: string) => {
    if (!Object.hasOwn(values, valueId)) return "?";
    return formatValue(state, values[valueId] ?? null, { visible: view });
  });
}

export function componentName(state: GameState, id: EntityId): string | undefined {
  const instance = state.components.find((component) => component.id === id);
  const definitionId = instance?.definitionId ?? id;
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === definitionId,
  );
  if (definition === undefined) return undefined;
  if (definition.name !== undefined) return definition.name;
  if (definition.appearance?.kind === "card" && definition.appearance.front.title.length > 0) {
    return definition.appearance.front.title;
  }
  return typeNames[definition.type];
}

const typeNames = { board: "Board", card: "Card", token: "Token", die: "Die" } as const;

/** The name to show for a piece on the table: a card that shows its back keeps its name to itself. */
export function shownName(state: GameState, id: EntityId): string | undefined {
  const instance = state.components.find((component) => component.id === id);
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === instance?.definitionId,
  );
  const side = definition?.states.find((candidate) => candidate.id === instance?.state)?.side;
  if (side === "back") return definition?.type === "card" ? "Face-down card" : "Face-down piece";
  return componentName(state, id);
}

export function seatName(state: GameState, id: SeatId): string | undefined {
  return state.seats.find((seat) => seat.id === id)?.displayName;
}

export function zoneName(state: GameState, id: EntityId): string | undefined {
  const instance = state.zones.find((zone) => zone.id === id);
  const definitionId = instance?.definitionId ?? id;
  const definition = state.project.zoneDefinitions.find(
    (candidate) => candidate.id === definitionId,
  );
  return definition?.name;
}

type ReferenceKind = "component" | "seat" | "zone" | null;

function referenceKind(key: string): ReferenceKind {
  if (key.toLowerCase().includes("component")) return "component";
  if (key.toLowerCase().includes("seat")) return "seat";
  if (key.toLowerCase().includes("zone")) return "zone";
  return null;
}

function componentNameFor(
  state: GameState,
  id: EntityId,
  visible: PlayerView | undefined,
): string | undefined {
  if (visible !== undefined && !visible.components.some((component) => component.id === id)) {
    return undefined;
  }
  return visible === undefined ? componentName(state, id) : shownName(state, id);
}

/** Return undefined for values that would expose null, booleans, or an unknown ID. */
function readableValue(
  state: GameState,
  key: string,
  value: unknown,
  visible?: PlayerView,
): string | undefined {
  if (value === null || value === undefined || typeof value === "boolean") return undefined;
  if (Array.isArray(value)) {
    const values = value.map((item) => readableValue(state, key, item, visible));
    return values.every((item): item is string => item !== undefined)
      ? values.join(", ")
      : undefined;
  }
  if (isRecord(value)) {
    const cell = cellAddress(value);
    if (cell !== null) {
      const zoneId = typeof value.zoneId === "string" ? value.zoneId : undefined;
      return zoneId === undefined
        ? `row ${cell.row + 1}, column ${cell.column + 1}`
        : cellNameForState(state, zoneId, cell);
    }
    const nestedCell = cellAddress(value.cell);
    if (nestedCell !== null && typeof value.zoneId === "string") {
      return cellNameForState(state, value.zoneId, nestedCell);
    }
    if (value.kind === "game") return "game";
    if (value.kind === "seat" && typeof value.seatId === "string") {
      return seatName(state, value.seatId);
    }
    if (value.kind === "component" && typeof value.componentId === "string") {
      return componentNameFor(state, value.componentId, visible);
    }
    const entries = Object.entries(value).map(
      ([nestedKey, item]) => [nestedKey, readableValue(state, nestedKey, item, visible)] as const,
    );
    if (entries.some((entry) => entry[1] === undefined)) return undefined;
    return entries.map(([nestedKey, item]) => `${nestedKey}: ${item}`).join(", ");
  }
  if (typeof value === "string") {
    switch (referenceKind(key)) {
      case "component":
        return componentNameFor(state, value, visible);
      case "seat":
        return seatName(state, value);
      case "zone":
        return zoneName(state, value);
      case null:
        break;
    }
    if (
      state.components.some((component) => component.id === value) ||
      state.project.componentDefinitions.some((definition) => definition.id === value)
    ) {
      return componentNameFor(state, value, visible);
    }
    if (state.seats.some((seat) => seat.id === value)) return seatName(state, value);
    if (
      state.zones.some((zone) => zone.id === value) ||
      state.project.zoneDefinitions.some((zone) => zone.id === value)
    ) {
      return zoneName(state, value);
    }
    if (key.toLowerCase().endsWith("id")) return undefined;
    return value;
  }
  return String(value);
}

function interpolateLabel(
  state: GameState,
  move: Move,
  label: string,
  visible?: PlayerView,
): string {
  return label.replace(/\{([^{}]+)\}/g, (placeholder, field: string) => {
    if (!Object.prototype.hasOwnProperty.call(move.payload, field)) return placeholder;
    if (field === "cell" && typeof move.payload.toZoneId === "string") {
      const cell = cellAddress(move.payload.cell);
      if (cell !== null) return cellNameForState(state, move.payload.toZoneId, cell);
    }
    return readableValue(state, field, move.payload[field], visible) ?? placeholder;
  });
}

export function moveTypeWords(type: string): string {
  const last = type.split(".").at(-1) ?? type;
  const words = last
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .trim()
    .toLowerCase();
  return words.length === 0 ? "move" : words;
}

/** A player-facing label without serializing the move or its payload as JSON. */
export function moveLabel(state: GameState, move: Move, visible?: PlayerView): string {
  if (move.type === "decision.decline") {
    return state.pendingDecision?.required === false ? "Skip" : "Take back";
  }
  if (move.label !== undefined) return interpolateLabel(state, move, move.label, visible);
  const action = state.project.coreActions
    .filter((candidate) => move.id.startsWith(`${candidate.id}:`))
    .sort((left, right) => right.id.length - left.id.length)[0];
  if (action !== undefined) return action.name;
  if (move.type === "component.move") {
    const componentId = move.payload.componentId;
    const zoneId = move.payload.toZoneId;
    const component =
      typeof componentId === "string" ? componentNameFor(state, componentId, visible) : undefined;
    const zone = typeof zoneId === "string" ? zoneName(state, zoneId) : undefined;
    return `${component ?? "Piece"} to ${zone ?? "another place"}`;
  }
  return moveTypeWords(move.type);
}

export function declineMove(player: SeatId): Move {
  return { id: "decline", type: "decision.decline", actor: player, payload: {} };
}
