import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { usesRuleRuntime, viewFor } from "@web-bg/engine";
import type {
  CellAddress,
  EntityId,
  GameEvent,
  GameState,
  JsonValue,
  Move,
  PlayerView,
  Project,
  Seat,
  SeatId,
} from "@web-bg/engine";
import TableCanvas, { componentLabel } from "./TableCanvas.js";
import type { Scheme } from "./theme/tokens.js";
import { eventSentence, formatValue } from "./eventSentences.js";
import { parseDealNumber } from "./workspaceState.js";
import { moveTemplate, parsePlayMove, validatePlayMoveText } from "./play/moveText.js";
export { eventSentence } from "./eventSentences.js";
export { parsePlayMove, validatePlayMoveText } from "./play/moveText.js";
import { applyPlayMove, createPlaySession, playView, type PlaySession } from "./playSession.js";
import {
  buttonMoves,
  componentMoves,
  componentName,
  declineMove,
  moveFor,
  moveForZone,
  moveLabel,
  offeredMoves,
  promptText,
  seatToAct,
  targetCells,
  targetZones,
} from "./playMoves.js";

export interface EventNode {
  event: GameEvent;
  children: EventNode[];
}

function isBookkeepingEvent(event: GameEvent): boolean {
  return (
    event.type === "window.opened" ||
    event.type === "window.closed" ||
    event.type === "effect.queued" ||
    event.type === "effect.resolved"
  );
}

function collapseBookkeeping(nodes: readonly EventNode[]): EventNode[] {
  return nodes.flatMap((node) => {
    const children = collapseBookkeeping(node.children);
    return isBookkeepingEvent(node.event) ? children : [{ ...node, children }];
  });
}

export function nestEvents(events: readonly GameEvent[], showTimingWindows = true): EventNode[] {
  const nodes = events.map((event): EventNode => ({ event, children: [] }));
  const bySequence = new Map(nodes.map((node) => [node.event.sequence, node]));
  const roots: EventNode[] = [];
  for (const node of nodes) {
    const parent = bySequence.get(node.event.cause.parentSequence ?? -1);
    const ancestry = new Set<number>([node.event.sequence]);
    let ancestor = parent;
    while (ancestor && !ancestry.has(ancestor.event.sequence)) {
      ancestry.add(ancestor.event.sequence);
      ancestor = bySequence.get(ancestor.event.cause.parentSequence ?? -1);
    }
    if (parent && !ancestor) parent.children.push(node);
    else roots.push(node);
  }
  return showTimingWindows ? roots : collapseBookkeeping(roots);
}

export function EventItems({
  nodes,
  state,
  visible,
}: {
  nodes: readonly EventNode[];
  state?: GameState;
  visible?: PlayerView;
}) {
  return (
    <>
      {nodes.map(({ event, children }) => (
        <li key={event.sequence}>
          <details>
            <summary>
              #{event.sequence}{" "}
              {state === undefined
                ? eventSentence(event)
                : eventSentence(state, event, {
                    ...(visible === undefined ? {} : { visible }),
                  })}
            </summary>
            <pre>{JSON.stringify(event, null, 2)}</pre>
          </details>
          {children.length > 0 && (
            <ol>
              <EventItems
                nodes={children}
                {...(state === undefined ? {} : { state })}
                {...(visible === undefined ? {} : { visible })}
              />
            </ol>
          )}
        </li>
      ))}
    </>
  );
}

interface DerivedEntry {
  key: string;
  label: string;
  value: JsonValue;
}

function isRecordList(value: JsonValue): boolean {
  return Array.isArray(value) && value.some((item) => typeof item === "object" && item !== null);
}

