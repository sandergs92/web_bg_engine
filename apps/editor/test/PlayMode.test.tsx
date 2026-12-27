// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import type { GameEvent, Project } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PlayMode, {
  EventItems,
  MovePanel,
  applyMoveToUi,
  clickComponent,
  clickZone,
  eventSentence,
  freshUi,
  manualMoveForZone,
  movesForComponent,
  nestEvents,
  otherSeatZoneSummaries,
  parsePlayMove,
  validatePlayMoveText,
} from "../src/PlayMode.js";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import { applyPlayMove, createPlaySession, replayPlaySession } from "../src/playSession.js";
import { manualLegalMoves } from "../src/manualMoves.js";
import { offeredMoves } from "../src/playMoves.js";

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

function sample(
  name: string,
  layoutId: string,
  change?: (project: Project) => void,
) {
  const project = JSON.parse(readFileSync(
    new URL(`../src/samples/${name}.json`, import.meta.url),
    "utf8",
  )) as Project;
  change?.(project);
  const session = createPlaySession(project, layoutId, createDefaultSeats(), 42);
  return { project, session };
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

describe("Play click and panel behavior", () => {
  it("follows the active seat after a move and can leave the selected seat unchanged", () => {
    const { project, session } = sample("tic-tac-toe", "ttt-layout");
    const ui = freshUi(project, "ttt-layout", createDefaultSeats(), 42, session);
    const move = offeredMoves(session.state, "s1")[0]!;
    const followed = applyMoveToUi(ui, move);
    expect(followed.player).toBe("s2");
    expect(followed.session?.moves).toHaveLength(1);

    const unfollowed = applyMoveToUi({ ...ui, followActiveSeat: false }, move);
    expect(unfollowed.player).toBe("s1");
  });

  it("keeps manual component and zone clicks working", () => {
    const project = createDefaultProject();
    const ui = freshUi(project, "layout-default", createDefaultSeats(), 42);
    const selected = clickComponent(ui, "token");
    expect(selected.selectedComponentId).toBe("token");
    const played = clickZone(selected, "token", "grid", null);
    expect(played.session?.moves).toHaveLength(1);
    expect(played.selectedComponentId).toBeUndefined();
    expect(played.session?.state.components.find((component) => component.id === "token")?.zoneId)
      .toBe("grid");
  });

  it("plays a component's only move on the second click", () => {
    const { project, session } = sample("tic-tac-toe", "ttt-layout", (current) => {
      current.zoneDefinitions.find((zone) => zone.id === "board")!.grid = { rows: 1, columns: 1 };
    });
    const ui = freshUi(project, "ttt-layout", createDefaultSeats(), 42, session);
    const selected = clickComponent(ui, "x-1");
    expect(selected.selectedComponentId).toBe("x-1");
    expect(selected.session?.moves).toHaveLength(0);

    const played = clickComponent(selected, "x-1");
    expect(played.session?.moves).toHaveLength(1);
    expect(played.session?.state.components.find((component) => component.id === "x-1"))
      .toMatchObject({ zoneId: "board", cell: { row: 0, column: 0 } });
  });

  it("plays cell clicks with or without a selected component", () => {
    const { project, session } = sample("tic-tac-toe", "ttt-layout");
    const ui = freshUi(project, "ttt-layout", createDefaultSeats(), 42, session);
    const cell = { row: 1, column: 1 };
    const direct = clickZone(ui, undefined, "board", cell);
    expect(direct.session?.moves).toHaveLength(1);
    expect(direct.session?.state.components.find((component) => component.id === "x-1")?.cell)
      .toEqual(cell);

    const selected = clickComponent(ui, "x-1");
    const selectedPlay = clickZone(selected, "x-1", "board", cell);
    expect(selectedPlay.session?.moves).toHaveLength(1);
    expect(selectedPlay.session?.state.components.find((component) => component.id === "x-1")?.cell)
      .toEqual(cell);
    expect(clickZone(ui, undefined, "board").session?.moves).toHaveLength(0);
  });

  it("server-renders button moves with readable labels", () => {
    const { project, session } = sample("regicide", "regicide-layout");
    const html = renderToStaticMarkup(
      <PlayMode project={project} layoutId="regicide-layout" seats={session.seats} initialSession={session} />,
    );
    expect(html).toContain("Your move");
    expect(html).toContain(">Yield</button>");
  });

  it("shows the active-seat wait and prompt decline controls", () => {
    const { project, session } = sample("tic-tac-toe", "ttt-layout");
    const played = applyPlayMove(session, offeredMoves(session.state, "s1")[0]!);
    const waitingHtml = renderToStaticMarkup(
      <MovePanel state={played.state} player="s1" onMove={() => undefined} />,
    );
    expect(waitingHtml).toContain("Your move");
    expect(waitingHtml).toContain("Waiting for Player 2");

    // A resumed session, as after Undo, also opens at the seat that has to act.
    expect(freshUi(project, "ttt-layout", played.seats, 42, played).player).toBe("s2");
    const resumedHtml = renderToStaticMarkup(
      <PlayMode project={project} layoutId="ttt-layout" seats={played.seats} initialSession={played} />,
    );
    expect(resumedHtml).not.toContain("Waiting for");
    expect(resumedHtml).toContain("Follow the active seat");

    const prompted = structuredClone(session);
    prompted.state.pendingDecision = {
      id: "prompt", kind: "prompt", seatId: "s1", moveId: null,
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      options: offeredMoves(session.state, "s1").slice(0, 1), prompt: "Choose a cell", required: false,
    };
    const promptHtml = renderToStaticMarkup(
      <PlayMode project={project} layoutId="ttt-layout" seats={prompted.seats} initialSession={prompted} />,
    );
    expect(promptHtml).toContain("Choose a cell");
    expect(promptHtml).toContain("Skip");
  });

  it("explains table hints, empty moves, and ended games", () => {
    const project = createDefaultProject();
    const session = createPlaySession(project, "layout-default", createDefaultSeats(), 42);
    const hint = renderToStaticMarkup(
      <MovePanel state={session.state} player="s1" onMove={() => undefined} />,
    );
    expect(hint).toContain("Click or drag a piece on the table.");
    const selected = (componentId: string) => renderToStaticMarkup(
      <MovePanel state={session.state} player="s1" selectedComponentId={componentId} onMove={() => undefined} />,
    );
    expect(selected("token")).toContain("token selected. Click where it goes.");
    expect(selected("not-movable")).not.toContain("selected");

    const empty = structuredClone(session);
    empty.state.components = [];
    for (const zone of empty.state.zones) zone.componentIds = [];
    const noMoves = renderToStaticMarkup(
      <MovePanel state={empty.state} player="s1" onMove={() => undefined} />,
    );
    expect(noMoves).toContain("No moves available.");

    const ended = structuredClone(session);
    ended.state.status = "ended";
    ended.state.pendingDecision = {
      id: "prompt", kind: "prompt", seatId: "s2", moveId: null,
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      options: [], prompt: "Waiting", required: true,
    };
    const endedHtml = renderToStaticMarkup(
      <MovePanel state={ended.state} player="s1" onMove={() => undefined} />,
    );
    expect(endedHtml).toContain("The game has ended.");
    expect(endedHtml).not.toContain("Waiting for");
  });

  it("keeps a refused move reason in the UI state", () => {
    const project = createDefaultProject();
    const ui = freshUi(project, "layout-default", createDefaultSeats(), 42);
    const refused = applyMoveToUi(ui, {
      ...validMove,
      payload: { ...validMove.payload, componentId: "missing" },
    });
    expect(refused.actionError).toBeTypeOf("string");
    expect(refused.session?.events.at(-1)?.type).toBe("move.rejected");
  });
});

describe("other seat zones", () => {
  it("hides other seat names until the zone is visible or See everything is on", () => {
    const project = createDefaultProject();
    const session = structuredClone(createPlaySession(project, "layout-default", createDefaultSeats(), 42));
    const zone = session.state.zones.find((candidate) => candidate.id === "hand::s2")!;
    session.state.components.push({
      id: "secret-card", definitionId: "card", zoneId: zone.id, position: 0, cell: null,
      state: null, owner: "s2", attributes: [], childZoneIds: [],
    });
    zone.componentIds.push("secret-card");

    const hidden = otherSeatZoneSummaries(session.state, "s1", false);
    expect(hidden).toHaveLength(1);
    expect(hidden[0]).toMatchObject({
      seatName: "Player 2", zoneName: "hand", count: 1, componentNames: null,
    });
    const render = (seeEverything: boolean) => renderToStaticMarkup(
      <PlayMode
        project={project}
        layoutId="layout-default"
        seats={session.seats}
        initialSession={session}
        seeEverything={seeEverything}
      />,
    ).match(/<section aria-label="Other seats">[\s\S]*?<\/section>/)?.[0] ?? "";
    const hiddenList = render(false);
    expect(hiddenList).toContain("Player 2");
    expect(hiddenList).toContain("hand");
    expect(hiddenList).toContain("1");
    expect(hiddenList).not.toContain("Café 東京");
    expect(render(true)).toContain("Café 東京");

    session.state.project.zoneDefinitions.find((candidate) => candidate.id === "hand")!.visibility = "public";
    expect(otherSeatZoneSummaries(session.state, "s1", false)[0]!.componentNames)
      .toEqual(["Café 東京"]);
  });
});

describe("event sentences", () => {
  it("formats every known event type readably", () => {
    expect(eventSentence(typedEvent(
      "game.initialized", null, { layoutId: "layout-default", seed: 42 }, null,
    ))).toBe("System initialized layout layout-default.");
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

  it("collapses window and effect bookkeeping and promotes children", () => {
    const bookkeeping = (sequence: number, parentSequence: number, type: string): GameEvent => ({
      ...event(sequence, parentSequence), type,
    });
    const tree = [
      event(1),
      bookkeeping(2, 1, "window.opened"),
      bookkeeping(3, 2, "effect.queued"),
      event(4, 3),
      event(5, 1),
    ];
    const collapsed = nestEvents(tree, false);
    expect(collapsed.map((node) => node.event.sequence)).toEqual([1]);
    expect(collapsed[0]?.children.map((node) => node.event.sequence)).toEqual([4, 5]);
    const shown = nestEvents(tree, true);
    expect(shown[0]?.children.map((node) => node.event.sequence)).toEqual([2, 5]);
    expect(shown[0]?.children[0]?.children[0]?.children[0]?.event.sequence).toBe(4);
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
  it("tells the deal number only when See everything is on", () => {
    const render = (seeEverything: boolean) => renderToStaticMarkup(
      <PlayMode
        project={createDefaultProject()} layoutId="layout-default" seats={createDefaultSeats()}
        seed={918273} seeEverything={seeEverything}
      />,
    );
    expect(render(false)).toContain("Start this deal");
    expect(render(false)).not.toContain("918273");
    expect(render(true)).toContain("This game is deal 918273.");
  });

  it("server-renders seats, controls, initialization log, and privileged canvas", () => {
    const project = createDefaultProject();
    project.name = "Café 東京";
    const html = renderToStaticMarkup(
      <PlayMode project={project} layoutId="layout-default" seats={createDefaultSeats()} />,
    );
    for (const text of [
      "Player 1", "human", "Player 2", "bot", "Player",
      "Full local log (privileged)", "Show timing windows", "Debug move JSON", "Manual move JSON", "Apply", "Reset",
      "Game log", "#1 System initialized Default layout.",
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
    project.derivedValues.push({
      id: "target",
      name: "Target",
      formula: { kind: "literal", value: "pool" },
      sourceId: project.rulebook.sources[0]!.id,
    });
    const seats = createDefaultSeats();
    const initialSession = structuredClone(createPlaySession(project, "layout-default", seats, 42));
    const valid = { ...validMove, id: "prompt-valid" };
    const missing = {
      ...validMove,
      id: "prompt-missing",
      payload: { ...validMove.payload, componentId: "missing" },
    };
    initialSession.state.pendingDecision = {
      id: "prompt", kind: "prompt", seatId: "s1", moveId: null,
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      options: [valid, missing], prompt: "Choose {target}",
    };
    const html = renderToStaticMarkup(
      <PlayMode project={project} layoutId="layout-default" seats={seats} initialSession={initialSession} />,
    );
    expect(html).toContain("Choose pool");
    expect(html).not.toContain("{target}");
    expect(html).toContain("token to pool");
    expect(html).not.toContain("prompt-valid");
    expect(html).not.toContain("prompt-missing");
    const prompt = html.match(/<div aria-label="Prompt">[\s\S]*?<\/div>/)?.[0] ?? "";
    expect(prompt.match(/<button/g)).toHaveLength(1);

    const otherHtml = renderToStaticMarkup(
      <MovePanel state={initialSession.state} player="s2" onMove={() => undefined} />,
    );
    expect(otherHtml).toContain("Waiting for Player 1");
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
    expect(html).toContain("made a move: component move");
    expect(html).toContain("moved token");
    expect(html).toContain("to pool");
  });
});
