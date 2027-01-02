import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "@mantine/hooks";
import { usesRuleRuntime, viewFor } from "@web-bg/engine";
import type {
  CellAddress,
  EntityId,
  GameEvent,
  GameState,
  Move,
  PlayerView,
  SeatId,
} from "@web-bg/engine";
import { applyPlayMove, lastMoveRefused } from "../playSession.js";
import type { PlaySession } from "../playSession.js";
import { playView } from "../playSession.js";
import { cellNameForState } from "../cellNames.js";
import { shownName, moveLabel, seatToAct, zoneName } from "../playMoves.js";
import { isBackState, layoutTable, visiblePieceIds } from "../table/layout.js";
import { resolvePieceKey } from "../table/pieceKeys.js";
import { pileSelectionKey } from "../table/types.js";
import type { Choices } from "./choices.js";
import { instruction, legalTargetsFor, readChoices } from "./choices.js";
import { describeItem, moveForPiece, moveForPlace } from "./resolve.js";
import type { ResolveNames } from "./resolve.js";
import { useSelections } from "./useSelections.js";
import type { SelectionButton } from "./useSelections.js";
import {
  changedSheetCells,
  sheetActionDescription,
  sheetActionMap,
  withoutSheetActions,
} from "./sheetChoices.js";
import type { SceneItem } from "../table/scene.js";
import { moveTemplate, parsePlayMove, validatePlayMoveText } from "./moveText.js";
import type { DebugMoveControls } from "../shell/DebugDrawer.js";
import { useDiceMotion } from "../table/stage/useDiceMotion.js";
import { tokens } from "../theme/tokens.js";

const FOLLOW_DELAY_MS = 700;
const REFUSAL_MS = 4000;
const REFUSAL_TEXT = "That move is not possible now.";
const SHEET_HIGHLIGHT_MS = tokens.play.sheetChangeFadeMs;

export interface UsePlayOptions {
  session: PlaySession;
  onSessionChange(session: PlaySession): void;
  seeEverything?: boolean;
  showInternalNames?: boolean;
}

export interface PlayController {
  session: PlaySession;
  state: GameState;
  viewer: SeatId;
  actor: SeatId;
  follow: boolean;
  selected: EntityId | null;
  refusal: string | null;
  playerView: PlayerView;
  tableView: PlayerView | null;
  choices: Choices;
  barChoices: Choices;
  selectionButtons: readonly SelectionButton[];
  barSelectionButtons: readonly SelectionButton[];
  rollMotion: ReturnType<typeof useDiceMotion>;
  motionEvents: readonly GameEvent[];
  displayState: GameState;
  displayPlayerView: PlayerView;
  displayEvents: readonly GameEvent[];
  displayInstruction: string;
  displayNames: ResolveNames;
  displayDescribe(item: SceneItem): string | null;
  finishMotion(): void;
  onActivateSelection(move: Move): void;
  freePlay: boolean;
  pileZones: ReadonlySet<EntityId>;
  instruction: string;
  interaction: {
    selected: EntityId | null;
    legalPieces: ReadonlySet<EntityId>;
    legalTargets: ReturnType<typeof legalTargetsFor>;
    choiceOptions: ReadonlyMap<EntityId, { label: string; checked: boolean }>;
    actionableSheetCells: ReadonlySet<string>;
    sheetActionCandidates: ReadonlySet<string>;
    sheetHighlights: ReadonlySet<string>;
  };
  names: ResolveNames;
  labelFor(move: Move): string | null;
  /** What a move does, in words, also when its author gave it no label. */
  describeMove(move: Move): string;
  canSeePiece(id: EntityId): boolean;
  isBackState(id: EntityId): boolean;
  openTopPieceIds: ReadonlySet<EntityId>;
  describe(item: SceneItem): string | null;
  onPiece(id: EntityId): void;
  onPlace(zoneId: EntityId, cell: CellAddress | null): void;
  onSheetCell(item: Extract<SceneItem, { kind: "sheetCell" }>): void;
  onSheetActionVisibilityChange(ids: ReadonlySet<string>): void;
  onDrop(id: EntityId, zoneId: EntityId, cell: CellAddress | null): void;
  onPile(zoneId: EntityId): void;
  onPileDrop(pileZoneId: EntityId, zoneId: EntityId, cell: CellAddress | null): void;
  canShuffle(zoneId: EntityId): boolean;
  onShuffle(zoneId: EntityId): void;
  onClear(): void;
  onRefuse(): void;
  onMove(move: Move): void;
  onViewSeat(seatId: SeatId): void;
  onFollowChange(follow: boolean): void;
  debugControls: DebugMoveControls;
}

