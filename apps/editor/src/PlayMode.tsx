import { useEffect, useRef, useState } from "react";
import { usesRuleRuntime, viewFor } from "@web-bg/engine";
import type { CellAddress, EntityId, GameEvent, GameState, Move, Project, Seat, SeatId } from "@web-bg/engine";
import TableCanvas, { componentLabel } from "./TableCanvas.js";
import {
  applyPlayMove,
  createPlaySession,
  playView,
  type PlaySession,
} from "./playSession.js";
import {
  buttonMoves,
  componentMoves,
  declineMove,
  moveFor,
  moveForZone,
  moveLabel,
  offeredMoves,
  seatToAct,
  targetCells,
  targetZones,
} from "./playMoves.js";

export function parsePlayMove(text: string): Move {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Malformed move JSON: ${message}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Move must be a non-array object.");
  }
  const candidate = parsed as Record<string, unknown>;
  for (const field of ["id", "type", "actor"] as const) {
    const value = candidate[field];
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new Error(`Move ${field} must be a nonempty string.`);
    }
  }
  if (typeof candidate.payload !== "object" || candidate.payload === null || Array.isArray(candidate.payload)) {
    throw new Error("Move payload must be a non-array object.");
  }
  return candidate as unknown as Move;
}

export function validatePlayMoveText(text: string): string | null {
  try {
    parsePlayMove(text);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export interface EventNode { event: GameEvent; children: EventNode[]; }

export function nestEvents(events: readonly GameEvent[]): EventNode[] {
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
  return roots;
}

function formatEventValue(value: unknown): string {
  if (typeof value === "string") return String(value);
  return JSON.stringify(value) ?? String(value);
}

export function eventSentence(event: GameEvent): string {
  const actor = event.actor ?? "System";
  const payload = event.payload;
  const moveId = event.cause.moveId ?? "system";
  switch (event.type) {
    case "game.initialized":
      return `${actor} initialized layout ${formatEventValue(payload.layoutId)}.`;
    case "move.applied":
      return `${actor} applied ${formatEventValue(payload.moveType)} (${moveId}).`;
    case "move.rejected":
      return `${actor} rejected ${formatEventValue(payload.moveType)}: ${formatEventValue(payload.reason)}.`;
    case "component.moved":
      return `${actor} moved ${formatEventValue(payload.componentId)} from ${formatEventValue(payload.fromZoneId)} to ${formatEventValue(payload.toZoneId)}.`;
    case "attribute.changed":
      return `${actor} changed ${formatEventValue(payload.attributeId)} to ${formatEventValue(payload.value)}.`;
    case "attribute.transferred":
      return `${actor} transferred ${formatEventValue(payload.amount)} ${formatEventValue(payload.definitionId)}.`;
    case "zone.shuffled":
      return `${actor} shuffled ${formatEventValue(payload.zoneId)}.`;
    case "move.cancelled":
      return `${actor} cancelled move ${moveId}.`;
    case "move.replaced":
      return `${actor} replaced move ${moveId}.`;
    default:
      return `${actor} triggered ${event.type} (${moveId})`;
  }
}

export function EventItems({ nodes }: { nodes: readonly EventNode[] }) {
  return <>{nodes.map(({ event, children }) => (
    <li key={event.sequence}>
      <details>
        <summary>#{event.sequence} {eventSentence(event)}</summary>
        <pre>{JSON.stringify(event, null, 2)}</pre>
      </details>
      {children.length > 0 && <ol><EventItems nodes={children} /></ol>}
    </li>
  ))}</>;
}

function moveTemplate(actor: SeatId, number: number): string {
  return JSON.stringify({
    id: `move-${number}`,
    type: "component.move",
    actor,
    payload: { componentId: "token", toZoneId: "pool", position: null, cell: null },
  }, null, 2);
}

export interface PlayUi {
  session: PlaySession | null;
  player: SeatId;
  fullLog: boolean;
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
  return moves.find((move) =>
    move.payload.componentId === componentId && move.payload.toZoneId === zoneId,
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
      const definition = state.project.zoneDefinitions.find((candidate) => candidate.id === zone.definitionId);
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
      session: null, player: "", fullLog: true, moveNumber: 1,
      moveText: moveTemplate("", 1), followActiveSeat: true,
    };
  }
  const session = initialSession === undefined
    ? createPlaySession(project, layoutId, seats, seed)
    : structuredClone(initialSession);
  const firstPlayer = session.seats[0]?.id ?? "";
  const player = seatToAct(session.state, firstPlayer);
  const moveNumber = initialSession === undefined ? 1 : session.moves.length + 1;
  return {
    session, player, fullLog: true, moveNumber, followActiveSeat: true,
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
      next.actionError = formatEventValue(firstResultEvent.payload.reason ?? "Move was refused.");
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
  const candidates = componentMoves(offeredMoves(current.session.state, current.player), componentId);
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
  let move = componentId === undefined
    ? moveForZone(moves, zoneId, cell)
    : moveFor(moves, componentId, zoneId, cell);
  if (move === undefined && componentId !== undefined && !usesRuleRuntime(current.session.state.project)) {
    // Preserve the original manual zone-click behavior when cell matching is ambiguous.
    move = manualMoveForZone(moves, componentId, zoneId);
  }
  if (move === undefined) {
    return {
      ...current,
      actionError: componentId === undefined
        ? "No unique legal move matches that zone."
        : "No legal move matches that component and zone.",
    };
  }
  return applyMoveToUi(current, move);
}

/** What one seat can do now: its moves without a target on the table, or its prompt. */
export function MovePanel({ state, player, onMove }: {
  state: GameState;
  player: SeatId;
  onMove: (move: Move) => void;
}) {
  const pending = viewFor(state, player).pendingDecision;
  const actingSeat = seatToAct(state, player);
  const moves = offeredMoves(state, player);
  const choices = pending === null ? buttonMoves(moves) : moves;
  const waitingFor = state.seats.find((seat) => seat.id === actingSeat);
  const hasButtons = choices.length > 0 || pending?.canDecline === true;
  const hasComponentMoves = moves.some((move) => move.type === "component.move");
  return (
    <section aria-label="Your move">
      <h2>Your move</h2>
      {state.status === "ended" ? (
        <p>The game has ended.</p>
      ) : actingSeat !== player ? (
        <p>{`Waiting for ${waitingFor?.displayName ?? actingSeat}`}</p>
      ) : (
        <div {...(pending === null ? {} : { "aria-label": "Prompt" })}>
          {pending?.prompt != null && <h3>{pending.prompt}</h3>}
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
          {pending === null && !hasButtons && (
            <p>{hasComponentMoves ? "Click or drag a piece on the table." : "No moves available."}</p>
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
  seeEverything = false,
}: {
  project: Project;
  layoutId: EntityId;
  seats: readonly Seat[];
  seed?: number;
  initialSession?: PlaySession;
  onSessionChange?: (session: PlaySession) => void;
  seeEverything?: boolean;
}) {
  const [ui, setUi] = useState<PlayUi>(() => freshUi(project, layoutId, seats, seed, initialSession));
  const skipInitialReset = useRef(true);
  useEffect(() => {
    if (skipInitialReset.current) {
      skipInitialReset.current = false;
      return;
    }
    setUi(freshUi(project, layoutId, seats, seed));
  }, [project, layoutId, seats, seed]);
  useEffect(() => {
    if (ui.session !== null) onSessionChange?.(ui.session);
  }, [ui.session, onSessionChange]);

  const {
    session, player, fullLog, moveText, followActiveSeat, selectedComponentId, actionError,
  } = ui;
  const validationError = validatePlayMoveText(moveText);
  if (session === null) {
    return (
      <main className="play-mode">
        <section className="play-canvas" aria-label="Play canvas">
          {actionError !== undefined && <p role="alert">{actionError}</p>}
          <p role="alert">No valid player seat is available.</p>
        </section>
        <aside className="play-sidebar" aria-label="Play sidebar">
          <h1>{project.name}</h1>
        </aside>
      </main>
    );
  }
  const validPlayer = session.seats.some((seat) => seat.id === player);
  const view = validPlayer ? playView(session, player, fullLog) : null;
  const moves = validPlayer ? offeredMoves(session.state, player) : [];
  const legalZoneIds = validPlayer && selectedComponentId !== undefined
    ? targetZones(moves, selectedComponentId)
    : [];
  const legalCells = legalZoneIds.flatMap((zoneId) =>
    selectedComponentId === undefined ? [] : targetCells(moves, selectedComponentId, zoneId)
      .map((cell) => ({ zoneId, cell })));
  const otherSeats = validPlayer ? otherSeatZoneSummaries(session.state, player, seeEverything) : [];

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
    <main className="play-mode">
      <section className="play-canvas" aria-label="Play canvas">
      {view === null ? (
        <p role="alert">No valid player seat is available.</p>
      ) : (
        <TableCanvas
          state={session.state}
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
      <h1>{session.project.name}</h1>
      {actionError !== undefined && <p role="alert" className="canvas-error">{actionError}</p>}
      {validPlayer && (
        <MovePanel state={session.state} player={player} onMove={applySelectedMove} />
      )}
      <ul aria-label="Seats">
        {session.seats.map((seat) => (
          <li key={seat.id}>{seat.displayName} ({seat.kind})</li>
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
          onChange={(event) => setUi((current) => {
            const next = { ...current, player: event.target.value };
            delete next.selectedComponentId;
            delete next.actionError;
            return next;
          })}
        >
          {session.seats.map((seat) => (
            <option key={seat.id} value={seat.id}>{seat.displayName}</option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={followActiveSeat}
          onChange={(event) => setUi((current) => ({
            ...current, followActiveSeat: event.target.checked,
          }))}
        />
        Follow the active seat
      </label>
      <label>
        <input
          type="checkbox"
          checked={fullLog}
          onChange={(event) => setUi({ ...ui, fullLog: event.target.checked })}
        />
        Full local log (privileged)
      </label>
      <button type="button" onClick={() => setUi(freshUi(project, layoutId, seats, seed))}>
        Reset
      </button>
      <details className="debug-drawer">
        <summary>Debug move JSON</summary>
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
      <section>
        <h2>Game log</h2>
        <ol><EventItems nodes={nestEvents(view?.events ?? [])} /></ol>
      </section>
      </aside>
    </main>
  );
}
