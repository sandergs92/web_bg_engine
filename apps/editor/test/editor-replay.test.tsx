import type { Move } from "@web-bg/engine";
import type { ReactNode } from "react";
import { renderWithTheme } from "./render.js";

function renderToStaticMarkup(children: ReactNode): string {
  return renderWithTheme(children);
}
import { describe, expect, it } from "vitest";

import EditorWorkspace from "../src/EditorWorkspace.js";
import PlayMode, { freshUi } from "../src/PlayMode.js";
import { applyPlayMove, createPlaySession, replayPlaySession } from "../src/playSession.js";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import { updateProjectMetadata } from "../src/projectEdits.js";

function componentMove(id: string, componentId: string): Move {
  return {
    id,
    type: "component.move",
    actor: "s1",
    payload: { componentId, toZoneId: "pool", position: null, cell: null },
  };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("editor and local Play integration", () => {
  it("edits, plays, resumes, server-renders, and exactly replays one session", () => {
    const original = createDefaultProject();
    const seats = createDefaultSeats();
    const name = "Café 東京 é 🃏";
    const description = "Décrire é — 保持\nSecond line";
    const project = updateProjectMetadata(original, { name, description });

    expect(project.name).toBe(name);
    expect(project.description).toBe(description);
    expect(original.name).toBe("Untitled project");
    expect(original.description).toBe("A generic project for editing and local play.");

    const validMove = componentMove("move-valid", "token");
    const invalidMove = componentMove("move-invalid", "missing");
    let played = createPlaySession(project, "layout-default", seats, 42);
    played = applyPlayMove(played, validMove);
    expect(
      played.events.some(
        (event) => event.type === "component.moved" && event.cause.moveId === validMove.id,
      ),
    ).toBe(true);
    played = applyPlayMove(played, invalidMove);
    expect(
      played.events.some(
        (event) => event.type === "move.rejected" && event.cause.moveId === invalidMove.id,
      ),
    ).toBe(true);
    expect(played.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(["component.moved", "move.rejected"]),
    );
    expect(played.state.components.find((component) => component.id === "token")?.zoneId).toBe(
      "pool",
    );
    expect(played.moves).toEqual([validMove, invalidMove]);

    const ui = freshUi(project, "layout-default", seats, 42, played);
    const nextMoveId = `move-${played.moves.length + 1}`;
    expect(ui.session).not.toBe(played);
    expect(ui.session).toEqual(played);
    expect(ui.session?.state).not.toBe(played.state);
    expect(ui.player).toBe("s1");
    expect(ui.moveNumber).toBe(played.moves.length + 1);
    expect(ui.moveText).toContain(nextMoveId);

    const playHtml = renderToStaticMarkup(
      <PlayMode
        project={project}
        layoutId="layout-default"
        seats={seats}
        seed={42}
        initialSession={played}
      />,
    );
    expect(playHtml).not.toContain("<h1>");
    expect(playHtml).toContain(nextMoveId);
    const logStart = playHtml.indexOf("<h2>Game log</h2>");
    expect(logStart).toBeGreaterThan(-1);
    const logHtml = playHtml.slice(logStart);
    expect(logHtml).toContain("component.moved");
    expect(logHtml).toContain("move.rejected");
    expect(logHtml).toMatch(/<ol><li>[\s\S]*<ol><li>[\s\S]*component\.moved/);

    const beforeReplay = clone(played);
    const replayed = replayPlaySession(played);
    for (const key of [
      "project",
      "layoutId",
      "seats",
      "seed",
      "moves",
      "state",
      "events",
    ] as const) {
      expect(replayed[key]).toEqual(played[key]);
    }
    expect(replayed).not.toBe(played);
    expect(replayed.project).not.toBe(played.project);
    expect(replayed.seats).not.toBe(played.seats);
    expect(replayed.moves).not.toBe(played.moves);
    expect(replayed.state).not.toBe(played.state);
    expect(replayed.events).not.toBe(played.events);
    expect(replayed.project.layouts).not.toBe(played.project.layouts);
    expect(replayed.seats[0]).not.toBe(played.seats[0]);
    expect(replayed.moves[0]).not.toBe(played.moves[0]);
    expect(replayed.state.components).not.toBe(played.state.components);
    expect(replayed.events[0]).not.toBe(played.events[0]);
    expect(replayPlaySession(played)).toEqual(replayed);
    expect(played).toEqual(beforeReplay);
    replayed.moves[0]!.payload.toZoneId = "changed";
    expect(played.moves[0]?.payload.toZoneId).toBe("pool");

    const designHtml = renderToStaticMarkup(<EditorWorkspace />);
    for (const text of [
      "Design or Play",
      "Project",
      "Component",
      'id="component-selector"',
      "Game table",
    ])
      expect(designHtml).toContain(text);
    const workspacePlayHtml = renderToStaticMarkup(<EditorWorkspace initialMode="play" />);
    for (const text of ["Design or Play", "Player 2", "Log", "Debug"])
      expect(workspacePlayHtml).toContain(text);
  });
});
