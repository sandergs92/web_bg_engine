import { useEffect, useRef, useState } from "react";
import type { EntityId, GameEvent, Move, Project, Seat, SeatId } from "@web-bg/engine";
import TableCanvas from "./TableCanvas.js";
import {
  applyPlayMove,
  createPlaySession,
  playView,
  type PlaySession,
} from "./playSession.js";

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

export function EventItems({ nodes }: { nodes: readonly EventNode[] }) {
  return <>{nodes.map(({ event, children }) => (
    <li key={event.sequence}>
      {event.sequence} {event.type}; actor={event.actor ?? "system"};
      moveId={String(event.cause.moveId)}; parentSequence={String(event.cause.parentSequence)};
      clauseId={String(event.cause.clauseId)}; effectId={String(event.cause.effectId)};
      result={JSON.stringify(event.payload)}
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

  const { session, player, fullLog, moveText } = ui;
  const validationError = validatePlayMoveText(moveText);
  if (session === null) {
    return (
      <main className="play-mode">
        <section className="play-canvas" aria-label="Play canvas">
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

  return (
    <main className="play-mode">
      <section className="play-canvas" aria-label="Play canvas">
      {view === null ? (
        <p role="alert">No valid player seat is available.</p>
      ) : (
        <TableCanvas state={session.state} player={player} seeEverything={seeEverything} />
      )}
      </section>
      <aside className="play-sidebar" aria-label="Play sidebar">
      <h1>{session.project.name}</h1>
      <ul aria-label="Seats">
        {session.seats.map((seat) => (
          <li key={seat.id}>{seat.displayName} ({seat.kind})</li>
        ))}
      </ul>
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
      <section>
        <h2>Game log</h2>
        <ol><EventItems nodes={nestEvents(view?.events ?? [])} /></ol>
      </section>
      </aside>
    </main>
  );
}
