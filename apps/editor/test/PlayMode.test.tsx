import type { GameEvent } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PlayMode, {
  EventItems,
  freshUi,
  manualMoveForZone,
  movesForComponent,
  nestEvents,
  parsePlayMove,
  validatePlayMoveText,
} from "../src/PlayMode.js";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import { applyPlayMove, createPlaySession, replayPlaySession } from "../src/playSession.js";
import { manualLegalMoves } from "../src/manualMoves.js";

const validMove = {
  id: "move-1",
  type: "component.move",
  actor: "s1",
  payload: { componentId: "token", toZoneId: "pool", position: null, cell: null },
};

function event(sequence: number, parentSequence: number | null = null): GameEvent {
  return {
    sequence, type: `event-${sequence}`, actor: null,
    cause: { moveId: null, parentSequence, clauseId: null, effectId: null },
    payload: { sequence }, visibility: "public", viewers: [],
  };
}

describe("PlayMode move text", () => {
  it("parses and validates a complete move", () => {
    const text = JSON.stringify(validMove);
    expect(parsePlayMove(text)).toEqual(validMove);
    expect(validatePlayMoveText(text)).toBeNull();
  });

  it("rejects malformed JSON and missing or invalid required fields", () => {
    const missingId = { ...validMove, id: undefined };
    const missingActor = { ...validMove, actor: undefined };
    const missingPayload = { ...validMove, payload: undefined };
    const invalid = [
      "{", "[]", "null", JSON.stringify(missingId), JSON.stringify(missingActor),
      JSON.stringify(missingPayload), JSON.stringify({ ...validMove, actor: " " }),
      JSON.stringify({ ...validMove, payload: [] }),
    ];
    for (const text of invalid) {
      expect(() => parsePlayMove(text)).toThrow();
      expect(validatePlayMoveText(text)).toBeTypeOf("string");
    }
    expect(validatePlayMoveText("{")).toMatch(/malformed move json/i);
    expect(validatePlayMoveText(JSON.stringify(missingId))).toMatch(/id/i);
    expect(validatePlayMoveText(JSON.stringify(missingActor))).toMatch(/actor/i);
    expect(validatePlayMoveText(JSON.stringify(missingPayload))).toMatch(/payload/i);
  });
});

describe("manual move selection", () => {
  it("returns the first matching component and zone move, or undefined on a miss", () => {
    const other = { ...validMove, id: "other", payload: { ...validMove.payload, toZoneId: "stack" } };
    const moves = [other, validMove];
    expect(manualMoveForZone(moves, "token", "pool")).toBe(validMove);
    expect(manualMoveForZone(moves, "missing", "pool")).toBeUndefined();
    expect(manualMoveForZone(moves, "token", "missing")).toBeUndefined();
  });

  it("uses the dragged component's own legal moves without changing selected moves", () => {
    const session = createPlaySession(createDefaultProject(), "layout-default", createDefaultSeats(), 42);
    const selectedMoves = manualLegalMoves(session.state, "s1", "token");
    const stateBefore = structuredClone(session.state);
    const selectedBefore = structuredClone(selectedMoves);

    expect(movesForComponent(session.state, "s1", "token", "token", selectedMoves)).toBe(selectedMoves);
    const dragMoves = movesForComponent(session.state, "s1", "token", "card", selectedMoves);
    expect(dragMoves).not.toBe(selectedMoves);
    expect(dragMoves.length).toBeGreaterThan(0);
    expect(dragMoves.every((move) => move.payload.componentId === "card")).toBe(true);
    const target = dragMoves[0]!;
    expect(manualMoveForZone(dragMoves, "card", String(target.payload.toZoneId))).toBe(target);

    const missingMoves = movesForComponent(session.state, "s1", "token", "missing", selectedMoves);
    expect(manualMoveForZone(missingMoves, "missing", "pool")).toBeUndefined();
    expect(session.state).toEqual(stateBefore);
    expect(selectedMoves).toEqual(selectedBefore);
  });
});

describe("nested game log", () => {
  const events = [event(1), event(2, 1), event(3, 2), event(4, 1), event(5, 99)];
  const roots = nestEvents(events);

  it("preserves parent/child/grandchild order and missing-parent roots", () => {
    expect(roots.map((node) => node.event.sequence)).toEqual([1, 5]);
    expect(roots[0]?.children.map((node) => node.event.sequence)).toEqual([2, 4]);
    expect(roots[0]?.children[0]?.children[0]?.event.sequence).toBe(3);
  });

  it("server-renders nested ordered lists", () => {
    const html = renderToStaticMarkup(<ol><EventItems nodes={roots} /></ol>);
    expect(html.match(/<ol>/g)).toHaveLength(3);
    expect(html).toMatch(/<li>1[\s\S]*<ol><li>2[\s\S]*<ol><li>3/);
  });
});