function firstSeat(session: PlaySession): SeatId {
  return session.seats[0]?.id ?? "";
}

function backStatePieces(state: GameState): ReadonlySet<EntityId> {
  const result = new Set<EntityId>();
  const definitions = new Map(
    state.project.componentDefinitions.map((definition) => [definition.id, definition]),
  );
  for (const zone of state.zones) {
    for (const id of zone.componentIds) {
      const component = state.components.find((candidate) => candidate.id === id);
      if (component !== undefined && isBackState(component, definitions)) result.add(id);
    }
  }
  return result;
}

/** The prompt seat is public turn order; no prompt content is read from it. */
function actorFor(state: GameState, fallback: SeatId): SeatId {
  if (state.pendingDecision !== null) return state.pendingDecision.seatId;
  return seatToAct(state, fallback);
}

function shownFor(state: GameState, viewer: SeatId, seeEverything: boolean) {
  const playerView = viewFor(state, viewer);
  const view = seeEverything ? null : playerView;
  const layout = layoutTable(state, { viewer, view, play: true });
  const pieceOrder = new Map<EntityId, number>();
  for (const zone of layout.zones) {
    for (const piece of zone.pieces) {
      if (piece.pileTop !== true) continue;
      for (const [index, key] of (piece.pile?.members ?? []).entries()) {
        const id = resolvePieceKey(state, key);
        if (id !== null && !pieceOrder.has(id)) pieceOrder.set(id, index);
      }
    }
  }
  const pieces = visiblePieceIds(state, layout);
  const coveredPieces = new Set<EntityId>();
  if (!seeEverything) {
    for (const zone of layout.zones) {
      const definition = zone.definition;
      if (definition.topVisible !== true) continue;
      const instance = state.zones.find((candidate) => candidate.id === zone.zoneId);
      if ((instance?.seatId ?? definition.owner) !== viewer) continue;
      for (const component of playerView.components) {
        if (component.zoneId === zone.zoneId && !pieces.has(component.id)) {
          coveredPieces.add(component.id);
        }
      }
    }
  }
  return {
    pieces,
    coveredPieces,
    openTopPieceIds: coveredPieces,
    pieceOrder,
    zones: new Set(layout.zones.filter((zone) => !zone.hidden).map((zone) => zone.zoneId)),
    sheets: layout.sheets,
    filterSheetActions: false,
  };
}

interface DisplaySnapshot {
  state: GameState;
  playerView: PlayerView;
  events: readonly GameEvent[];
  instruction: string;
  names: ResolveNames;
}

function playPieceName(
  state: GameState,
  id: EntityId,
  visible: ReadonlySet<EntityId> | null,
): string {
  const name = shownName(state, id) ?? "Piece";
  const component = state.components.find((candidate) => candidate.id === id);
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component?.definitionId,
  );
  if (definition?.type !== "die" || definition.name !== undefined) return name;
  const siblings = state.components.filter(
    (candidate) =>
      candidate.definitionId === component?.definitionId &&
      (visible === null || visible.has(candidate.id)),
  );
  const ordinal = siblings.findIndex((candidate) => candidate.id === id) + 1;
  return ordinal > 0 ? `${name} ${ordinal}` : name;
}

