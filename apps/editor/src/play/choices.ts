import { apply, usesRuleRuntime, viewFor } from "@web-bg/engine";
import type {
  CellAddress,
  EntityId,
  GameState,
  JsonObject,
  Move,
  MoveSelection,
  SeatId,
} from "@web-bg/engine";
import { manualLegalMoves } from "../manualMoves.js";
import { pileZoneFromSelection } from "../table/types.js";
import { sheetActionMap } from "./sheetChoices.js";
import {
  declineMove,
  moveLabel,
  offeredMoves,
  promptText,
  seatName,
  seatToAct,
} from "../playMoves.js";

export interface ChoiceTarget {
  zoneId: EntityId;
  cell: CellAddress | null;
  move: Move;
  /** Pile actions are kept out of ordinary place highlighting and resolution. */
  action?: "draw" | "shuffle";
}

export interface SelectionChoice {
  move: Move;
  select: MoveSelection;
}

export interface Choices {
  /** Moves whose payload field is answered by choosing pieces on the table. */
  selections: readonly SelectionChoice[];
  /** One click on this piece answers: the move for it. */
  pieceMoves: ReadonlyMap<EntityId, Move>;
  /** Pieces to pick up first, each with where it may go. */
  sources: ReadonlyMap<EntityId, ChoiceTarget[]>;
  /** Hidden piles, keyed by their public zone ID; values never name the top piece. */
  piles: ReadonlyMap<EntityId, readonly ChoiceTarget[]>;
  /** Zones and cells that answer by themselves, without picking a piece up. */
  targetMoves: readonly ChoiceTarget[];
  /** Everything else, in the offered order. */
  buttons: readonly { move: Move; label: string; offTable: EntityId | null }[];
  decline: Move | null;
}

interface IndexedMove {
  index: number;
  move: Move;
}

interface ComponentOption extends IndexedMove {
  pieceId: EntityId;
  zoneId: EntityId;
  cell: CellAddress | null;
}

interface TargetCandidate extends IndexedMove {
  zoneId: EntityId;
  cell: CellAddress | null;
  component: boolean;
}

interface SourceEntry extends ChoiceTarget {
  index: number;
}

