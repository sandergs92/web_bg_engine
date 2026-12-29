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
import { shownName, moveLabel, seatToAct, zoneName } from "../playMoves.js";
import { layoutTable } from "../table/layout.js";
import { pileSelectionKey } from "../table/types.js";
import type { Choices, SelectionChoice } from "./choices.js";
import { instruction, legalTargetsFor, readChoices } from "./choices.js";
import { describeItem, moveForPiece, moveForPlace, resolveSelection } from "./resolve.js";
import type { ResolveNames } from "./resolve.js";
import type { SceneItem } from "../table/scene.js";
import { moveTemplate, parsePlayMove, validatePlayMoveText } from "./moveText.js";
import type { DebugMoveControls } from "../shell/DebugDrawer.js";
import { useDiceMotion } from "../table/stage/useDiceMotion.js";

const FOLLOW_DELAY_MS = 700;
const REFUSAL_MS = 4000;
const REFUSAL_TEXT = "That move is not possible now.";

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
  selectionButtons: readonly {
    move: Move;
    label: string;
    disabled: boolean;
    pressed?: boolean;
    activates?: boolean;
  }[];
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
  };
  names: ResolveNames;
  labelFor(move: Move): string | null;
  canSeePiece(id: EntityId): boolean;
  describe(item: SceneItem): string | null;
  onPiece(id: EntityId): void;
  onPlace(zoneId: EntityId, cell: CellAddress | null): void;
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

/** The prompt seat is public turn order; no prompt content is read from it. */
function actorFor(state: GameState, fallback: SeatId): SeatId {
  if (state.pendingDecision !== null) return state.pendingDecision.seatId;
  return seatToAct(state, fallback);
}

function shownFor(state: GameState, viewer: SeatId, seeEverything: boolean) {
  const playerView = viewFor(state, viewer);
  const view = seeEverything ? null : playerView;
  const layout = layoutTable(state, { viewer, view, play: true });
  return {
    pieces: new Set(
      layout.zones.flatMap((zone) =>
        zone.pieces.flatMap((piece) =>
          piece.componentId === null || zone.hidden ? [] : [piece.componentId],
        ),
      ),
    ),
    zones: new Set(layout.zones.filter((zone) => !zone.hidden).map((zone) => zone.zoneId)),
  };
}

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

interface DisplaySnapshot {
  state: GameState;
  playerView: PlayerView;
  events: readonly GameEvent[];
  instruction: string;
  names: ResolveNames;
}

interface SelectionGroup {
  key: string;
  choices: readonly SelectionChoice[];
  overlapping: boolean;
}

