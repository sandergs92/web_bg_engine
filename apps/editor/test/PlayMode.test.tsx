import type { GameEvent } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PlayMode, { EventItems, nestEvents, parsePlayMove, validatePlayMoveText } from "../src/PlayMode.js";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";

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

  it("shows an alert instead of a player view when there are no seats", () => {
    const html = renderToStaticMarkup(
      <PlayMode project={createDefaultProject()} layoutId="layout-default" seats={[]} />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("No valid player seat is available.");
    expect(html).not.toContain('aria-label="Game table"');
  });
});