describe("PlayMode", () => {
  it("server-renders seats, controls, initialization log, and privileged canvas", () => {
    const project = createDefaultProject();
    project.name = "Café 東京";
    const html = renderToStaticMarkup(
      <PlayMode project={project} layoutId="layout-default" seats={createDefaultSeats()} />,
    );
    for (const text of [
      "Café 東京", "Player 1", "human", "Player 2", "bot", "Player",
      "Full local log (privileged)", "Manual move JSON", "Apply", "Reset",
      "Game log", "game.initialized", "system", "moveId=", "parentSequence=",
      "clauseId=", "effectId=", "result=",
    ]) expect(html).toContain(text);
    expect(html).toContain("<textarea");
    expect(html).toContain("move-1");
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Game table"');
  });

  it("server-renders a resumed canvas in both seat and full visibility modes", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const initialSession = createPlaySession(project, "layout-default", seats, 42);
    for (const seeEverything of [false, true]) {
      const html = renderToStaticMarkup(
        <PlayMode
          project={project}
          layoutId="layout-default"
          seats={seats}
          initialSession={initialSession}
          seeEverything={seeEverything}
        />,
      );
      expect(html).toContain('aria-label="Game table"');
      expect(html).not.toContain("<pre>");
    }
  });

  it("shows an alert instead of a player view when there are no seats", () => {
    const html = renderToStaticMarkup(
      <PlayMode project={createDefaultProject()} layoutId="layout-default" seats={[]} />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("No valid player seat is available.");
    expect(html).not.toContain('aria-label="Game table"');
  });

  it("resumes a cloned session at the next move without changing replay", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const initialSession = applyPlayMove(
      createPlaySession(project, "layout-default", seats, 42),
      validMove,
    );
    const ui = freshUi(project, "layout-default", seats, 42, initialSession);

    expect(ui.session).not.toBe(initialSession);
    expect(ui.session).toEqual(initialSession);
    expect(ui.session?.state).not.toBe(initialSession.state);
    expect(ui.session?.state).toEqual(initialSession.state);
    expect(ui.player).toBe("s1");
    expect(ui.moveNumber).toBe(initialSession.moves.length + 1);
    expect(ui.moveText).toContain(`move-${initialSession.moves.length + 1}`);
    expect(replayPlaySession(initialSession)).toEqual(initialSession);
  });

  it("server-renders a prompt heading and only legal options for the prompted seat", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const initialSession = createPlaySession(project, "layout-default", seats, 42);
    const valid = { ...validMove, id: "prompt-valid" };
    const missing = {
      ...validMove,
      id: "prompt-missing",
      payload: { ...validMove.payload, componentId: "missing" },
    };
    initialSession.state.pendingDecision = {
      id: "prompt", kind: "prompt", seatId: "s1", moveId: null,
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      options: [valid, missing], prompt: "Choose a target",
    };
    const html = renderToStaticMarkup(
      <PlayMode project={project} layoutId="layout-default" seats={seats} initialSession={initialSession} />,
    );
    expect(html).toContain("Choose a target");
    expect(html).toContain("prompt-valid (component.move)");
    expect(html).not.toContain("prompt-missing");

    const otherSession = structuredClone(initialSession);
    otherSession.seats.reverse();
    const otherHtml = renderToStaticMarkup(
      <PlayMode
        project={project}
        layoutId="layout-default"
        seats={otherSession.seats}
        initialSession={otherSession}
      />,
    );
    expect(otherHtml).not.toContain("Choose a target");
    expect(otherHtml).not.toContain("prompt-valid (component.move)");
  });

  it("server-renders the resumed move ID and prior component log", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const initialSession = applyPlayMove(
      createPlaySession(project, "layout-default", seats, 42),
      validMove,
    );
    const html = renderToStaticMarkup(
      <PlayMode
        project={project}
        layoutId="layout-default"
        seats={seats}
        initialSession={initialSession}
      />,
    );

    expect(html).toContain("move-2");
    expect(html).toContain("moveId=move-1");
    expect(html).toContain("component.moved");
  });
});