function proposedValues(choice: SelectionChoice): readonly EntityId[] {
  const value = choice.move.payload[choice.select.field];
  if (!Array.isArray(value)) return [];
  const ids = value.filter(
    (item): item is EntityId => typeof item === "string" && choice.select.of.includes(item),
  );
  return ids.filter((id, index) => ids.indexOf(id) === index);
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
  const [selectionDraft, setSelectionDraft] = useState<SelectionDraft | null>(null);
  const [activeSelectionDraft, setActiveSelectionDraft] = useState<ActiveSelectionDraft | null>(
    null,
  );
  const displayRef = useRef<DisplaySnapshot | null>(null);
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
  const pileZones = useMemo(() => new Set(choices.piles.keys()), [choices.piles]);
  const selectionValues = useMemo(() => {
    if (selectionDraft?.state === session.state && selectionDraft.seat === validViewer) {
      return selectionDraft.values;
    }
    return new Map(choices.selections.map((choice) => [choice.move.id, proposedValues(choice)]));
  }, [choices.selections, selectionDraft, session.state, validViewer]);
  const selectionGroups = useMemo(
    () => makeSelectionGroups(choices.selections),
    [choices.selections],
  );
  const activeSelectionIds = useMemo(() => {
    if (
      activeSelectionDraft?.state === session.state &&
      activeSelectionDraft.seat === validViewer
    ) {
      return activeSelectionDraft.values;
    }
    return new Map(
      selectionGroups
        .filter((group) => group.overlapping)
        .map((group) => [group.key, group.choices[0]!.move.id]),
    );
  }, [activeSelectionDraft, selectionGroups, session.state, validViewer]);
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
        if (!shown.pieces.has(id)) continue;
        result.set(id, {
          label: choice.select.label ?? "Choose",
          checked: chosen.includes(id),
        });
      }
    }
    return result;
  }, [choices.selections, selectionIsActive, selectionValues, shown.pieces]);
  const pendingForViewer = playerView.pendingDecision?.seatId === validViewer;
  const labelView = pendingForViewer || seeEverything ? undefined : playerView;
  const labelFor = useCallback(
    (move: Move): string | null =>
      move.label === undefined ? null : moveLabel(session.state, move, labelView),
    [labelView, session.state],
  );
  const selectionButtons = useMemo(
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
          label: moveLabel(session.state, move, labelView),
          disabled: overlapping && !active ? false : invalidChoice,
          ...(overlapping ? { pressed: active, activates: !active } : {}),
        };
      }),
    [
      activeSelectionIds,
      choices.selections,
      labelView,
      selectionGroups,
      session.state,
      selectionValues,
    ],
  );
  const canSeePiece = useCallback(
    (id: EntityId): boolean =>
      seeEverything ||
      pendingForViewer ||
      playerView.components.some((component) => component.id === id),
    [pendingForViewer, playerView.components, seeEverything],
  );
  const names = useMemo<ResolveNames>(() => {
    const visible = seeEverything
      ? null
      : new Set(playerView.components.map((component) => component.id));
    return {
      piece: (id) => (canSeePiece(id) ? playPieceName(session.state, id, visible) : "Piece"),
      zone: (id) => zoneName(session.state, id) ?? "Zone",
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
    (item: SceneItem): string | null =>
      describeItem(item, descriptionChoices, selected, names, labelFor),
    [descriptionChoices, labelFor, names, selected],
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
      setActiveSelectionDraft({ state: session.state, seat: validViewer, values });
    },
    [
      activeSelectionIds,
      choices.selections,
      selectionGroups,
      selectionIsActive,
      session.state,
      validViewer,
    ],
  );
  const play = useCallback(
    (move: Move | undefined): void => {
      if (move === undefined) {
        setRefusal(REFUSAL_TEXT);
        return;
      }
      setSelectionDraft(null);
      setActiveSelectionDraft(null);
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
    [diceMotion.finish, onSessionChange, session],
  );

  const onToggleChoice = useCallback(
    (moveId: EntityId, pieceId: EntityId): void => {
      const choice = choices.selections.find((candidate) => candidate.move.id === moveId);
      if (choice === undefined || !choice.select.of.includes(pieceId)) return;
      if (!selectionIsActive(choice) || !shown.pieces.has(pieceId)) return;
      diceMotion.finish();
      const current = selectionValues.get(moveId) ?? [];
      const choosing = !current.includes(pieceId);
      if (choosing && current.length >= choice.select.maximum) {
        setRefusal(REFUSAL_TEXT);
        return;
      }
      const next = choosing ? [...current, pieceId] : current.filter((id) => id !== pieceId);
      const values = new Map(selectionValues);
      values.set(moveId, next);
      setSelectionDraft({ state: session.state, seat: validViewer, values });
    },
    [
      choices.selections,
      diceMotion.finish,
      selectionIsActive,
      selectionValues,
      session.state,
      shown.pieces,
      validViewer,
    ],
  );
  const onPiece = useCallback(
    (id: EntityId): void => {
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
    [choices, onToggleChoice, play, selectionIsActive],
  );
  const onPlace = useCallback(
    (zoneId: EntityId, cell: CellAddress | null): void => {
      play(moveForPlace(choices, selected, zoneId, cell) ?? undefined);
    },
    [choices, play, selected],
  );
  const onDrop = useCallback(
    (id: EntityId, zoneId: EntityId, cell: CellAddress | null): void => {
      play(moveForPlace(choices, id, zoneId, cell) ?? undefined);
    },
    [choices, play],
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
    }),
    [choices, choiceOptions, freePlay, selected],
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

  const currentInstruction = instruction(session.state, validViewer, choices);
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
    (item: SceneItem): string | null =>
      describeItem(item, descriptionChoices, selected, display.names, labelFor),
    [descriptionChoices, display.names, labelFor, selected],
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
    selectionButtons,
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
    canSeePiece,
    describe,
    onPiece,
    onPlace,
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