/** Session, redacted view, selection and refusal state shared by the Play widgets. */
export function usePlay({
  session,
  onSessionChange,
  seeEverything = false,
  showInternalNames = false,
}: UsePlayOptions): PlayController {
  const fallback = firstSeat(session);
  const freePlay =
    session.state.pendingDecision === null && !usesRuleRuntime(session.state.project);
  // The first picture is already the acting seat's, so no other seat's hand shows for a moment.
  const [firstViewer] = useState<SeatId>(() =>
    freePlay ? fallback : actorFor(session.state, fallback),
  );
  const [fixedSeat, setFixedSeat] = useState<SeatId>(firstViewer);
  const [followedSeat, setFollowedSeat] = useState<SeatId>(firstViewer);
  const actor = freePlay
    ? session.seats.some((seat) => seat.id === fixedSeat)
      ? fixedSeat
      : fallback
    : actorFor(session.state, fallback);
  const [follow, setFollow] = useState(true);
  const [selected, setSelected] = useState<EntityId | null>(null);
  const displayRef = useRef<DisplaySnapshot | null>(null);
  const sheetViewRef = useRef<{ view: PlayerView; viewer: SeatId } | null>(null);
  const [sheetHighlights, setSheetHighlights] = useState<ReadonlySet<string>>(new Set());
  const [sheetHighlightStarted, setSheetHighlightStarted] = useState<number | undefined>(undefined);
  const [visibleSheetCells, setVisibleSheetCells] = useState<ReadonlySet<string> | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const template = moveTemplate(actor, session.moves.length + 1);
  // What was typed belongs to the position it was typed in; every other position has its template.
  const [draft, setDraft] = useState<{ template: string; text: string } | null>(null);
  const moveText = draft?.template === template ? draft.text : template;
  const setMoveText = useCallback((text: string): void => setDraft({ template, text }), [template]);
  const reducedMotion = useReducedMotion() === true;

  useEffect(() => {
    if (!follow || freePlay) return;
    const delay = reducedMotion ? 0 : FOLLOW_DELAY_MS;
    const timer = window.setTimeout(() => setFollowedSeat(actor), delay);
    return () => window.clearTimeout(timer);
  }, [actor, follow, freePlay, reducedMotion]);

  useEffect(() => {
    if (refusal === null) return;
    const timer = window.setTimeout(() => setRefusal(null), REFUSAL_MS);
    return () => window.clearTimeout(timer);
  }, [refusal]);

  useEffect(() => {
    if (session.seats.some((seat) => seat.id === fixedSeat)) return;
    setFixedSeat(actor);
    setFollowedSeat(actor);
  }, [actor, fixedSeat, session.seats]);

  const viewer = freePlay ? fixedSeat : follow ? followedSeat : fixedSeat;
  const validViewer = session.seats.some((seat) => seat.id === viewer) ? viewer : actor;
  const playerView = useMemo(
    () => viewFor(session.state, validViewer),
    [session.state, validViewer],
  );
  const tableView = seeEverything ? null : playerView;
  const shown = useMemo(
    () => shownFor(session.state, validViewer, seeEverything),
    [session.state, validViewer, seeEverything],
  );
  const motionEvents = useMemo(
    () => (seeEverything ? session.events : playView(session, validViewer, false).events),
    [seeEverything, session, validViewer],
  );
  const diceMotion = useDiceMotion({
    state: session.state,
    events: motionEvents,
    visiblePieces: shown.pieces,
    reducedMotion,
  });
  const choices = useMemo(
    () => readChoices(session.state, validViewer, shown),
    [session.state, validViewer, shown],
  );
  useEffect(() => {
    const previous = sheetViewRef.current;
    sheetViewRef.current = { view: playerView, viewer: validViewer };
    if (previous === null || previous.viewer !== validViewer) {
      setSheetHighlights(new Set());
      setSheetHighlightStarted(undefined);
      return;
    }
    const changed = changedSheetCells(session.state, previous.view, playerView, shown.sheets);
    setSheetHighlights(changed);
    setSheetHighlightStarted(changed.size === 0 ? undefined : performance.now());
    if (changed.size === 0) return;
    const timer = window.setTimeout(() => {
      setSheetHighlights(new Set());
      setSheetHighlightStarted(undefined);
    }, SHEET_HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [playerView, session.state, shown.sheets, validViewer]);
  const pileZones = useMemo(() => new Set(choices.piles.keys()), [choices.piles]);
  const pendingForViewer = playerView.pendingDecision?.seatId === validViewer;
  const labelView = pendingForViewer || seeEverything ? undefined : playerView;
  // Covered pieces of the player's own open pile are chosen in its list.
  const selectablePieces = useMemo(
    () => new Set([...shown.pieces, ...shown.coveredPieces]),
    [shown],
  );
  const labelFor = useCallback(
    (move: Move): string | null =>
      move.label === undefined ? null : moveLabel(session.state, move, labelView),
    [labelView, session.state],
  );
  const describeMove = useCallback(
    // Always the player's own view: a face-down piece keeps its name to itself, also in a prompt.
    (move: Move): string => moveLabel(session.state, move, playerView),
    [playerView, session.state],
  );
  const {
    selectionButtons,
    selectionInstruction,
    choiceOptions,
    selectionIsActive,
    onActivateSelection,
    onToggleChoice,
    clearSelections,
  } = useSelections({
    state: session.state,
    viewer: validViewer,
    choices,
    visiblePieces: selectablePieces,
    pieceOrder: shown.pieceOrder,
    labelView,
    finishMotion: diceMotion.finish,
    onRefusal: () => setRefusal(REFUSAL_TEXT),
  });
  const offeredSheetActions = useMemo(
    () => sheetActionMap(session.state, playerView, shown.sheets, validViewer, selectionButtons),
    [playerView, session.state, shown.sheets, validViewer, selectionButtons],
  );
  const sheetActions = useMemo(() => {
    if (visibleSheetCells === null) return offeredSheetActions;
    return new Map([...offeredSheetActions].filter(([id]) => visibleSheetCells.has(id)));
  }, [offeredSheetActions, visibleSheetCells]);
  const barChoices = useMemo(
    () => withoutSheetActions(choices, sheetActions),
    [choices, sheetActions],
  );
  const barSelectionButtons = useMemo(() => {
    const ids = new Set([...sheetActions.values()].map((move) => move.id));
    return selectionButtons.filter((button) => !ids.has(button.move.id));
  }, [selectionButtons, sheetActions]);
  const onSheetActionVisibilityChange = useCallback((ids: ReadonlySet<string>): void => {
    setVisibleSheetCells((current) => {
      if (
        current !== null &&
        current.size === ids.size &&
        [...current].every((id) => ids.has(id))
      ) {
        return current;
      }
      return ids;
    });
  }, []);
  const hiddenBackPieces = useMemo(() => backStatePieces(session.state), [session.state]);
  const isBackStateForPiece = useCallback(
    (id: EntityId): boolean => hiddenBackPieces.has(id),
    [hiddenBackPieces],
  );
  const canSeePiece = useCallback(
    (id: EntityId): boolean => {
      if (!seeEverything && !pendingForViewer && hiddenBackPieces.has(id)) return false;
      return (
        seeEverything ||
        pendingForViewer ||
        playerView.components.some((component) => component.id === id)
      );
    },
    [hiddenBackPieces, pendingForViewer, playerView.components, seeEverything],
  );
  const names = useMemo<ResolveNames>(() => {
    const visible = seeEverything
      ? null
      : new Set(playerView.components.map((component) => component.id));
    return {
      piece: (id) => (canSeePiece(id) ? playPieceName(session.state, id, visible) : "Piece"),
      zone: (id) => zoneName(session.state, id) ?? "Zone",
      cell: (zoneId, cell) => cellNameForState(session.state, zoneId, cell),
    };
  }, [canSeePiece, pendingForViewer, playerView.components, seeEverything, session.state]);
  const descriptionChoices = useMemo(
    () => ({
      ...choices,
      selections: choices.selections.filter((choice) => selectionIsActive(choice)),
    }),
    [choices, selectionIsActive],
  );
  const describe = useCallback(
    (item: SceneItem): string | null => {
      const ordinary = describeItem(item, descriptionChoices, selected, names, labelFor);
      if (ordinary !== null) return ordinary;
      if (item.kind === "sheetCell" && sheetActions.has(item.id)) {
        return sheetActionDescription(item);
      }
      return null;
    },
    [descriptionChoices, labelFor, names, selected, sheetActions],
  );

  const play = useCallback(
    (move: Move | undefined): void => {
      if (move === undefined) {
        setRefusal(REFUSAL_TEXT);
        return;
      }
      clearSelections();
      diceMotion.finish();
      try {
        const next = applyPlayMove(session, move);
        if (lastMoveRefused(session, next)) {
          // It changed nothing. Recorded, it would cost an undo step, and a reload that
          // replays the game would stop at it.
          setSelected(null);
          setRefusal(REFUSAL_TEXT);
          return;
        }
        onSessionChange(next);
        setSelected(null);
        setRefusal(null);
      } catch {
        setRefusal(REFUSAL_TEXT);
      }
    },
    [clearSelections, diceMotion.finish, onSessionChange, session],
  );

  const onSheetCell = useCallback(
    (item: Extract<SceneItem, { kind: "sheetCell" }>): void => {
      const move = sheetActions.get(item.id);
      if (move !== undefined) play(move);
    },
    [play, sheetActions],
  );
  const onPiece = useCallback(
    (key: EntityId): void => {
      const id = resolvePieceKey(session.state, key);
      if (id === null) return;
      const selection = choices.selections.find(
        (candidate) => candidate.select.of.includes(id) && selectionIsActive(candidate),
      );
      if (selection !== undefined) {
        onToggleChoice(selection.move.id, id);
        return;
      }
      const direct = moveForPiece(choices, id);
      if (direct !== null) {
        play(direct);
        return;
      }
      if (choices.sources.has(id)) setSelected(id);
    },
    [choices, onToggleChoice, play, selectionIsActive, session.state],
  );
  const onPlace = useCallback(
    (zoneId: EntityId, cell: CellAddress | null): void => {
      play(moveForPlace(choices, selected, zoneId, cell) ?? undefined);
    },
    [choices, play, selected],
  );
  const onDrop = useCallback(
    (key: EntityId, zoneId: EntityId, cell: CellAddress | null): void => {
      const id = resolvePieceKey(session.state, key);
      if (id === null) return;
      play(moveForPlace(choices, id, zoneId, cell) ?? undefined);
    },
    [choices, play, session.state],
  );
  const onPile = useCallback(
    (zoneId: EntityId): void => {
      const targets = choices.piles.get(zoneId) ?? [];
      const draw = targets.find((target) => target.action === "draw");
      if (draw !== undefined) {
        play(draw.move);
        return;
      }
      if (targets.some((target) => target.action !== "shuffle")) {
        setSelected(pileSelectionKey(zoneId));
      } else {
        setSelected(null);
      }
    },
    [choices.piles, play],
  );
  const onPileDrop = useCallback(
    (pileZoneId: EntityId, zoneId: EntityId, cell: CellAddress | null): void => {
      play(moveForPlace(choices, pileSelectionKey(pileZoneId), zoneId, cell) ?? undefined);
    },
    [choices, play],
  );
  const canShuffle = useCallback(
    (zoneId: EntityId): boolean =>
      choices.piles.get(zoneId)?.some((target) => target.action === "shuffle") ?? false,
    [choices.piles],
  );
  const onShuffle = useCallback(
    (zoneId: EntityId): void => {
      const shuffle = choices.piles.get(zoneId)?.find((target) => target.action === "shuffle");
      if (shuffle !== undefined) play(shuffle.move);
    },
    [choices.piles, play],
  );
  const onClear = useCallback(() => setSelected(null), []);
  const onRefuse = useCallback(() => setRefusal(REFUSAL_TEXT), []);
  const onViewSeat = useCallback(
    (seatId: SeatId): void => {
      diceMotion.finish();
      setFixedSeat(seatId);
      setFollow(false);
      setSelected(null);
    },
    [diceMotion.finish],
  );
  const onFollowChange = useCallback(
    (next: boolean): void => {
      diceMotion.finish();
      if (!next) setFixedSeat(validViewer);
      if (next) setFollowedSeat(actor);
      setFollow(next);
      setSelected(null);
    },
    [actor, diceMotion.finish, validViewer],
  );

  const interaction = useMemo(
    () => ({
      selected,
      legalPieces: freePlay
        ? new Set<EntityId>()
        : new Set([
            ...choices.pieceMoves.keys(),
            ...choices.sources.keys(),
            ...choiceOptions.keys(),
          ]),
      legalTargets: legalTargetsFor(choices, selected),
      choiceOptions,
      actionableSheetCells: new Set(sheetActions.keys()),
      sheetActionCandidates: new Set(offeredSheetActions.keys()),
      sheetHighlights,
      sheetHighlightStarted,
      reducedMotion,
    }),
    [
      choices,
      choiceOptions,
      freePlay,
      selected,
      sheetActions,
      offeredSheetActions,
      sheetHighlights,
      sheetHighlightStarted,
      reducedMotion,
    ],
  );
  const validationError = validatePlayMoveText(moveText);
  const debugEvents = motionEvents;
  const debugControls: DebugMoveControls = {
    moveText,
    validationError,
    onMoveTextChange: setMoveText,
    onApplyMove: () => {
      if (validationError !== null) return;
      try {
        play(parsePlayMove(moveText));
      } catch {
        setRefusal(REFUSAL_TEXT);
      }
    },
    events: debugEvents,
    state: session.state,
    visible: seeEverything ? null : playerView,
    showInternalNames,
  };

  const currentInstruction =
    selectionInstruction ?? instruction(session.state, validViewer, choices, sheetActions);
  const currentSnapshot: DisplaySnapshot = {
    state: session.state,
    playerView,
    events: motionEvents,
    instruction: currentInstruction,
    names,
  };
  const pending = diceMotion.pending();
  if (!pending) displayRef.current = currentSnapshot;
  const display = pending && displayRef.current !== null ? displayRef.current : currentSnapshot;
  const displayDescribe = useCallback(
    (item: SceneItem): string | null => {
      const ordinary = describeItem(
        item,
        descriptionChoices,
        selected,
        display.names,
        labelFor,
        choiceOptions,
        (key) => resolvePieceKey(session.state, key),
      );
      if (ordinary !== null) return ordinary;
      if (item.kind === "sheetCell" && sheetActions.has(item.id)) {
        return sheetActionDescription(item);
      }
      return null;
    },
    [descriptionChoices, display.names, labelFor, selected, sheetActions],
  );

  return {
    session,
    state: session.state,
    viewer: validViewer,
    actor,
    follow,
    selected,
    refusal,
    playerView,
    tableView,
    choices,
    barChoices,
    selectionButtons,
    barSelectionButtons,
    rollMotion: diceMotion,
    motionEvents,
    displayState: display.state,
    displayPlayerView: display.playerView,
    displayEvents: display.events,
    displayInstruction: display.instruction,
    displayNames: display.names,
    displayDescribe,
    finishMotion: diceMotion.finish,
    onActivateSelection,
    freePlay,
    pileZones,
    instruction: currentInstruction,
    interaction,
    names,
    labelFor,
    describeMove,
    canSeePiece,
    isBackState: isBackStateForPiece,
    openTopPieceIds: shown.openTopPieceIds,
    describe,
    onPiece,
    onPlace,
    onSheetCell,
    onSheetActionVisibilityChange,
    onDrop,
    onPile,
    onPileDrop,
    canShuffle,
    onShuffle,
    onClear,
    onRefuse,
    onMove: play,
    onViewSeat,
    onFollowChange,
    debugControls,
  };
}
