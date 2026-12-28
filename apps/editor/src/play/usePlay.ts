import { useCallback, useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "@mantine/hooks";
import { usesRuleRuntime, viewFor } from "@web-bg/engine";
import type { CellAddress, EntityId, GameState, Move, PlayerView, SeatId } from "@web-bg/engine";
import { applyPlayMove, lastMoveRefused } from "../playSession.js";
import type { PlaySession } from "../playSession.js";
import { playView } from "../playSession.js";
import { shownName, moveLabel, seatToAct, zoneName } from "../playMoves.js";
import { layoutTable } from "../table/layout.js";
import { pileSelectionKey } from "../table/types.js";
import type { Choices } from "./choices.js";
import { instruction, legalTargetsFor, readChoices } from "./choices.js";
import { describeItem, moveForPiece, moveForPlace } from "./resolve.js";
import type { ResolveNames } from "./resolve.js";
import type { SceneItem } from "../table/scene.js";
import { moveTemplate, parsePlayMove, validatePlayMoveText } from "./moveText.js";
import type { DebugMoveControls } from "../shell/DebugDrawer.js";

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
  freePlay: boolean;
  pileZones: ReadonlySet<EntityId>;
  instruction: string;
  interaction: {
    selected: EntityId | null;
    legalPieces: ReadonlySet<EntityId>;
    legalTargets: ReturnType<typeof legalTargetsFor>;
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
  const choices = useMemo(
    () => readChoices(session.state, validViewer, shown),
    [session.state, validViewer, shown],
  );
  const pileZones = useMemo(() => new Set(choices.piles.keys()), [choices.piles]);

  const pendingForViewer = playerView.pendingDecision?.seatId === validViewer;
  const labelView = pendingForViewer || seeEverything ? undefined : playerView;
  const labelFor = useCallback(
    (move: Move): string | null =>
      move.label === undefined ? null : moveLabel(session.state, move, labelView),
    [labelView, session.state],
  );
  const canSeePiece = useCallback(
    (id: EntityId): boolean =>
      seeEverything ||
      pendingForViewer ||
      playerView.components.some((component) => component.id === id),
    [pendingForViewer, playerView.components, seeEverything],
  );
  const names = useMemo<ResolveNames>(
    () => ({
      piece: (id) => (canSeePiece(id) ? (shownName(session.state, id) ?? "Piece") : "Piece"),
      zone: (id) => zoneName(session.state, id) ?? "Zone",
    }),
    [canSeePiece, session.state],
  );
  const describe = useCallback(
    (item: SceneItem): string | null => describeItem(item, choices, selected, names, labelFor),
    [choices, labelFor, names, selected],
  );

  const play = useCallback(
    (move: Move | undefined): void => {
      if (move === undefined) {
        setRefusal(REFUSAL_TEXT);
        return;
      }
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
    [onSessionChange, session],
  );

  const onPiece = useCallback(
    (id: EntityId): void => {
      const direct = moveForPiece(choices, id);
      if (direct !== null) {
        play(direct);
        return;
      }
      if (choices.sources.has(id)) setSelected(id);
    },
    [choices, play],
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
      const shuffle = choices.piles
        .get(zoneId)
        ?.find((target) => target.action === "shuffle");
      if (shuffle !== undefined) play(shuffle.move);
    },
    [choices.piles, play],
  );
  const onClear = useCallback(() => setSelected(null), []);
  const onRefuse = useCallback(() => setRefusal(REFUSAL_TEXT), []);
  const onViewSeat = useCallback((seatId: SeatId): void => {
    setFixedSeat(seatId);
    setFollow(false);
    setSelected(null);
  }, []);
  const onFollowChange = useCallback(
    (next: boolean): void => {
      if (!next) setFixedSeat(validViewer);
      if (next) setFollowedSeat(actor);
      setFollow(next);
      setSelected(null);
    },
    [actor, validViewer],
  );

  const interaction = useMemo(
    () => ({
      selected,
      legalPieces: freePlay
        ? new Set<EntityId>()
        : new Set([...choices.pieceMoves.keys(), ...choices.sources.keys()]),
      legalTargets: legalTargetsFor(choices, selected),
    }),
    [choices, freePlay, selected],
  );
  const validationError = validatePlayMoveText(moveText);
  const debugEvents = seeEverything ? session.events : playView(session, validViewer, false).events;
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
    freePlay,
    pileZones,
    instruction: instruction(session.state, validViewer, choices),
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