interface References {
  components: EntityId[];
  zones: EntityId[];
  seats: SeatId[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    return left.every((item, index) => jsonEqual(item, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every((key) => Object.hasOwn(right, key) && jsonEqual(left[key], right[key]))
  );
}

function cellAddress(value: unknown): CellAddress | null | undefined {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) return undefined;
  if (typeof value.row !== "number" || typeof value.column !== "number") return undefined;
  if (!Number.isFinite(value.row) || !Number.isFinite(value.column)) return undefined;
  return { row: value.row, column: value.column };
}

function sameCell(left: CellAddress | null, right: CellAddress | null): boolean {
  if (left === null || right === null) return left === right;
  return left.row === right.row && left.column === right.column;
}

function placeKey(zoneId: EntityId, cell: CellAddress | null): string {
  return JSON.stringify([zoneId, cell?.row ?? null, cell?.column ?? null]);
}

function componentOption(indexed: IndexedMove): ComponentOption | null {
  const { move } = indexed;
  if (move.type !== "component.move") return null;
  const pieceId = move.payload.componentId;
  const zoneId = move.payload.toZoneId;
  if (typeof pieceId !== "string" || typeof zoneId !== "string") return null;
  const cell = cellAddress(move.payload.cell);
  if (cell === undefined) return null;
  return { ...indexed, pieceId, zoneId, cell };
}

function references(state: GameState, payload: JsonObject): References {
  const components = new Set(state.components.map((component) => component.id));
  const zones = new Set(state.zones.map((zone) => zone.id));
  const seats = new Set(state.seats.map((seat) => seat.id));
  const result: References = { components: [], zones: [], seats: [] };
  for (const value of Object.values(payload)) {
    if (typeof value !== "string") continue;
    if (components.has(value)) result.components.push(value);
    if (zones.has(value)) result.zones.push(value);
    if (seats.has(value)) result.seats.push(value);
  }
  return result;
}

function uniqueReferences(values: readonly EntityId[]): EntityId[] {
  return values.filter((value, index) => values.indexOf(value) === index);
}

function sameLook(state: GameState, left: EntityId, right: EntityId): boolean {
  const first = state.components.find((candidate) => candidate.id === left);
  const second = state.components.find((candidate) => candidate.id === right);
  if (first === undefined || second === undefined) return false;
  if (
    first.definitionId !== second.definitionId ||
    first.owner !== second.owner ||
    first.state !== second.state ||
    first.attributes.length !== second.attributes.length
  ) {
    return false;
  }
  return first.attributes.every((attribute) => {
    const other = second.attributes.find(
      (candidate) => candidate.definitionId === attribute.definitionId,
    );
    return other !== undefined && jsonEqual(attribute.value, other.value);
  });
}

function sameZone(state: GameState, left: EntityId, right: EntityId): boolean {
  const leftComponent = state.components.find((candidate) => candidate.id === left);
  const rightComponent = state.components.find((candidate) => candidate.id === right);
  return (
    leftComponent !== undefined &&
    rightComponent !== undefined &&
    leftComponent.zoneId === rightComponent.zoneId
  );
}

function sameMove(left: Move, right: Move, equalPieces = false): boolean {
  if (left.type !== right.type) return false;
  if (!equalPieces) return jsonEqual(left.payload, right.payload);
  const leftPayload = { ...left.payload };
  const rightPayload = { ...right.payload };
  if (typeof leftPayload.componentId !== "string" || typeof rightPayload.componentId !== "string") {
    return false;
  }
  leftPayload.componentId = "equal-piece";
  rightPayload.componentId = "equal-piece";
  return jsonEqual(leftPayload, rightPayload);
}

function allSameMove(candidates: readonly IndexedMove[], equalPieces = false): boolean {
  const first = candidates[0];
  if (first === undefined) return false;
  return candidates.every((candidate) => sameMove(first.move, candidate.move, equalPieces));
}

function addCandidate<T extends IndexedMove>(
  groups: Map<string, T[]>,
  key: string,
  candidate: T,
): void {
  const group = groups.get(key) ?? [];
  group.push(candidate);
  groups.set(key, group);
}

function offTablePiece(
  state: GameState,
  move: Move,
  shown: ReadonlySet<EntityId>,
  covered: ReadonlySet<EntityId> = new Set(),
): EntityId | null {
  for (const value of Object.values(move.payload)) {
    if (typeof value !== "string") continue;
    if (covered.has(value)) return value;
    if (state.components.some((component) => component.id === value) && !shown.has(value)) {
      return value;
    }
  }
  return null;
}

function zoneIsHand(state: GameState, zoneId: EntityId): boolean {
  const zone = state.zones.find((candidate) => candidate.id === zoneId);
  if (zone === undefined) return false;
  return state.project.zoneDefinitions.some(
    (definition) => definition.id === zone.definitionId && definition.type === "hand",
  );
}

function namedPieces(state: GameState, moves: readonly Move[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const move of moves) {
    const refs = uniqueReferences(references(state, move.payload).components);
    for (const pieceId of refs) result.set(pieceId, (result.get(pieceId) ?? 0) + 1);
  }
  return result;
}

function directCandidates(
  state: GameState,
  moves: readonly IndexedMove[],
  options: readonly ComponentOption[],
  shown: {
    pieces: ReadonlySet<EntityId>;
    zones: ReadonlySet<EntityId>;
    coveredPieces?: ReadonlySet<EntityId>;
  },
  visiblePieces: ReadonlySet<EntityId>,
  prompted: boolean,
  named: ReadonlyMap<string, number>,
): { pieces: Map<string, IndexedMove[]>; targets: Map<string, TargetCandidate[]> } {
  const pieceGroups = new Map<string, ComponentOption[]>();
  const placeGroups = new Map<string, ComponentOption[]>();
  for (const option of options) {
    const pieceGroup = pieceGroups.get(option.pieceId) ?? [];
    pieceGroup.push(option);
    pieceGroups.set(option.pieceId, pieceGroup);
    addCandidate(placeGroups, placeKey(option.zoneId, option.cell), option);
  }
  const pieceCandidates = new Map<string, IndexedMove[]>();
  const targetCandidates = new Map<string, TargetCandidate[]>();
  const componentIndexes = new Set(options.map((option) => option.index));
  if (prompted) {
    for (const [pieceId, group] of pieceGroups) {
      if (!shown.pieces.has(pieceId)) continue;
      const places = new Set(group.map((option) => placeKey(option.zoneId, option.cell)));
      if (places.size !== 1) continue;
      for (const option of group) addCandidate(pieceCandidates, pieceId, option);
    }
  } else {
    for (const [pieceId, group] of pieceGroups) {
      const component = state.components.find((candidate) => candidate.id === pieceId);
      if (
        !shown.pieces.has(pieceId) ||
        component === undefined ||
        !zoneIsHand(state, component.zoneId)
      ) {
        continue;
      }
      const places = new Set(group.map((option) => placeKey(option.zoneId, option.cell)));
      if (places.size !== 1) continue;
      for (const option of group) addCandidate(pieceCandidates, pieceId, option);
    }

    for (const [key, group] of placeGroups) {
      const first = group[0];
      if (first === undefined || !shown.zones.has(first.zoneId)) continue;
      const visible = group.filter(
        (option) => visiblePieces.has(option.pieceId) && !shown.coveredPieces?.has(option.pieceId),
      );
      if (visible.length === 0) continue;
      const firstVisible = visible[0];
      if (
        firstVisible === undefined ||
        !visible.every((option) => sameLook(state, firstVisible.pieceId, option.pieceId))
      ) {
        continue;
      }
      for (const option of visible) {
        addCandidate(targetCandidates, key, { ...option, component: true });
      }
    }
  }

  for (const { index, move } of moves) {
    if (componentIndexes.has(index)) continue;
    const refs = references(state, move.payload);
    if (refs.seats.length > 0 || (refs.components.length > 0 && refs.zones.length > 0)) continue;
    if (refs.components.length === 1 && refs.zones.length === 0) {
      const pieceId = refs.components[0]!;
      if (!shown.pieces.has(pieceId) || named.get(pieceId) !== 1) continue;
      addCandidate(pieceCandidates, pieceId, { index, move });
    } else if (refs.components.length === 0 && refs.zones.length === 1) {
      const zoneId = refs.zones[0]!;
      const cell = cellAddress(move.payload.cell);
      if (cell === undefined || !shown.zones.has(zoneId)) continue;
      addCandidate(targetCandidates, placeKey(zoneId, cell), {
        index,
        move,
        zoneId,
        cell,
        component: false,
      });
    }
  }
  return { pieces: pieceCandidates, targets: targetCandidates };
}

function aliases(
  state: GameState,
  source: EntityId,
  allowed: ReadonlySet<EntityId>,
  named: ReadonlyMap<string, number>,
): EntityId[] {
  return state.components
    .filter(
      (component) =>
        component.id !== source &&
        allowed.has(component.id) &&
        !named.has(component.id) &&
        sameZone(state, source, component.id) &&
        sameLook(state, source, component.id),
    )
    .map((component) => component.id);
}

function handZonesFor(state: GameState, view: ReturnType<typeof viewFor>, seat: SeatId) {
  return view.zones.filter((zone) => {
    if (zone.seatId !== seat) return false;
    return state.project.zoneDefinitions.some(
      (definition) => definition.id === zone.definitionId && definition.type === "hand",
    );
  });
}

function shuffleTarget(state: GameState, zoneId: EntityId, seat: SeatId): ChoiceTarget | null {
  const zone = state.zones.find((candidate) => candidate.id === zoneId);
  const definition = state.project.zoneDefinitions.find(
    (candidate) => candidate.id === zone?.definitionId,
  );
  if (zone === undefined || definition?.type !== "stack" || zone.componentIds.length < 2) {
    return null;
  }
  const move: Move = {
    id: `manual:shuffle:${zone.id}`,
    type: "zone.shuffle",
    actor: seat,
    payload: { zoneId: zone.id },
  };
  const result = apply(state, move);
  if (result.events[0]?.type !== "move.applied") return null;
  return { zoneId: zone.id, cell: null, move, action: "shuffle" };
}

function ownerOpenTopPiece(state: GameState, seat: SeatId, pieceId: EntityId): boolean {
  const component = state.components.find((candidate) => candidate.id === pieceId);
  const zone = state.zones.find((candidate) => candidate.id === component?.zoneId);
  const definition = state.project.zoneDefinitions.find(
    (candidate) => candidate.id === zone?.definitionId,
  );
  return (
    definition?.type === "stack" &&
    definition.topVisible === true &&
    definition.visibility !== "hidden-from-all" &&
    zone !== undefined &&
    (zone.seatId ?? definition.owner) === seat
  );
}

function coveredOpenTopOption(
  state: GameState,
  seat: SeatId,
  covered: ReadonlySet<EntityId>,
  option: ComponentOption | null,
): boolean {
  return (
    option !== null && covered.has(option.pieceId) && ownerOpenTopPiece(state, seat, option.pieceId)
  );
}

/** Count moves at each place before deciding whether a row can select a place. */
function openTopPlaceCounts(
  state: GameState,
  seat: SeatId,
  covered: ReadonlySet<EntityId>,
  moves: readonly IndexedMove[],
): Map<string, number> {
  const result = new Map<string, number>();
  for (const indexed of moves) {
    const option = componentOption(indexed);
    if (option === null || !coveredOpenTopOption(state, seat, covered, option)) continue;
    const key = `${option.pieceId}\u0000${placeKey(option.zoneId, option.cell)}`;
    result.set(key, (result.get(key) ?? 0) + 1);
  }
  return result;
}

/** Free play uses authoritative top pieces only inside this private choice model. */
function freePlayChoices(
  state: GameState,
  seat: SeatId,
  shown: {
    pieces: ReadonlySet<EntityId>;
    zones: ReadonlySet<EntityId>;
    coveredPieces?: ReadonlySet<EntityId>;
  },
): Choices {
  const view = viewFor(state, seat);
  const sources = new Map<EntityId, ChoiceTarget[]>();
  const moves = offeredMoves(state, seat).map((move, index) => ({ index, move }));
  const buttons: { move: Move; label: string; offTable: EntityId | null }[] = [];
  const covered = shown.coveredPieces ?? new Set<EntityId>();
  const placeCounts = openTopPlaceCounts(state, seat, covered, moves);
  for (const { index, move } of moves) {
    const option = componentOption({ index, move });
    const openTop = option !== null && ownerOpenTopPiece(state, seat, option.pieceId);
    const coveredOpenTop = coveredOpenTopOption(state, seat, covered, option);
    if (option !== null && covered.has(option.pieceId)) {
      const key = `${option.pieceId}\u0000${placeKey(option.zoneId, option.cell)}`;
      const multipleAtPlace = (placeCounts.get(key) ?? 0) > 1;
      if (!coveredOpenTop || !shown.zones.has(option.zoneId) || multipleAtPlace) {
        buttons.push({
          move: option.move,
          label: moveLabel(state, option.move, view),
          offTable: option.pieceId,
        });
        continue;
      }
    }
    if (option === null) {
      const pieceId = references(state, move.payload).components.find(
        (id) => covered.has(id) && ownerOpenTopPiece(state, seat, id),
      );
      if (pieceId !== undefined) {
        buttons.push({ move, label: moveLabel(state, move, view), offTable: pieceId });
      }
      continue;
    }
    if (!shown.zones.has(option.zoneId)) continue;
    if (!shown.pieces.has(option.pieceId) && !openTop) continue;
    const group = sources.get(option.pieceId) ?? [];
    group.push({ zoneId: option.zoneId, cell: option.cell, move: option.move });
    sources.set(option.pieceId, group);
  }
  const piles = new Map<EntityId, readonly ChoiceTarget[]>();
  const hidden = new Set((view.hiddenZones ?? []).map((zone) => zone.zoneId));
  const handZones = handZonesFor(state, view, seat);
  for (const zone of state.zones) {
    if (!hidden.has(zone.id) || shown.zones.has(zone.id)) continue;
    const topId = zone.componentIds.at(-1);
    if (topId === undefined) continue;
    const targets: ChoiceTarget[] = [];
    for (const [index, move] of manualLegalMoves(state, seat, topId, true).entries()) {
      const option = componentOption({ index, move });
      if (option === null) continue;
      const draw = handZones.length === 1 && option.zoneId === handZones[0]!.id;
      targets.push({
        zoneId: option.zoneId,
        cell: option.cell,
        move: option.move,
        ...(draw ? { action: "draw" as const } : {}),
      });
    }
    const shuffle = shuffleTarget(state, zone.id, seat);
    if (shuffle !== null) targets.push(shuffle);
    if (targets.length > 0) piles.set(zone.id, targets);
  }
  return {
    selections: [],
    pieceMoves: new Map(),
    sources,
    piles,
    targetMoves: [],
    buttons,
    decline: null,
  };
}

/** Sort the seat's offered moves into direct piece, source, target and button choices. */
export function readChoices(
  state: GameState,
  seat: SeatId,
  shown: {
    pieces: ReadonlySet<EntityId>;
    zones: ReadonlySet<EntityId>;
    coveredPieces?: ReadonlySet<EntityId>;
    /** Play supplies false and applies the scene's visibility predicate itself. */
    filterSheetActions?: boolean;
  },
): Choices {
  if (!usesRuleRuntime(state.project) && state.pendingDecision === null) {
    return freePlayChoices(state, seat, shown);
  }
  const view = viewFor(state, seat);
  const moves = offeredMoves(state, seat);
  const indexed = moves.map((move, index) => ({ index, move }));
  const selections = indexed.flatMap((candidate): SelectionChoice[] => {
    if (candidate.move.select === undefined) return [];
    return [{ move: candidate.move, select: candidate.move.select }];
  });
  const ordinary = indexed.filter((candidate) => candidate.move.select === undefined);
  const options: ComponentOption[] = [];
  for (const candidate of ordinary) {
    if (candidate.move.type !== "component.move") continue;
    const option = componentOption(candidate);
    if (option !== null) options.push(option);
  }
  const prompted = view.pendingDecision !== null;
  const visiblePieces = new Set(view.components.map((component) => component.id));
  // A drawn target can stand for a visible piece in an undrawn helper zone.
  const named = namedPieces(
    state,
    ordinary.map((candidate) => candidate.move),
  );
  const candidates = directCandidates(
    state,
    ordinary,
    options,
    shown,
    visiblePieces,
    prompted,
    named,
  );
  const ambiguous = new Set<number>();
  const selectionPieces = new Set(selections.flatMap((selection) => selection.select.of));
  for (const candidate of ordinary) {
    const option = componentOption(candidate);
    const namedSelectionPiece =
      option?.pieceId !== undefined && selectionPieces.has(option.pieceId);
    const referencedSelectionPiece = references(state, candidate.move.payload).components.some(
      (id) => selectionPieces.has(id),
    );
    if (namedSelectionPiece || referencedSelectionPiece) ambiguous.add(candidate.index);
  }
  const equivalent = new Set<number>();
  const pieceMoves = new Map<EntityId, IndexedMove>();
  const targetMoves = new Map<string, { target: ChoiceTarget; index: number }>();

  for (const [pieceId, group] of candidates.pieces) {
    const available = group.filter((candidate) => !ambiguous.has(candidate.index));
    if (available.length === 0) continue;
    if (available.length !== group.length || !allSameMove(available)) {
      for (const candidate of group) ambiguous.add(candidate.index);
      continue;
    }
    pieceMoves.set(pieceId, available[0]!);
    for (const candidate of available) equivalent.add(candidate.index);
  }
  for (const [key, group] of candidates.targets) {
    const available = group.filter((candidate) => !ambiguous.has(candidate.index));
    const first = available[0];
    if (first === undefined) continue;
    const equalPieces = available.every((candidate) => candidate.component);
    if (available.length !== group.length || !allSameMove(available, equalPieces)) {
      for (const candidate of group) ambiguous.add(candidate.index);
      continue;
    }
    targetMoves.set(key, {
      target: { zoneId: first.zoneId, cell: first.cell, move: first.move },
      index: first.index,
    });
    for (const candidate of available) equivalent.add(candidate.index);
  }

  for (const [pieceId] of candidates.pieces) {
    const chosen = pieceMoves.get(pieceId);
    if (chosen === undefined || ambiguous.has(chosen.index)) continue;
    for (const alias of aliases(state, pieceId, shown.pieces, named)) {
      if (pieceMoves.has(alias)) continue;
      const aliasCandidates = candidates.pieces.get(alias) ?? [];
      if (aliasCandidates.some((candidate) => !sameMove(chosen.move, candidate.move))) continue;
      pieceMoves.set(alias, chosen);
    }
  }

  const sourceEntries = new Map<EntityId, SourceEntry[]>();
  const covered = shown.coveredPieces ?? new Set<EntityId>();
  const placeCounts = openTopPlaceCounts(state, seat, covered, ordinary);
  for (const option of options) {
    const coveredOpenTop = coveredOpenTopOption(state, seat, covered, option);
    const placeKeyForOption = `${option.pieceId}\u0000${placeKey(option.zoneId, option.cell)}`;
    const multipleAtPlace = (placeCounts.get(placeKeyForOption) ?? 0) > 1;
    if (
      (prompted && !coveredOpenTop) ||
      (ambiguous.has(option.index) && !coveredOpenTop) ||
      (!shown.pieces.has(option.pieceId) && !coveredOpenTop) ||
      !shown.zones.has(option.zoneId) ||
      (coveredOpenTop && multipleAtPlace)
    )
      continue;
    const entry: SourceEntry = {
      zoneId: option.zoneId,
      cell: option.cell,
      move: option.move,
      index: option.index,
    };
    const group = sourceEntries.get(option.pieceId) ?? [];
    group.push(entry);
    sourceEntries.set(option.pieceId, group);
  }
  if (!prompted) {
    for (const [pieceId, group] of [...sourceEntries]) {
      for (const entry of group) {
        for (const alias of aliases(state, pieceId, shown.pieces, named)) {
          const aliasGroup = sourceEntries.get(alias) ?? [];
          const conflict = aliasGroup.some(
            (target) =>
              target.zoneId === entry.zoneId &&
              sameCell(target.cell, entry.cell) &&
              !sameMove(target.move, entry.move),
          );
          if (conflict) continue;
          if (
            !aliasGroup.some(
              (target) => target.zoneId === entry.zoneId && sameCell(target.cell, entry.cell),
            )
          ) {
            aliasGroup.push({ ...entry });
          }
          sourceEntries.set(alias, aliasGroup);
        }
      }
    }
  }

  const represented = new Set<number>(equivalent);
  for (const candidate of pieceMoves.values()) represented.add(candidate.index);
  for (const { index } of targetMoves.values()) represented.add(index);
  for (const group of sourceEntries.values()) {
    for (const entry of group) represented.add(entry.index);
  }
  const buttons: { move: Move; label: string; offTable: EntityId | null }[] = [];
  for (const candidate of ordinary) {
    const option = componentOption(candidate);
    const lookThroughTarget =
      option !== null &&
      shown.coveredPieces?.has(option.pieceId) === true &&
      ownerOpenTopPiece(state, seat, option.pieceId) &&
      sourceEntries.get(option.pieceId)?.some((entry) => entry.index === candidate.index) === true;
    if (represented.has(candidate.index) && (!ambiguous.has(candidate.index) || lookThroughTarget))
      continue;
    const offTable = offTablePiece(state, candidate.move, shown.pieces, shown.coveredPieces);
    buttons.push({
      move: candidate.move,
      label: moveLabel(state, candidate.move, view),
      offTable,
    });
  }
  const pending = view.pendingDecision;
  // An optional prompt can be skipped; a required one can be taken back while the engine allows it.
  const decline =
    pending !== null && (pending.required === false || pending.canDecline)
      ? declineMove(seat)
      : null;
  const sheetActions = sheetActionMap(
    state,
    view,
    (state.project.sheets ?? []).filter((sheet) => sheet.shownInPlay !== false),
    seat,
  );
  const sheetMoveIds = new Set([...sheetActions.values()].map((move) => move.id));
  const sources = new Map<EntityId, ChoiceTarget[]>(
    [...sourceEntries].map(([pieceId, group]) => [
      pieceId,
      group.map((entry) => ({
        zoneId: entry.zoneId,
        cell: entry.cell,
        move: entry.move,
      })),
    ]),
  );
  return {
    selections,
    pieceMoves: new Map([...pieceMoves].map(([pieceId, candidate]) => [pieceId, candidate.move])),
    sources,
    piles: new Map(),
    targetMoves: [...targetMoves.values()]
      .sort((left, right) => left.index - right.index)
      .map(({ target }) => target),
    buttons:
      shown.filterSheetActions === false
        ? buttons
        : buttons.filter((button) => !sheetMoveIds.has(button.move.id)),
    decline,
  };
}

/** The action-bar instruction for the seat, using only its redacted view. */
export function instruction(
  state: GameState,
  seat: SeatId,
  choices: Choices,
  visibleSheetActions?: ReadonlyMap<string, Move>,
): string {
  const view = viewFor(state, seat);
  if (view.status === "ended" || state.status === "ended") return "";
  if (!usesRuleRuntime(state.project) && state.pendingDecision === null) {
    return "Move any piece.";
  }
  const actor = seatToAct(state, seat);
  if (actor !== seat) return `Waiting for ${seatName(state, actor) ?? actor}.`;
  const prompt = view.pendingDecision?.prompt;
  if (prompt !== null && prompt !== undefined) return promptText(state, view, prompt);
  const hasPlaces = choices.targetMoves.length > 0;
  const hasPieces =
    choices.pieceMoves.size > 0 ||
    (choices.sources.size > 0 && !hasPlaces) ||
    choices.selections.length > 0;
  const sheetActions =
    visibleSheetActions ??
    sheetActionMap(
      state,
      view,
      (state.project.sheets ?? []).filter((sheet) => sheet.shownInPlay !== false),
      seat,
    );
  const hasButtons =
    choices.buttons.length > 0 || choices.selections.length > 0 || sheetActions.size > 0;
  if (!hasPieces && !hasPlaces && !hasButtons) return "Nothing to do.";
  if (hasPieces && !hasPlaces && !hasButtons) return "Choose a piece to play.";
  if (!hasPieces && hasPlaces && !hasButtons) return "Choose a place.";
  if (!hasPieces && !hasPlaces && hasButtons) return "Choose an action.";
  if (hasPieces && !hasPlaces && hasButtons) return "Choose a piece or an action.";
  if (!hasPieces && hasPlaces && hasButtons) return "Choose a place or an action.";
  if (hasPieces && hasPlaces && !hasButtons) return "Choose a piece or a place.";
  return "Choose a piece, a place or an action.";
}

/** Places to highlight for a selected source, or the direct targets otherwise. */
export function legalTargetsFor(
  choices: Choices,
  selected: EntityId | null,
): readonly ChoiceTarget[] {
  const pileZone = pileZoneFromSelection(selected);
  if (pileZone !== null) {
    return (choices.piles.get(pileZone) ?? []).filter((target) => target.action !== "shuffle");
  }
  if (selected !== null) return choices.sources.get(selected) ?? [];
  return choices.targetMoves;
}
