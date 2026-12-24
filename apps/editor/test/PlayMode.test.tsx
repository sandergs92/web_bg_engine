import type { GameEvent } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PlayMode, {
  EventItems,
  eventSentence,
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

function typedEvent(
  type: string,
  actor: string | null,
  payload: GameEvent["payload"],
  moveId: string | null = "move-1",
): GameEvent {
  const base = event(1);
  return { ...base, type, actor, payload, cause: { ...base.cause, moveId } };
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

describe("event sentences", () => {
  it("formats every known event type readably", () => {
    expect(eventSentence(typedEvent(
      "game.initialized", null, { layoutId: "layout-default", seed: 42 }, null,
    ))).toBe("System initialized layout layout-default with seed 42.");
    expect(eventSentence(typedEvent(
      "move.applied", "s1", { moveType: "component.move" },
    ))).toBe("s1 applied component.move (move-1).");
    expect(eventSentence(typedEvent(
      "move.rejected", "s1", { moveType: "component.move", reason: "Blocked" },
    ))).toBe("s1 rejected component.move: Blocked.");
    expect(eventSentence(typedEvent(
      "component.moved", "s1",
      { componentId: "token", fromZoneId: "deck", toZoneId: "pool" },
    ))).toBe("s1 moved token from deck to pool.");
    expect(eventSentence(typedEvent(
      "attribute.changed", "s1", { attributeId: "score", value: { current: 3 } },
    ))).toBe('s1 changed score to {"current":3}.');
    expect(eventSentence(typedEvent(
      "attribute.transferred", "s1", { amount: 2, definitionId: "coins" },
    ))).toBe("s1 transferred 2 coins.");
    expect(eventSentence(typedEvent(
      "zone.shuffled", "s1", { zoneId: "deck" },
    ))).toBe("s1 shuffled deck.");
    expect(eventSentence(typedEvent(
      "move.cancelled", "s1", {}, "move-7",
    ))).toBe("s1 cancelled move move-7.");
    expect(eventSentence(typedEvent(
      "move.replaced", "s1", {}, "move-7",
    ))).toBe("s1 replaced move move-7.");
  });

  it("uses the default sentence and actor/move fallbacks", () => {
    expect(eventSentence(typedEvent("custom.event", null, {}, null))).toBe(
      "System triggered custom.event (system)",
    );
    expect(eventSentence(typedEvent("custom.event", "s1", {}, "move-9"))).toBe(
      "s1 triggered custom.event (move-9)",
    );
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

  it("server-renders expandable sentences in nested cause order", () => {
    const html = renderToStaticMarkup(<ol><EventItems nodes={roots} /></ol>);
    expect(html.match(/<ol>/g)).toHaveLength(3);
    expect(html.match(/<details>/g)).toHaveLength(5);
    expect(html.match(/<pre>/g)).toHaveLength(5);
    expect(Array.from(html.matchAll(/<summary>#(\d+) /g), (match) => match[1])).toEqual([
      "1", "2", "3", "4", "5",
    ]);
    expect(html).toMatch(/<summary>#1 System triggered event-1 \(system\)<\/summary>/);
    expect(html).toMatch(/<summary>#2[\s\S]*?<\/details><ol><li><details><summary>#3/);
    expect(html).not.toContain("<details open");

    const outsideDetails = html.replace(/<details>[\s\S]*?<\/details>/g, "");
    expect(outsideDetails).not.toContain("<pre>");
    expect(outsideDetails).not.toContain('"payload"');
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
      "Full local log (privileged)", "Debug move JSON", "Manual move JSON", "Apply", "Reset",
      "Game log", "#1 System initialized layout layout-default with seed 42.",
    ]) expect(html).toContain(text);
    expect(html).toContain('<details class="debug-drawer"><summary>Debug move JSON</summary>');
    expect(html).not.toContain('<details class="debug-drawer" open');
    const debugDrawer = html.match(/<details class="debug-drawer">[\s\S]*?<\/details>/)?.[0] ?? "";
    expect(debugDrawer).toContain("Manual move JSON");
    expect(debugDrawer).toContain("<textarea");
    expect(debugDrawer).toContain("Apply");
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
      expect(html).toContain("<pre>");
      expect(html).not.toContain("<details open");
      expect(html).not.toContain('<details class="debug-drawer" open');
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
    expect(html).toContain("(move-1)");
    expect(html).toContain("moved token");
    expect(html).toContain("to pool");
  });
});
