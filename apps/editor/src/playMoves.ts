import { usesRuleRuntime, viewFor } from "@web-bg/engine";
import type {
  CellAddress,
  EntityId,
  GameState,
  Move,
  PlayerView,
  SeatId,
} from "@web-bg/engine";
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

function sameCell(left: CellAddress | null, right: CellAddress | null): boolean {
  return left !== null && right !== null &&
    left.row === right.row && left.column === right.column;
}

function jsonEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || typeof right !== "object" ||
    left === null || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => jsonEqual(item, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length && leftKeys.every((key) =>
    Object.prototype.hasOwnProperty.call(right, key) && jsonEqual(left[key], right[key]));
}

function ambiguousComponentMoves(moves: readonly Move[]): Set<Move> {
  const groups = new Map<string, Move[]>();
  for (const move of moves) {
    if (move.type !== "component.move") continue;
    const componentId = move.payload.componentId;
    const zoneId = move.payload.toZoneId;
    if (typeof componentId !== "string" || typeof zoneId !== "string") continue;
    const key = JSON.stringify([componentId, zoneId, cellAddress(move.payload.cell)]);
    const group = groups.get(key) ?? [];
    group.push(move);
    groups.set(key, group);
  }
  const ambiguous = new Set<Move>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const first = group[0]!;
    if (group.some((move) => !jsonEqual(first.payload, move.payload))) {
      for (const move of group) ambiguous.add(move);
    }
  }
  return ambiguous;
}

function uniqueMove(candidates: readonly Move[]): Move | undefined {
  if (candidates.length === 0) return undefined;
  const first = candidates[0]!;
  return candidates.every((move) => jsonEqual(first.payload, move.payload)) ? first : undefined;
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

export function componentMoves(
  moves: readonly Move[],
  componentId: EntityId,
): Move[] {
  return moves.filter((move) =>
    move.type === "component.move" && move.payload.componentId === componentId);
}

export function targetZones(
  moves: readonly Move[],
  componentId: EntityId,
): EntityId[] {
  const zones: EntityId[] = [];
  for (const move of componentMoves(moves, componentId)) {
    const zoneId = move.payload.toZoneId;
    if (typeof zoneId === "string" && !zones.includes(zoneId)) zones.push(zoneId);
  }
  return zones;
}

export function targetCells(
  moves: readonly Move[],
  componentId: EntityId,
  zoneId: EntityId,
): CellAddress[] {
  const cells: CellAddress[] = [];
  for (const move of componentMoves(moves, componentId)) {
    if (move.payload.toZoneId !== zoneId) continue;
    const cell = cellAddress(move.payload.cell);
    if (cell !== null && !cells.some((candidate) => sameCell(candidate, cell))) {
      cells.push(cell);
    }
  }
  return cells;
}

/** Find the unique move for a component, zone, and optionally an exact grid cell. */
export function moveFor(
  moves: readonly Move[],
  componentId: EntityId,
  zoneId: EntityId,
  cell?: CellAddress | null,
): Move | undefined {
  let candidates = componentMoves(moves, componentId).filter(
    (move) => move.payload.toZoneId === zoneId,
  );
  if (cell !== undefined && cell !== null) {
    candidates = candidates.filter((move) =>
      sameCell(cellAddress(move.payload.cell), cell));
  } else {
    const cells = targetCells(candidates, componentId, zoneId);
    if (cells.length > 1) return undefined;
    if (cells.length === 1) {
      candidates = candidates.filter((move) =>
        sameCell(cellAddress(move.payload.cell), cells[0]!));
    } else {
      // Non-grid moves use a null cell and have no targetCells entries.
      candidates = candidates.filter((move) => move.payload.cell === null);
    }
  }
  return uniqueMove(candidates);
}

/** Find the unique offered component move for a zone without a selected component. */
export function moveForZone(
  moves: readonly Move[],
  zoneId: EntityId,
  cell?: CellAddress | null,
): Move | undefined {
  let candidates = moves.filter((move) =>
    move.type === "component.move" && move.payload.toZoneId === zoneId);
  if (cell !== undefined && cell !== null) {
    candidates = candidates.filter((move) =>
      sameCell(cellAddress(move.payload.cell), cell));
  } else {
    const cells: CellAddress[] = [];
    for (const move of candidates) {
      const address = cellAddress(move.payload.cell);
      if (address !== null && !cells.some((candidate) => sameCell(candidate, address))) {
        cells.push(address);
      }
    }
    if (cells.length > 1) return undefined;
    if (cells.length === 1) {
      candidates = candidates.filter((move) =>
        sameCell(cellAddress(move.payload.cell), cells[0]!));
    } else {
      candidates = candidates.filter((move) => move.payload.cell === null);
    }
  }
  return uniqueMove(candidates);
}

export function buttonMoves(moves: readonly Move[]): Move[] {
  const ambiguous = ambiguousComponentMoves(moves);
  return moves.filter((move) =>
    move.type !== "component.move" || ambiguous.has(move));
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
  return side === "back" ? "Face-down card" : componentName(state, id);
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
    if (cell !== null) return `row ${cell.row}, column ${cell.column}`;
    if (value.kind === "game") return "game";
    if (value.kind === "seat" && typeof value.seatId === "string") {
      return seatName(state, value.seatId);
    }
    if (value.kind === "component" && typeof value.componentId === "string") {
      return componentNameFor(state, value.componentId, visible);
    }
    const entries = Object.entries(value).map(([nestedKey, item]) =>
      [nestedKey, readableValue(state, nestedKey, item, visible)] as const);
    if (entries.some((entry) => entry[1] === undefined)) return undefined;
    return entries.map(([nestedKey, item]) => `${nestedKey}: ${item}`).join(", ");
  }
  if (typeof value === "string") {
    switch (referenceKind(key)) {
      case "component": return componentNameFor(state, value, visible);
      case "seat": return seatName(state, value);
      case "zone": return zoneName(state, value);
      case null: break;
    }
    if (state.components.some((component) => component.id === value) ||
      state.project.componentDefinitions.some((definition) => definition.id === value)) {
      return componentNameFor(state, value, visible);
    }
    if (state.seats.some((seat) => seat.id === value)) return seatName(state, value);
    if (state.zones.some((zone) => zone.id === value) ||
      state.project.zoneDefinitions.some((zone) => zone.id === value)) {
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
    const component = typeof componentId === "string"
      ? componentNameFor(state, componentId, visible)
      : undefined;
    const zone = typeof zoneId === "string" ? zoneName(state, zoneId) : undefined;
    return `${component ?? "Piece"} to ${zone ?? "another place"}`;
  }
  return moveTypeWords(move.type);
}

export function declineMove(player: SeatId): Move {
  return { id: "decline", type: "decision.decline", actor: player, payload: {} };
}
