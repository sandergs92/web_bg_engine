import type { Move } from "@web-bg/engine";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { renderWithTheme } from "./render.js";
import Workspace from "../src/shell/Workspace.js";
import { moveTemplate } from "../src/play/moveText.js";
import { applyPlayMove, createPlaySession, replayPlaySession } from "../src/playSession.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { updateProjectMetadata } from "../src/projectEdits.js";

function renderToStaticMarkup(children: ReactNode): string {
  return renderWithTheme(children);
}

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
    expect(played.state.components.find((component) => component.id === "token")?.zoneId).toBe(
      "pool",
    );
    expect(played.moves).toEqual([validMove, invalidMove]);
    expect(moveTemplate("s1", played.moves.length + 1)).toContain(
      `move-${played.moves.length + 1}`,
    );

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

    const designHtml = renderToStaticMarkup(<Workspace initialProject={createDefaultProject()} />);
    for (const text of ["Design or Play", "Project", "Design items", "Game table"]) {
      expect(designHtml).toContain(text);
    }
    const playHtml = renderToStaticMarkup(<Workspace initialProject={createDefaultProject()} initialMode="play" />);
    for (const text of ["Design or Play", "Player 2", "Log", "Debug", "Play table"]) {
      expect(playHtml).toContain(text);
    }
  });
});
