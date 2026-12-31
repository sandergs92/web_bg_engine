import { useCallback, useMemo, useState } from "react";
import type { EntityId, GameState, Move, PlayerView, SeatId } from "@web-bg/engine";
import { moveLabel } from "../playMoves.js";
import type { Choices, SelectionChoice } from "./choices.js";
import { resolveSelection } from "./resolve.js";

interface SelectionDraft {
  state: GameState;
  seat: SeatId;
  values: ReadonlyMap<EntityId, readonly EntityId[]>;
}

interface ActiveSelectionDraft {
  state: GameState;
  seat: SeatId;
  values: ReadonlyMap<string, EntityId>;
}

interface SelectionGroup {
  key: string;
  choices: readonly SelectionChoice[];
  overlapping: boolean;
}

export interface SelectionButton {
  move: Move;
  label: string;
  disabled: boolean;
  pressed?: boolean;
  activates?: boolean;
}

/** Describe the current piece selection without naming the game or its pieces. */
export function selectionHint(choice: SelectionChoice, chosen: readonly EntityId[]): string {
  const label = choice.select.label ?? "Choose";
  const constrained = choice.select.minimum > 0 || choice.select.minimum === choice.select.maximum;
  const count = constrained
    ? `${chosen.length} of ${choice.select.maximum} chosen`
    : `${chosen.length} chosen`;
  return `${label}: ${count}. Click a piece to choose it or take it back.`;
}

function orderIds(
  ids: readonly EntityId[],
  pieceOrder?: ReadonlyMap<EntityId, number>,
): EntityId[] {
  return [...ids].sort(
    (left, right) =>
      (pieceOrder?.get(left) ?? Number.MAX_SAFE_INTEGER) -
      (pieceOrder?.get(right) ?? Number.MAX_SAFE_INTEGER),
  );
}

function proposedValues(
  choice: SelectionChoice,
  pieceOrder?: ReadonlyMap<EntityId, number>,
): readonly EntityId[] {
  const value = choice.move.payload[choice.select.field];
  if (!Array.isArray(value)) return [];
  const ids = value.filter(
    (item): item is EntityId => typeof item === "string" && choice.select.of.includes(item),
  );
  return orderIds(ids.filter((id, index) => ids.indexOf(id) === index), pieceOrder);
}

function sharesPieces(left: SelectionChoice, right: SelectionChoice): boolean {
  return left.select.of.some((id) => right.select.of.includes(id));
}

function makeSelectionGroups(selections: readonly SelectionChoice[]): readonly SelectionGroup[] {
  const groups: SelectionChoice[][] = [];
  for (const choice of selections) {
    const matching = groups.filter((group) => group.some((other) => sharesPieces(choice, other)));
    const merged = [...matching.flat(), choice];
    for (const group of matching) groups.splice(groups.indexOf(group), 1);
    groups.push(merged);
  }
  return groups.map((choices) => ({
    key: choices
      .map((choice) => choice.move.id)
      .sort()
      .join("\u0000"),
    choices,
    overlapping: choices.length > 1,
  }));
}

