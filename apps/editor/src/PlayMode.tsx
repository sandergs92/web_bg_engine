import { useEffect, useRef, useState } from "react";
import { legalMoves as engineLegalMoves } from "@web-bg/engine";
import type { EntityId, GameEvent, GameState, Move, Project, Seat, SeatId } from "@web-bg/engine";
import TableCanvas from "./TableCanvas.js";
import {
  applyPlayMove,
  createPlaySession,
  playView,
  type PlaySession,
} from "./playSession.js";
import { manualLegalMoves, manualLegalZones } from "./manualMoves.js";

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
      return `${actor} initialized layout ${formatEventValue(payload.layoutId)} with seed ${formatEventValue(payload.seed)}.`;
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

interface PlayUi {
  session: PlaySession | null;
  player: SeatId;
  fullLog: boolean;
  moveNumber: number;
  moveText: string;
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
  // Preserve the selected list reference for click moves and highlights.
  if (componentId === selectedComponentId) return selectedMoves as Move[];
  return manualLegalMoves(state, player, componentId);
}

export function freshUi(
  project: Project,
  layoutId: EntityId,
  seats: readonly Seat[],
  seed: number,
  initialSession?: PlaySession,
): PlayUi {
  if (seats.length === 0) {
    return { session: null, player: "", fullLog: true, moveNumber: 1, moveText: moveTemplate("", 1) };
  }
  const session = initialSession === undefined
    ? createPlaySession(project, layoutId, seats, seed)
    : structuredClone(initialSession);
  const player = session.seats[0]?.id ?? "";
  const moveNumber = initialSession === undefined ? 1 : session.moves.length + 1;
  return { session, player, fullLog: true, moveNumber, moveText: moveTemplate(player, moveNumber) };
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
    session, player, fullLog, moveText, selectedComponentId, actionError,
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
  const manualMoves = validPlayer
    ? manualLegalMoves(session.state, player, selectedComponentId)
    : [];
  const legalZoneIds = validPlayer && selectedComponentId !== undefined
    ? manualLegalZones(session.state, player, selectedComponentId)
    : [];
  const promptOptions = validPlayer ? engineLegalMoves(session.state, player) : [];
  const pending = view?.state.pendingDecision ?? null;

  function applyMove(): void {
    setUi((current) => {
      const error = validatePlayMoveText(current.moveText);
      const currentPlayer = current.session?.seats.some((seat) => seat.id === current.player) ?? false;
      if (current.session === null || error !== null || !currentPlayer) return current;
      const move = parsePlayMove(current.moveText);
      const nextNumber = current.moveNumber + 1;
      return {
        ...current,
        session: applyPlayMove(current.session, move),
        moveNumber: nextNumber,
        moveText: moveTemplate(move.actor, nextNumber),
      };
    });
  }

  function setActionError(message: string): void {
    setUi((current) => ({ ...current, actionError: message }));
  }

  function selectComponent(componentId: EntityId): void {
    setUi((current) => {
      const next: PlayUi = { ...current, selectedComponentId: componentId };
      delete next.actionError;
      return next;
    });
  }

  function applySelectedMove(move: Move): void {
    setUi((current) => {
      const currentPlayer = current.session?.seats.some((seat) => seat.id === current.player) ?? false;
      if (current.session === null || !currentPlayer) {
        return { ...current, actionError: "No valid player seat is available." };
      }
      const nextNumber = current.moveNumber + 1;
      const nextSession = applyPlayMove(current.session, move);
      const firstResultEvent = nextSession.events[current.session.events.length];
      const next: PlayUi = {
        ...current,
        session: nextSession,
        moveNumber: nextNumber,
        moveText: moveTemplate(move.actor, nextNumber),
      };
      delete next.actionError;
      if (firstResultEvent?.type === "move.applied") delete next.selectedComponentId;
      return next;
    });
  }

  function applyManualZoneMove(componentId: EntityId | undefined, zoneId: EntityId): void {
    const moves = componentId === undefined
      ? manualMoves
      : movesForComponent(session!.state, player, selectedComponentId, componentId, manualMoves);
    const move = componentId === undefined
      ? undefined
      : manualMoveForZone(moves, componentId, zoneId);
    if (move === undefined) {
      setActionError("No legal move matches that component and zone.");
      return;
    }
    applySelectedMove(move);
  }

  return (
    <main className="play-mode">
      <section className="play-canvas" aria-label="Play canvas">
      {actionError !== undefined && <p role="alert">{actionError}</p>}
      {view === null ? (
        <p role="alert">No valid player seat is available.</p>
      ) : (
        <TableCanvas
          state={session.state}
          player={player}
          seeEverything={seeEverything}
          legalZoneIds={legalZoneIds}
          {...(selectedComponentId === undefined ? {} : { selectedComponentId })}
          onSelectComponent={selectComponent}
          onSelectZone={(zoneId) => applyManualZoneMove(selectedComponentId, zoneId)}
          onComponentMove={(componentId, toZoneId, point) => {
            void point;
            applyManualZoneMove(componentId, toZoneId);
          }}
          onDropError={setActionError}
        />
      )}
      </section>
      <aside className="play-sidebar" aria-label="Play sidebar">
      <h1>{session.project.name}</h1>
      <ul aria-label="Seats">
        {session.seats.map((seat) => (
          <li key={seat.id}>{seat.displayName} ({seat.kind})</li>
        ))}
      </ul>
      {pending !== null && (
        <section aria-label="Prompt">
          {pending.prompt !== null && <h2>{pending.prompt}</h2>}
          {promptOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => applySelectedMove(option)}
            >
              {`${option.id} (${option.type})`}
            </button>
          ))}
        </section>
      )}
      <label>
        Player
        <select
          value={player}
          onChange={(event) => setUi({ ...ui, player: event.target.value })}
        >
          {session.seats.map((seat) => (
            <option key={seat.id} value={seat.id}>{seat.displayName}</option>
          ))}
        </select>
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
