import type { CellAddress, EntityId, Move } from "@web-bg/engine";
import type { Choices, SelectionChoice } from "./choices.js";
import { pileChoiceCount, pileZoneFromSelection } from "../table/types.js";
import type { SceneItem } from "../table/types.js";

export interface ResolveNames {
  piece(id: EntityId): string;
  zone(id: EntityId): string;
  cell?(zoneId: EntityId, cell: CellAddress): string;
}

function sameCell(left: CellAddress | null, right: CellAddress | null): boolean {
  if (left === null || right === null) return left === right;
  return left.row === right.row && left.column === right.column;
}

function sceneZoneName(
  item: Extract<SceneItem, { kind: "zone" | "cell" }>,
  names: ResolveNames,
): string {
  return item.label || names.zone(item.zoneId) || "Zone";
}

function sceneCellName(
  item: Extract<SceneItem, { kind: "cell" }>,
  names: ResolveNames,
  capitalize = true,
): string {
  const cell = names.cell?.(item.zoneId, item.cell) ??
    `${capitalize ? "Row" : "row"} ${item.cell.row + 1}, column ${item.cell.column + 1}`;
  return item.label === undefined ? cell : `${item.label}, ${cell}`;
}

function targetAt(
  choices: Choices,
  selected: EntityId | null,
  zoneId: EntityId,
  cell: CellAddress | null,
) {
  const pileZone = pileZoneFromSelection(selected);
  const targets =
    pileZone !== null
      ? (choices.piles.get(pileZone) ?? [])
      : selected === null
        ? choices.targetMoves
        : (choices.sources.get(selected) ?? []);
  return targets.find(
    (target) =>
      target.action !== "shuffle" && target.zoneId === zoneId && sameCell(target.cell, cell),
  );
}

/** Build the concrete move for a piece selection without changing the offered move. */
export function resolveSelection(selection: SelectionChoice, chosen: readonly EntityId[]): Move {
  const field = selection.select.field;
  return {
    ...selection.move,
    payload: { ...selection.move.payload, [field]: [...chosen] },
  };
}

/** The move for a one-click piece, if that piece does not need to be picked up. */
export function moveForPiece(choices: Choices, id: EntityId): Move | null {
  return choices.pieceMoves.get(id) ?? null;
}

/** Resolve a place without ever falling through to another piece's targets. */
export function moveForPlace(
  choices: Choices,
  selected: EntityId | null,
  zoneId: EntityId,
  cell: CellAddress | null,
): Move | null {
  return targetAt(choices, selected, zoneId, cell)?.move ?? null;
}

/** Describe what activating a table item does in the current choice state. */
export function describeItem(
  item: SceneItem,
  choices: Choices,
  selected: EntityId | null,
  names: ResolveNames,
  label?: (move: Move) => string | null,
  choiceOptions?: ReadonlyMap<EntityId, { label: string; checked: boolean }>,
  resolvePiece?: (key: string) => EntityId | null,
): string | null {
  if (item.kind === "piece") {
    const id =
      item.piece.componentId ??
      (item.piece.choosable === true ? resolvePiece?.(item.piece.key) : null) ??
      null;
    if (id === null) {
      if (item.piece.top !== true) return null;
      const pile = choices.piles.get(item.piece.zoneId);
      if (pile === undefined) return null;
      const zone = names.zone(item.piece.zoneId) || "Pile";
      const canDraw = pile.some((target) => target.action === "draw");
      const canMove = pile.some((target) => target.action !== "shuffle");
      if (canDraw) return `Draw from ${zone}`;
      return canMove ? `Pick up from ${zone}` : zone;
    }
    const name = item.piece.componentId === null ? "Face-down card" : names.piece(id) || "Piece";
    const pile = item.piece.pile;
    if (pile !== undefined && pile.count > 1 && item.piece.pileTop === true) {
      const choice = pileChoiceCount(item, choiceOptions, resolvePiece);
      const countText = `${name}, ${pile.count} pieces`;
      const selection = choices.selections.find((candidate) =>
        candidate.select.of.some((pieceId) => pile.members.includes(pieceId)),
      );
      if (selection !== undefined) {
        const label = selection.select.label ?? "Choose";
        return `${label}: ${countText} (${choice.chosen} of ${pile.count} chosen)`;
      }
      return countText;
    }
    const selection = choices.selections.find((candidate) => candidate.select.of.includes(id));
    if (selection !== undefined) {
      return `${selection.select.label ?? "Choose"}: ${name}`;
    }
    const direct = choices.pieceMoves.get(id);
    if (direct !== undefined) return label?.(direct) ?? `Play ${name}`;
    if (choices.sources.has(id)) return `Pick up ${name}`;
    return null;
  }
  if (item.kind !== "zone" && item.kind !== "cell") return null;
  const cell = item.kind === "cell" ? item.cell : null;
  const target = targetAt(choices, selected, item.zoneId, cell);
  if (target === undefined) return null;
  const authored = label?.(target.move);
  if (authored !== null && authored !== undefined) {
    // Many cells share one label; the place tells them apart, also for a screen reader.
    const place =
      item.kind === "cell"
        ? sceneCellName(item, names, false)
        : sceneZoneName(item, names);
    return place.length === 0 || authored.includes(place) ? authored : `${authored}: ${place}`;
  }
  if (selected !== null) {
    const pileZone = pileZoneFromSelection(selected);
    const piece = pileZone === null ? names.piece(selected) || "Piece" : "top piece";
    const zone = sceneZoneName(item, names);
    if (item.kind === "zone") return `Move ${piece} to ${zone}`;
    const place = names.cell?.(item.zoneId, item.cell) ??
      `row ${item.cell.row + 1}, column ${item.cell.column + 1}`;
    return `Place ${piece} on ${zone}, ${place}`;
  }
  if (item.kind === "zone") return sceneZoneName(item, names);
  return sceneCellName(item, names);
}