/** Own the unsent piece choices while Play owns the authoritative session. */
export function useSelections({
  state,
  viewer,
  choices,
  visiblePieces,
  pieceOrder,
  labelView,
  finishMotion,
  onRefusal,
}: {
  state: GameState;
  viewer: SeatId;
  choices: Choices;
  visiblePieces: ReadonlySet<EntityId>;
  pieceOrder?: ReadonlyMap<EntityId, number>;
  labelView: PlayerView | undefined;
  finishMotion(): void;
  onRefusal(): void;
}) {
  const [selectionDraft, setSelectionDraft] = useState<SelectionDraft | null>(null);
  const [activeSelectionDraft, setActiveSelectionDraft] = useState<ActiveSelectionDraft | null>(
    null,
  );
  const selectionValues = useMemo(() => {
    if (selectionDraft?.state === state && selectionDraft.seat === viewer) {
      return selectionDraft.values;
    }
    return new Map(
      choices.selections.map((choice) => [choice.move.id, proposedValues(choice, pieceOrder)]),
    );
  }, [choices.selections, pieceOrder, selectionDraft, state, viewer]);
  const selectionGroups = useMemo(
    () => makeSelectionGroups(choices.selections),
    [choices.selections],
  );
  const activeSelectionIds = useMemo(() => {
    if (activeSelectionDraft?.state === state && activeSelectionDraft.seat === viewer) {
      return activeSelectionDraft.values;
    }
    return new Map(
      selectionGroups
        .filter((group) => group.overlapping)
        .map((group) => [group.key, group.choices[0]!.move.id]),
    );
  }, [activeSelectionDraft, selectionGroups, state, viewer]);
  const selectionIsActive = useCallback(
    (choice: SelectionChoice): boolean => {
      const group = selectionGroups.find((candidate) =>
        candidate.choices.some((item) => item.move.id === choice.move.id),
      );
      return (
        group === undefined ||
        !group.overlapping ||
        activeSelectionIds.get(group.key) === choice.move.id
      );
    },
    [activeSelectionIds, selectionGroups],
  );
  const choiceOptions = useMemo(() => {
    const result = new Map<EntityId, { label: string; checked: boolean }>();
    for (const choice of choices.selections) {
      if (!selectionIsActive(choice)) continue;
      const chosen = selectionValues.get(choice.move.id) ?? [];
      for (const id of choice.select.of) {
        if (!visiblePieces.has(id)) continue;
        result.set(id, {
          label: choice.select.label ?? "Choose",
          checked: chosen.includes(id),
        });
      }
    }
    return result;
  }, [choices.selections, selectionIsActive, selectionValues, visiblePieces]);
  const selectionInstruction = useMemo(() => {
    const choice = choices.selections.find((candidate) => selectionIsActive(candidate));
    if (choice === undefined) return null;
    return selectionHint(choice, selectionValues.get(choice.move.id) ?? []);
  }, [choices.selections, selectionIsActive, selectionValues]);
  const selectionButtons = useMemo<readonly SelectionButton[]>(
    () =>
      choices.selections.map((choice) => {
        const chosen = selectionValues.get(choice.move.id) ?? [];
        const move = resolveSelection(choice, chosen);
        const group = selectionGroups.find((candidate) =>
          candidate.choices.some((item) => item.move.id === choice.move.id),
        );
        const overlapping = group?.overlapping === true;
        const active = !overlapping || activeSelectionIds.get(group.key) === choice.move.id;
        const invalidChoice =
          chosen.length < choice.select.minimum || chosen.length > choice.select.maximum;
        return {
          move,
          label: moveLabel(state, move, labelView),
          disabled: overlapping && !active ? false : invalidChoice,
          ...(overlapping ? { pressed: active, activates: !active } : {}),
        };
      }),
    [activeSelectionIds, choices.selections, labelView, selectionGroups, state, selectionValues],
  );
  const onActivateSelection = useCallback(
    (move: Move): void => {
      const choice = choices.selections.find((candidate) => candidate.move.id === move.id);
      if (choice === undefined || selectionIsActive(choice)) return;
      const group = selectionGroups.find((candidate) =>
        candidate.choices.some((item) => item.move.id === choice.move.id),
      );
      if (group === undefined || !group.overlapping) return;
      const values = new Map(activeSelectionIds);
      values.set(group.key, choice.move.id);
      setActiveSelectionDraft({ state, seat: viewer, values });
    },
    [activeSelectionIds, choices.selections, selectionGroups, selectionIsActive, state, viewer],
  );
  const onToggleChoice = useCallback(
    (moveId: EntityId, pieceId: EntityId): void => {
      const choice = choices.selections.find((candidate) => candidate.move.id === moveId);
      if (choice === undefined || !choice.select.of.includes(pieceId)) return;
      if (!selectionIsActive(choice) || !visiblePieces.has(pieceId)) return;
      finishMotion();
      const current = selectionValues.get(moveId) ?? [];
      const choosing = !current.includes(pieceId);
      if (choosing && current.length >= choice.select.maximum) {
        onRefusal();
        return;
      }
      const next = orderIds(
        choosing ? [...current, pieceId] : current.filter((id) => id !== pieceId),
        pieceOrder,
      );
      const values = new Map(selectionValues);
      values.set(moveId, next);
      setSelectionDraft({ state, seat: viewer, values });
    },
    [
      choices.selections,
      finishMotion,
      onRefusal,
      selectionIsActive,
      selectionValues,
      state,
      visiblePieces,
      pieceOrder,
      viewer,
    ],
  );
  const clearSelections = useCallback(() => {
    setSelectionDraft(null);
    setActiveSelectionDraft(null);
  }, []);
  return {
    selectionButtons,
    selectionInstruction,
    choiceOptions,
    selectionIsActive,
    onActivateSelection,
    onToggleChoice,
    clearSelections,
  };
}
