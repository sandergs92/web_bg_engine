import type { GameState, Move, PlayerView, SeatId } from "@web-bg/engine";
import type { SheetLayout } from "../table/layout.js";
import { sheetCellId, sheetCellValue } from "../table/sheets.js";
import type { SceneSheetCellItem } from "../table/types.js";
import type { Choices } from "./choices.js";

function actionForMove(state: GameState, move: Move): string | null {
  const matches = state.project.coreActions.filter((action) => {
    const prefix = `${action.id}:`;
    if (!move.id.startsWith(prefix)) return false;
    const suffix = move.id.slice(prefix.length);
    return /^(?:\d+|generated:\d+)$/.test(suffix);
  });
  matches.sort((left, right) => right.id.length - left.id.length);
  return matches[0]?.id ?? null;
}

export interface SheetActionSelectionButton {
  move: Move;
  disabled: boolean;
  activates?: boolean;
}

/** One offered action in the viewed seat's own column makes that cell usable. */
export function sheetActionMap(
  state: GameState,
  view: PlayerView,
  sheets: readonly Pick<SheetLayout, "id" | "rows">[],
  viewer: SeatId,
  selectionButtons?: readonly SheetActionSelectionButton[],
): ReadonlyMap<string, Move> {
  const result = new Map<string, Move>();
  const moves = view.legalMoves ?? [];
  const moveActions = new Map(moves.map((move) => [move.id, actionForMove(state, move)]));
  for (const sheet of sheets) {
    for (const row of sheet.rows) {
      const actionId = row.actionId;
      if (actionId === undefined) continue;
      const offered = moves.filter(
        (move) => move.actor === viewer && moveActions.get(move.id) === actionId,
      );
      if (offered.length !== 1) continue;
      const offeredMove = offered[0]!;
      if (offeredMove.select !== undefined && selectionButtons !== undefined) {
        const selection = selectionButtons.find((button) => button.move.id === offeredMove.id);
        if (selection === undefined || selection.disabled || selection.activates === true) continue;
        result.set(sheetCellId(sheet.id, row.id, viewer), selection.move);
      } else {
        result.set(sheetCellId(sheet.id, row.id, viewer), offeredMove);
      }
    }
  }
  return result;
}

/** Keep sheet-backed moves off the ordinary action bar, including off-table buttons. */
export function withoutSheetActions(choices: Choices, actions: ReadonlyMap<string, Move>): Choices {
  const ids = new Set([...actions.values()].map((move) => move.id));
  return {
    ...choices,
    buttons: choices.buttons.filter((button) => !ids.has(button.move.id)),
    selections: choices.selections.filter((selection) => !ids.has(selection.move.id)),
  };
}

export function sheetActionDescription(item: SceneSheetCellItem): string {
  if (item.value === null || item.full === item.rowLabel) return `${item.rowLabel}, choose`;
  return `${item.full}, choose`;
}

function equalJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => equalJson(item, right[index]));
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  const rightKeys = Object.keys(rightRecord);
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key) => Object.hasOwn(rightRecord, key) && equalJson(leftRecord[key], rightRecord[key]),
    )
  );
}

/** Compare only values already present in the two redacted player views. */
export function changedSheetCells(
  state: GameState,
  previous: PlayerView,
  current: PlayerView,
  sheets: readonly Pick<SheetLayout, "id" | "rows">[],
): ReadonlySet<string> {
  const changed = new Set<string>();
  for (const sheet of sheets) {
    for (const row of sheet.rows) {
      if (row.kind === "heading") continue;
      for (const seat of current.seats) {
        const oldSeat = previous.seats.find((candidate) => candidate.id === seat.id);
        const before =
          oldSeat === undefined
            ? null
            : sheetCellValue(state, previous, previous.derivedValues ?? {}, row, oldSeat).value;
        const after = sheetCellValue(state, current, current.derivedValues ?? {}, row, seat).value;
        if (!equalJson(before, after)) changed.add(sheetCellId(sheet.id, row.id, seat.id));
      }
    }
  }
  return changed;
}
