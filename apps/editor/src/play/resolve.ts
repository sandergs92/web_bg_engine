import type { CellAddress, EntityId, Move } from "@web-bg/engine";
import type { Choices } from "./choices.js";
import type { SceneItem } from "../table/types.js";

export interface ResolveNames {
  piece(id: EntityId): string;
  zone(id: EntityId): string;
}

function sameCell(left: CellAddress | null, right: CellAddress | null): boolean {
  if (left === null || right === null) return left === right;
  return left.row === right.row && left.column === right.column;
}

function targetAt(
  choices: Choices,
  selected: EntityId | null,
  zoneId: EntityId,
  cell: CellAddress | null,
) {
  const targets = selected === null ? choices.targetMoves : (choices.sources.get(selected) ?? []);
  return targets.find((target) => target.zoneId === zoneId && sameCell(target.cell, cell));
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
): string | null {
  if (item.kind === "piece") {
    const id = item.piece.componentId;
    if (id === null) return null;
    const name = names.piece(id) || "Piece";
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
        ? `row ${item.cell.row + 1}, column ${item.cell.column + 1}`
        : names.zone(item.zoneId);
    return place.length === 0 || authored.includes(place) ? authored : `${authored}: ${place}`;
  }
  if (selected !== null) {
    const piece = names.piece(selected) || "Piece";
    const zone = names.zone(item.zoneId) || "Zone";
    if (item.kind === "zone") return `Move ${piece} to ${zone}`;
    return `Place ${piece} on ${zone}, row ${item.cell.row + 1}, column ${item.cell.column + 1}`;
  }
  if (item.kind === "zone") return names.zone(item.zoneId) || "Zone";
  return `Row ${item.cell.row + 1}, column ${item.cell.column + 1}`;
}