/** The public, per-seat game summary; hidden derived values never come from state directly. */
export function GamePanel({ state, view }: { state: GameState; view: PlayerView }) {
  const derivedValues = view.derivedValues ?? {};
  const entries: DerivedEntry[] = [];
  for (const definition of state.project.derivedValues) {
    if (definition.perSeat === true) {
      for (const seat of state.seats) {
        const key = `${definition.id}::${seat.id}`;
        if (Object.prototype.hasOwnProperty.call(derivedValues, key)) {
          entries.push({
            key,
            label: `${seat.displayName} — ${definition.name}`,
            value: derivedValues[key]!,
          });
        }
      }
    } else if (Object.prototype.hasOwnProperty.call(derivedValues, definition.id)) {
      entries.push({
        key: definition.id,
        label: definition.name,
        value: derivedValues[definition.id]!,
      });
    }
  }

  const ended = view.status === "ended";
  const phase = state.project.phases.find((candidate) => candidate.id === view.phasePointer);
  // Only what the view contains: scores may depend on hidden cards.
  const ranking = view.ranking ?? [];

  return (
    <section aria-label="Game">
      <h2>Game</h2>
      {ended && (
        <p className="game-result">
          <strong>{view.endReason ?? "Game over"}.</strong>{" "}
          {state.seats
            .map((seat) => `${seat.displayName}: ${view.results?.[seat.id] ?? "no result"}`)
            .join("; ")}
        </p>
      )}
      <p>Turn {state.turn ?? 1}</p>
      <p>Phase {phase?.name ?? "None"}</p>
      {entries.length > 0 && (
        <details className="derived-values" open={entries.length <= 6}>
          <summary>Values</summary>
          {entries.map((entry) =>
            isRecordList(entry.value) ? (
              <details className="derived-records" key={entry.key}>
                <summary>{entry.label}</summary>
                <p>{formatValue(state, entry.value, { visible: view })}</p>
              </details>
            ) : (
              <p key={entry.key}>
                <strong>{entry.label}:</strong> {formatValue(state, entry.value, { visible: view })}
              </p>
            ),
          )}
        </details>
      )}
      {ranking.length > 0 && (
        <div className="game-outcome">
          <h3>Scores and ranking</h3>
          <ul>
            {ranking.map((seatId) => {
              const seat = state.seats.find((candidate) => candidate.id === seatId);
              const score = view.scores?.[seatId];
              const rank = view.ranks?.[seatId];
              return (
                <li key={seatId}>
                  {seat?.displayName ?? seatId}
                  {score === undefined ? "" : ` — score ${score}`}
                  {rank === undefined ? "" : ` — rank ${rank}`}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

export interface PlayDebugControls {
  moveText: string;
  validationError: string | null;
  onMoveTextChange: (text: string) => void;
  onApplyMove: () => void;
  events: readonly GameEvent[];
  state: GameState;
  visible: PlayerView | null;
  showInternalNames: boolean;
}

export interface PlayUi {
  session: PlaySession | null;
  player: SeatId;
  fullLog: boolean;
  showTimingWindows: boolean;
  moveNumber: number;
  moveText: string;
  followActiveSeat: boolean;
  selectedComponentId?: EntityId;
  actionError?: string;
}

export function manualMoveForZone(
  moves: readonly Move[],
  componentId: EntityId,
  zoneId: EntityId,
): Move | undefined {
  return moves.find(
    (move) => move.payload.componentId === componentId && move.payload.toZoneId === zoneId,
  );
}

export function movesForComponent(
  state: GameState,
  player: SeatId,
  selectedComponentId: EntityId | undefined,
  componentId: EntityId,
  selectedMoves: readonly Move[],
): Move[] {
  if (componentId === selectedComponentId) return selectedMoves as Move[];
  return componentMoves(offeredMoves(state, player), componentId);
}

export interface OtherSeatZoneSummary {
  zoneId: EntityId;
  seatId: SeatId;
  seatName: string;
  zoneName: string;
  count: number;
  componentNames: string[] | null;
}

export function otherSeatZoneSummaries(
  state: GameState,
  player: SeatId,
  seeEverything: boolean,
): OtherSeatZoneSummary[] {
  const visibleZones = seeEverything
    ? null
    : new Set(viewFor(state, player).zones.map((zone) => zone.id));
  return state.zones
    .filter((zone) => zone.seatId !== null && zone.seatId !== player)
    .map((zone) => {
      const definition = state.project.zoneDefinitions.find(
        (candidate) => candidate.id === zone.definitionId,
      );
      const seat = state.seats.find((candidate) => candidate.id === zone.seatId);
      const visible = visibleZones === null || visibleZones.has(zone.id);
      return {
        zoneId: zone.id,
        seatId: zone.seatId!,
        seatName: seat?.displayName ?? zone.seatId!,
        zoneName: definition?.name ?? zone.definitionId,
        count: zone.componentIds.length,
        componentNames: visible
          ? zone.componentIds.map((componentId) => componentLabel(state, componentId))
          : null,
      };
    });
}

export function freshUi(
  project: Project,
  layoutId: EntityId,
  seats: readonly Seat[],
  seed: number,
  initialSession?: PlaySession,
): PlayUi {
  if (seats.length === 0) {
    return {
      session: null,
      player: "",
      fullLog: false,
      showTimingWindows: false,
      moveNumber: 1,
      moveText: moveTemplate("", 1),
      followActiveSeat: true,
    };
  }
  let session: PlaySession;
  if (initialSession === undefined) {
    session = createPlaySession(project, layoutId, seats, seed);
  } else {
    // Resume without serializing the immutable earlier-state history.
    const { states: earlierStates, ...sessionData } = initialSession;
    session = { ...structuredClone(sessionData), states: earlierStates };
  }
  const firstPlayer = session.seats[0]?.id ?? "";
  const player = seatToAct(session.state, firstPlayer);
  const moveNumber = initialSession === undefined ? 1 : session.moves.length + 1;
  return {
    session,
    player,
    fullLog: false,
    showTimingWindows: false,
    moveNumber,
    followActiveSeat: true,
    moveText: moveTemplate(player, moveNumber),
  };
}

/** Apply a chosen move and advance the followed seat without requiring JSON in the UI. */
export function applyMoveToUi(current: PlayUi, move: Move): PlayUi {
  const currentPlayer = current.session?.seats.some((seat) => seat.id === current.player) ?? false;
  if (current.session === null || !currentPlayer) {
    return { ...current, actionError: "No valid player seat is available." };
  }
  const nextNumber = current.moveNumber + 1;
  try {
    const nextSession = applyPlayMove(current.session, move);
    const firstResultEvent = nextSession.events[current.session.events.length];
    const nextPlayer = current.followActiveSeat
      ? seatToAct(nextSession.state, current.player)
      : current.player;
    const next: PlayUi = {
      ...current,
      session: nextSession,
      player: nextPlayer,
      moveNumber: nextNumber,
      moveText: moveTemplate(nextPlayer, nextNumber),
    };
    delete next.actionError;
    // With rules, an accepted move starts with a window or an answer.
    if (firstResultEvent?.type === "move.rejected") {
      next.actionError =
        typeof firstResultEvent.payload.reason === "string"
          ? firstResultEvent.payload.reason
          : "Move was refused.";
    } else {
      delete next.selectedComponentId;
    }
    return next;
  } catch (error) {
    return { ...current, actionError: error instanceof Error ? error.message : String(error) };
  }
}

/** Select a component, or play its only move when it is clicked for a second time. */
export function clickComponent(current: PlayUi, componentId: EntityId): PlayUi {
  const validPlayer = current.session?.seats.some((seat) => seat.id === current.player) ?? false;
  if (current.session === null || !validPlayer) return current;
  const candidates = componentMoves(
    offeredMoves(current.session.state, current.player),
    componentId,
  );
  if (candidates.length === 0) {
    const next = { ...current };
    delete next.selectedComponentId;
    delete next.actionError;
    return next;
  }
  if (current.selectedComponentId === componentId && candidates.length === 1) {
    return applyMoveToUi(current, candidates[0]!);
  }
  const next = { ...current, selectedComponentId: componentId };
  delete next.actionError;
  return next;
}

/** Play the unique offered move for a clicked or dropped zone and optional cell. */
export function clickZone(
  current: PlayUi,
  componentId: EntityId | undefined,
  zoneId: EntityId,
  cell?: CellAddress | null,
): PlayUi {
  const validPlayer = current.session?.seats.some((seat) => seat.id === current.player) ?? false;
  if (current.session === null || !validPlayer) return current;
  const moves = offeredMoves(current.session.state, current.player);
  let move =
    componentId === undefined
      ? moveForZone(moves, zoneId, cell)
      : moveFor(moves, componentId, zoneId, cell);
  if (
    move === undefined &&
    componentId !== undefined &&
    !usesRuleRuntime(current.session.state.project)
  ) {
    // Preserve the original manual zone-click behavior when cell matching is ambiguous.
    move = manualMoveForZone(moves, componentId, zoneId);
  }
  if (move === undefined) {
    return {
      ...current,
      actionError:
        componentId === undefined
          ? "No unique legal move matches that zone."
          : "No legal move matches that component and zone.",
    };
  }
  return applyMoveToUi(current, move);
}

/** What one seat can do now: its moves without a target on the table, or its prompt. */
export function MovePanel({
  state,
  player,
  selectedComponentId,
  onMove,
}: {
  state: GameState;
  player: SeatId;
  selectedComponentId?: EntityId | undefined;
  onMove: (move: Move) => void;
}) {
  const view = viewFor(state, player);
  const pending = view.pendingDecision;
  const actingSeat = seatToAct(state, player);
  const moves = offeredMoves(state, player);
  const choices = pending === null ? buttonMoves(moves) : moves;
  const waitingFor = state.seats.find((seat) => seat.id === actingSeat);
  const hasButtons = choices.length > 0 || pending?.canDecline === true;
  const hasComponentMoves = moves.some((move) => move.type === "component.move");
  // Only a piece this seat can move is named, so a leftover selection reveals nothing.
  const selectedName =
    selectedComponentId !== undefined &&
    moves.some(
      (move) => move.type === "component.move" && move.payload.componentId === selectedComponentId,
    )
      ? (componentName(state, selectedComponentId) ?? "Piece")
      : undefined;
  return (
    <section aria-label="Your move">
      <h2>Your move</h2>
      {state.status === "ended" ? (
        <p>The game has ended.</p>
      ) : actingSeat !== player ? (
        <p>{`Waiting for ${waitingFor?.displayName ?? actingSeat}`}</p>
      ) : (
        <div {...(pending === null ? {} : { "aria-label": "Prompt" })}>
          {pending?.prompt != null && <h3>{promptText(state, view, pending.prompt)}</h3>}
          {choices.map((move) => (
            <button key={move.id} type="button" onClick={() => onMove(move)}>
              {moveLabel(state, move)}
            </button>
          ))}
          {pending?.canDecline === true && (
            <button type="button" onClick={() => onMove(declineMove(player))}>
              {moveLabel(state, declineMove(player))}
            </button>
          )}
          {pending === null && selectedName !== undefined && (
            <p>{`${selectedName} selected. Click where it goes.`}</p>
          )}
          {pending === null && selectedName === undefined && !hasButtons && (
            <p>
              {hasComponentMoves ? "Click or drag a piece on the table." : "No moves available."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export default function PlayMode({
  project,
  layoutId,
  seats,
  seed = 42,
  initialSession,
  onSessionChange,
  onStartDeal,
  seeEverything = false,
  scheme = "light",
  showInternalNames = false,
  fullLog: fullLogProp,
  showTimingWindows: showTimingWindowsProp,
  renderDebugDrawer,
}: {
  project: Project;
  layoutId: EntityId;
  seats: readonly Seat[];
  seed?: number;
  initialSession?: PlaySession;
  onSessionChange?: (session: PlaySession) => void;
  onStartDeal?: (seed: number) => void;
  seeEverything?: boolean;
  scheme?: Scheme;
  showInternalNames?: boolean;
  fullLog?: boolean;
  showTimingWindows?: boolean;
  renderDebugDrawer?: (controls: PlayDebugControls | null) => ReactNode;
}) {
  const [ui, setUi] = useState<PlayUi>(() =>
    freshUi(project, layoutId, seats, seed, initialSession),
  );
  const [dealNumberText, setDealNumberText] = useState("");
  const skipInitialReset = useRef(true);
  useEffect(() => {
    if (skipInitialReset.current) {
      skipInitialReset.current = false;
      return;
    }
    setUi(freshUi(project, layoutId, seats, seed));
    setDealNumberText("");
  }, [project, layoutId, seats, seed]);
  useEffect(() => {
    if (ui.session !== null) onSessionChange?.(ui.session);
  }, [ui.session, onSessionChange]);

  const { session, player, moveText, followActiveSeat, selectedComponentId, actionError } = ui;
  const fullLog = fullLogProp ?? ui.fullLog;
  const showTimingWindows = showTimingWindowsProp ?? ui.showTimingWindows;
  const validationError = validatePlayMoveText(moveText);
  const dealNumber = parseDealNumber(dealNumberText);
  if (session === null) {
    return (
      <main className="play-mode legacy-editor">
        <section className="play-canvas" aria-label="Play canvas">
          {actionError !== undefined && <p role="alert">{actionError}</p>}
          <p role="alert">No valid player seat is available.</p>
        </section>
        <aside className="play-sidebar" aria-label="Play sidebar" />
        {renderDebugDrawer?.(null)}
      </main>
    );
  }
  const validPlayer = session.seats.some((seat) => seat.id === player);
  const view = validPlayer ? playView(session, player, fullLog) : null;
  const moves = validPlayer ? offeredMoves(session.state, player) : [];
  const legalZoneIds =
    validPlayer && selectedComponentId !== undefined ? targetZones(moves, selectedComponentId) : [];
  const legalCells = legalZoneIds.flatMap((zoneId) =>
    selectedComponentId === undefined
      ? []
      : targetCells(moves, selectedComponentId, zoneId).map((cell) => ({ zoneId, cell })),
  );
  const otherSeats = validPlayer
    ? otherSeatZoneSummaries(session.state, player, seeEverything)
    : [];

  function applyMove(): void {
    setUi((current) => {
      const error = validatePlayMoveText(current.moveText);
      if (current.session === null || error !== null) return current;
      return applyMoveToUi(current, parsePlayMove(current.moveText));
    });
  }

  function setActionError(message: string): void {
    setUi((current) => ({ ...current, actionError: message }));
  }

  function selectComponent(componentId: EntityId): void {
    setUi((current) => clickComponent(current, componentId));
  }

  function applySelectedMove(move: Move): void {
    setUi((current) => applyMoveToUi(current, move));
  }

  return (
    <main className="play-mode legacy-editor">
      <section className="play-canvas" aria-label="Play canvas">
        {view === null ? (
          <p role="alert">No valid player seat is available.</p>
        ) : (
          <TableCanvas
            state={session.state}
            scheme={scheme}
            player={player}
            seeEverything={seeEverything}
            legalZoneIds={legalZoneIds}
            legalCells={legalCells}
            {...(selectedComponentId === undefined ? {} : { selectedComponentId })}
            onSelectComponent={selectComponent}
            onSelectZone={(zoneId, cell) => {
              setUi((current) => clickZone(current, current.selectedComponentId, zoneId, cell));
            }}
            onComponentMove={(componentId, toZoneId, point, cell) => {
              void point;
              setUi((current) => clickZone(current, componentId, toZoneId, cell));
            }}
            onDropError={setActionError}
          />
        )}
      </section>
      <aside className="play-sidebar" aria-label="Play sidebar">
        {actionError !== undefined && (
          <p role="alert" className="canvas-error">
            {actionError}
          </p>
        )}
        {validPlayer && (
          <MovePanel
            state={session.state}
            player={player}
            selectedComponentId={selectedComponentId}
            onMove={applySelectedMove}
          />
        )}
        {view !== null && <GamePanel state={session.state} view={view.state} />}
        <ul aria-label="Seats">
          {session.seats.map((seat) => (
            <li key={seat.id}>
              {seat.displayName} ({seat.kind})
            </li>
          ))}
        </ul>
        {otherSeats.length > 0 && (
          <section aria-label="Other seats">
            <h2>Other seats</h2>
            <ul>
              {otherSeats.map((summary) => (
                <li key={summary.zoneId}>
                  <strong>{summary.seatName}</strong>: {summary.zoneName} — {summary.count}
                  {summary.componentNames !== null && summary.componentNames.length > 0
                    ? ` (${summary.componentNames.join(", ")})`
                    : ""}
                </li>
              ))}
            </ul>
          </section>
        )}
        <label>
          Player
          <select
            value={player}
            onChange={(event) =>
              setUi((current) => {
                const next = { ...current, player: event.target.value };
                delete next.selectedComponentId;
                delete next.actionError;
                return next;
              })
            }
          >
            {session.seats.map((seat) => (
              <option key={seat.id} value={seat.id}>
                {seat.displayName}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={followActiveSeat}
            onChange={(event) =>
              setUi((current) => ({
                ...current,
                followActiveSeat: event.target.checked,
              }))
            }
          />
          Follow the active seat
        </label>
        {renderDebugDrawer === undefined && (
          <>
            <label>
              <input
                type="checkbox"
                checked={fullLog}
                onChange={(event) => setUi({ ...ui, fullLog: event.target.checked })}
              />
              Full local log (privileged)
            </label>
            <label>
              <input
                type="checkbox"
                checked={showTimingWindows}
                onChange={(event) => setUi({ ...ui, showTimingWindows: event.target.checked })}
              />
              Show timing windows
            </label>
          </>
        )}
        <button type="button" onClick={() => setUi(freshUi(project, layoutId, seats, seed))}>
          Reset
        </button>
        {renderDebugDrawer === undefined && (
          <details className="debug-drawer">
            <summary>Debug move JSON</summary>
            <label>
              Deal number
              <input
                type="number"
                min={0}
                max={4294967295}
                step={1}
                value={dealNumberText}
                onChange={(event) => setDealNumberText(event.currentTarget.value)}
              />
            </label>
            {/* The deal number gives away the order of every deck. */}
            {seeEverything && <p>{`This game is deal ${seed}.`}</p>}
            {dealNumberText !== "" && dealNumber === null && (
              <p role="alert">Use a whole number from 0 to 4294967295.</p>
            )}
            <button
              type="button"
              onClick={() => {
                if (dealNumber !== null) onStartDeal?.(dealNumber);
              }}
            >
              Start this deal
            </button>
            <label>
              Manual move JSON
              <textarea
                value={moveText}
                onChange={(event) => setUi({ ...ui, moveText: event.target.value })}
              />
            </label>
            {validationError !== null && <p role="alert">{validationError}</p>}
            <button
              type="button"
              disabled={validationError !== null || !validPlayer}
              onClick={applyMove}
            >
              Apply
            </button>
          </details>
        )}
        <section>
          <h2>Game log</h2>
          <ol>
            <EventItems
              nodes={nestEvents(view?.events ?? [], showTimingWindows)}
              state={session.state}
              {...(fullLog || view === null ? {} : { visible: view.state })}
            />
          </ol>
        </section>
      </aside>
      {renderDebugDrawer?.({
        moveText,
        validationError,
        onMoveTextChange: (text) => setUi((current) => ({ ...current, moveText: text })),
        onApplyMove: applyMove,
        events: view?.events ?? [],
        state: session.state,
        visible: view?.state ?? null,
        showInternalNames,
      })}
    </main>
  );
}
