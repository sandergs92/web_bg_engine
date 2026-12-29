import { createElement } from "react";
import type { ReactNode } from "react";
import { renderWithTheme } from "./render.js";

function renderToStaticMarkup(children: ReactNode): string {
  return renderWithTheme(children);
}
import { viewFor } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import Workspace from "../src/shell/Workspace.js";
import { applyPlayMove, undoPlayMove } from "../src/playSession.js";
import { createDefaultWorkspaceState, createDefaultProject } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import {
  canRedo,
  canUndo,
  cancelSample,
  changeLayout,
  changeProject,
  changeSeatCount,
  confirmSample,
  createWorkspaceState,
  exportProject,
  importProject,
  newGame,
  openProject,
  parseDealNumber,
  redoDesign,
  renameProject,
  requestSample,
  resetWorkspace,
  restartDeal,
  sampleSeatCount,
  setSession,
  snapshotEditor,
  undoEditorSnapshot,
  undoDesign,
} from "../src/workspaceState.js";

describe("workspace state transitions", () => {
  it("shows Design the starting position and gives Play the game after setup", () => {
    const state = createWorkspaceState("regicide");
    const layout = state.project.layouts[0]!;
    const startZone = new Map(layout.components.map((piece) => [piece.id, piece.zoneId]));
    expect(state.canvasState.components).toHaveLength(layout.components.length);
    for (const piece of state.canvasState.components) {
      expect(piece.zoneId).toBe(startZone.get(piece.id));
    }
    const hand = state.session!.state.zones.find((zone) => zone.seatId === "s1")!;
    expect(hand.componentIds.length).toBeGreaterThan(0);
  });

  it("loads each sample with its first layout, canvas, and session", () => {
    let state = createDefaultWorkspaceState();
    for (const sample of samples) {
      state = requestSample(state, sample.id);
      expect(state.sampleId).toBe(sample.id);
      expect(state.project).toEqual(sample.load());
      expect(state.layoutId).toBe(state.project.layouts[0]?.id);
      expect(state.canvasState.layoutId).toBe(state.layoutId);
      expect(state.session?.layoutId).toBe(state.layoutId);
      expect(state.startError).toBeNull();
      expect(state.loadError).toBeNull();
      expect(state.edited).toBe(false);
      expect(state.history).toEqual([]);
    }
  });

  it("requests, cancels, and confirms a sample only when project edits exist", () => {
    let state = createDefaultWorkspaceState();
    state = changeProject(state, { ...state.project, name: "Edited project" });
    expect(state.edited).toBe(true);

    const requested = requestSample(state, "tic-tac-toe");
    expect(requested.pendingSampleId).toBe("tic-tac-toe");
    expect(requested.project).toBe(state.project);
    expect(requested.canvasState).toBe(state.canvasState);
    const restored = changeProject(requested, createDefaultProject());
    expect(restored.edited).toBe(false);
    expect(restored.pendingSampleId).toBeNull();

    const cancelled = cancelSample(requested);
    expect(cancelled.pendingSampleId).toBeNull();
    expect(cancelled.project).toBe(state.project);
    expect(cancelled.edited).toBe(true);

    const confirmed = confirmSample(requested);
    expect(confirmed.sampleId).toBe("tic-tac-toe");
    expect(confirmed.project.name).toBe("Tic-tac-toe");
    expect(confirmed.pendingSampleId).toBeNull();
    expect(confirmed.edited).toBe(false);
    expect(confirmed.history).toEqual([]);
    expect(confirmed.resetVersion).toBe(state.resetVersion + 1);
  });

  it("keeps the workspace intact for unknown and invalid samples", () => {
    const invalid = {
      id: "invalid-workspace-sample",
      name: "Invalid workspace sample",
      load: () => {
        const project = createDefaultProject();
        project.layouts = [];
        return project;
      },
    };
    samples.push(invalid);
    const index = samples.length - 1;
    try {
      const initial = createDefaultWorkspaceState();
      const unknown = requestSample(initial, "unknown-workspace-sample");
      expect({ ...unknown, loadError: null }).toEqual(initial);
      expect(unknown.loadError).toMatch(/unknown project sample/i);

      const edited = { ...initial, edited: true };
      const invalidRequest = requestSample(edited, invalid.id);
      expect({ ...invalidRequest, loadError: null }).toEqual(edited);
      expect(invalidRequest.loadError).toMatch(/unknown layout/i);

      const pending = { ...initial, pendingSampleId: invalid.id };
      const invalidResult = confirmSample(pending);
      expect({ ...invalidResult, loadError: null }).toEqual(pending);
      expect(invalidResult.loadError).toMatch(/unknown layout/i);
      expect(invalidResult.canvasState).toBe(initial.canvasState);
      expect(invalidResult.session).toBe(initial.session);
    } finally {
      samples.splice(index, 1);
    }
  });

  it("retains the last canvas and session after a failed edit and recovers", () => {
    let state = createDefaultWorkspaceState();
    const lastCanvas = state.canvasState;
    const lastSession = state.session;
    const invalid = createDefaultProject();
    invalid.layouts = [];

    state = changeProject(state, invalid);
    expect(state.project).toEqual(invalid);
    expect(state.canvasState).toBe(lastCanvas);
    expect(state.session).toBe(lastSession);
    expect(state.startError).toMatch(/could not start project/i);
    expect(state.edited).toBe(true);

    state = changeProject(state, { ...createDefaultProject(), name: "Good edit" });
    expect(state.startError).toBeNull();
    expect(state.canvasState).not.toBe(lastCanvas);
    expect(state.session).not.toBe(lastSession);
    expect(state.edited).toBe(true);
  });

  it("changes seats with a new session without counting seat changes as edits", () => {
    let state = createWorkspaceState("regicide");
    const oldSession = state.session;
    const oldCanvas = state.canvasState;
    const oldSeed = state.seed;
    const oldHistory = state.history;
    state = changeSeatCount(state, 3);
    expect(state.seats).toHaveLength(3);
    expect(state.session).not.toBe(oldSession);
    expect(state.session?.seats).toHaveLength(3);
    expect(state.canvasState).not.toBe(oldCanvas);
    expect(state.seed).toBe(oldSeed);
    expect(state.history).toBe(oldHistory);
    expect(state.edited).toBe(false);

    const refused = changeSeatCount(state, 9);
    expect(refused.seats).toEqual(state.seats);
    expect(refused.session).toBe(state.session);
    expect(refused.canvasState).toBe(state.canvasState);
    expect(refused.startError).toMatch(/outside the allowed seatRange/i);
    expect(refused.edited).toBe(false);

    const session = state.session!;
    const withMove = {
      ...session,
      moves: [
        {
          id: "move-1",
          type: "component.move" as const,
          actor: "s1",
          payload: { componentId: "token", toZoneId: "pool", position: null, cell: null },
        },
      ],
    };
    const withSession = setSession(state, withMove);
    expect(withSession.session).toBe(withMove);
    expect(withSession.edited).toBe(false);
    expect(setSession(state, withMove, true).resetVersion).toBe(state.resetVersion + 1);
    const loaded = requestSample(withSession, "tic-tac-toe");
    expect(loaded.pendingSampleId).toBeNull();
    expect(loaded.sampleId).toBe("tic-tac-toe");
    expect(loaded.edited).toBe(false);
  });

  it("tracks layout edits and undoes back to the loaded project", () => {
    const project = createDefaultProject();
    const secondLayout = structuredClone(project.layouts[0]!);
    secondLayout.id = "layout-two";
    secondLayout.name = "Second layout";
    project.layouts.push(secondLayout);
    let state = changeProject(createDefaultWorkspaceState(), project);
    state = changeLayout(state, "layout-two");
    expect(state.layoutId).toBe("layout-two");
    expect(state.startError).toBeNull();
    expect(state.edited).toBe(true);

    state = undoDesign(state);
    expect(state.layoutId).toBe("layout-default");
    expect(state.edited).toBe(true);
    state = undoDesign(state);
    expect(state.project).toEqual(createDefaultProject());
    expect(state.edited).toBe(false);
    expect(state.history).toEqual([]);

    const lastCanvas = state.canvasState;
    const invalidLayout = changeLayout(state, "missing-layout");
    expect(invalidLayout.canvasState).toBe(lastCanvas);
    expect(invalidLayout.startError).toMatch(/could not start project/i);
    expect(changeLayout(invalidLayout, "layout-default").startError).toBeNull();
  });

  it("keeps edited after Reset clears history and clears it only at the loaded project", () => {
    let state = createDefaultWorkspaceState();
    state = changeProject(state, { ...state.project, name: "First edit" });
    state = changeProject(state, { ...state.project, name: "Second edit" });
    expect(state.history).toHaveLength(2);
    state = undoDesign(state);
    expect(state.project.name).toBe("First edit");
    expect(state.edited).toBe(true);
    state = undoDesign(state);
    expect(state.project).toEqual(createDefaultProject());
    expect(state.edited).toBe(false);

    state = changeProject(state, { ...state.project, name: "Unsaved edit" });
    state = resetWorkspace(state);
    expect(state.history).toEqual([]);
    expect(state.project.name).toBe("Unsaved edit");
    expect(state.edited).toBe(true);

    state = changeProject(state, createDefaultProject());
    state = resetWorkspace(state);
    expect(state.project).toEqual(createDefaultProject());
    expect(state.edited).toBe(false);
  });

  it("parses deal numbers as unsigned 32-bit whole numbers", () => {
    expect(["0", "42", "4294967295"].map(parseDealNumber)).toEqual([0, 42, 4294967295]);
    for (const text of ["", "-1", "1.5", "4294967296", "four"]) {
      expect(parseDealNumber(text)).toBeNull();
    }
  });

  it("starts a new game with another seed and keeps the design", () => {
    const loaded = createWorkspaceState("regicide");
    const other = newGame(loaded, 7);
    const repeated = newGame(loaded, 7);
    expect(other.project).toBe(loaded.project);
    expect(other.seed).toBe(7);
    expect(other.edited).toBe(false);
    expect(other.session?.state.zones).not.toEqual(loaded.session?.state.zones);
    expect(resetWorkspace(other).session?.state).toEqual(other.session?.state);
    expect(repeated.session?.state).toEqual(other.session?.state);
    expect(repeated.canvasState).toEqual(other.canvasState);
    expect(repeated.layoutId).toBe(other.layoutId);
    expect(repeated.seats).toEqual(other.seats);
  });

  it("counts loads apart from resets, so undo and reset keep the selection", () => {
    const loaded = createDefaultWorkspaceState();
    const edited = changeProject(loaded, { ...loaded.project, name: "Edited" });
    expect(undoDesign(edited).loadVersion).toBe(loaded.loadVersion);
    expect(resetWorkspace(edited).loadVersion).toBe(loaded.loadVersion);
    expect(newGame(edited, 7).loadVersion).toBe(loaded.loadVersion);
    expect(requestSample(loaded, "regicide").loadVersion).toBe(loaded.loadVersion + 1);
  });

  it("renders the project menu and Play player selector for an initially loaded sample", () => {
    const design = renderToStaticMarkup(
      createElement(Workspace, {
        initialSampleId: "tic-tac-toe",
      }),
    );
    expect(design).toContain("Tic-tac-toe");
    expect(design).toContain("Project: Tic-tac-toe");
    expect(design).not.toContain('id="project-selector"');

    const play = renderToStaticMarkup(
      createElement(Workspace, {
        initialSampleId: "regicide",
        initialMode: "play",
      }),
    );
    expect(play).toContain('aria-label="Players"');
  });

  it("undoes and redoes design edits and clears redo after a new edit", () => {
    let state = createDefaultWorkspaceState();
    const original = state.project;
    expect(canUndo(state, "design")).toBe(false);
    expect(canRedo(state, "design")).toBe(false);

    state = changeProject(state, { ...state.project, name: "First edit" });
    state = changeProject(state, { ...state.project, name: "Second edit" });
    const second = state;
    expect(canUndo(state, "design")).toBe(true);

    const first = undoDesign(second);
    expect(first.project.name).toBe("First edit");
    expect(first.future).toHaveLength(1);
    expect(canRedo(first, "design")).toBe(true);
    const redone = redoDesign(first);
    expect(redone.project.name).toBe("Second edit");
    expect(redone.future).toEqual([]);
    expect(redone.history).toHaveLength(2);

    const backToStart = undoDesign(first);
    expect(backToStart.project).toEqual(original);
    expect(backToStart.edited).toBe(false);
    expect(redoDesign(backToStart).project.name).toBe("First edit");

    const branched = changeProject(first, { ...first.project, name: "Branch" });
    expect(branched.future).toEqual([]);
    expect(canRedo(branched, "design")).toBe(false);
  });

  it("renames as an ordinary edit and refuses an empty name", () => {
    const state = createDefaultWorkspaceState();
    const renamed = renameProject(state, "Café 東京");
    expect(renamed.project.name).toBe("Café 東京");
    expect(renamed.history).toHaveLength(1);
    expect(renamed.edited).toBe(true);
    expect(undoDesign(renamed).project).toEqual(state.project);

    const refused = renameProject(renamed, "  ");
    expect(refused.project).toBe(renamed.project);
    expect(refused.history).toBe(renamed.history);
    expect(refused.startError).toBe("Project name cannot be empty.");
  });

  it("exports and imports every sample and opens an imported baseline", async () => {
    for (const sample of samples) {
      const project = sample.load();
      const text = exportProject(project);
      expect(text).toContain('\n  "id"');
      const result = await importProject(text);
      if (!("project" in result)) throw new Error("Sample import failed.");
      expect(result.project).toEqual(project);

      const opened = await openProject(createDefaultWorkspaceState(), result.project);
      expect(opened.loadError).toBe(
        result.notices.length === 0 ? null : result.notices.join(" "),
      );
      expect(opened.sampleId).toBeNull();
      expect(opened.edited).toBe(false);
      expect(opened.project).toEqual(project);
      expect(opened.seats).toHaveLength(sampleSeatCount(project));
      const edited = changeProject(opened, { ...opened.project, name: "Changed" });
      expect(undoDesign(edited).edited).toBe(false);
    }
  });

  it("reports damaged project files and projects that cannot start", async () => {
    const damaged = [
      "not JSON",
      "null",
      "[]",
      "{}",
      JSON.stringify({ ...createDefaultProject(), componentDefinitions: [null] }),
      JSON.stringify({ ...createDefaultProject(), layouts: [{}] }),
    ];
    for (const text of damaged) {
      expect(await importProject(text)).toEqual({ error: "This file is not a project." });
    }

    const invalid = createDefaultProject();
    invalid.layouts = [];
    const result = await importProject(exportProject(invalid));
    if (!("error" in result)) throw new Error("Invalid project was accepted.");
    expect(result.error).toMatch(/^This project cannot start: /);
  });

  it("derives Play undo and redo availability from the session", () => {
    let state = createDefaultWorkspaceState();
    const session = state.session!;
    const move = {
      id: "move-1",
      type: "component.move" as const,
      actor: "s1",
      payload: { componentId: "token", toZoneId: "pool", position: null, cell: null },
    };
    state = setSession(state, applyPlayMove(session, move));
    expect(canUndo(state, "play")).toBe(true);
    expect(canRedo(state, "play")).toBe(false);

    state = setSession(state, undoPlayMove(state.session!));
    expect(canUndo(state, "play")).toBe(false);
    expect(canRedo(state, "play")).toBe(true);
  });

  it("restarts a deal without changing its seed or design history", () => {
    let state = createWorkspaceState("regicide");
    state = changeProject(state, { ...state.project, name: "Edited" });
    const history = state.history;
    const restarted = restartDeal(state);
    expect(restarted.seed).toBe(state.seed);
    expect(restarted.history).toBe(history);
    expect(restarted.session?.state).toEqual(state.session?.state);
    expect(restarted.edited).toBe(true);
  });

  it("keeps the running game when the project is renamed", () => {
    const loaded = createWorkspaceState("tic-tac-toe");
    const move = viewFor(loaded.session!.state, "s1").legalMoves![0]!;
    const playing = setSession(loaded, applyPlayMove(loaded.session!, move));
    const renamed = renameProject(playing, "My game");
    expect(renamed.project.name).toBe("My game");
    expect(renamed.session).toBe(playing.session);
    expect(renamed.edited).toBe(true);
    expect(undoDesign(renamed).project.name).toBe("Tic-tac-toe");
  });

  it("keeps snapshots apart from the history they came from", () => {
    const project = createDefaultProject();
    const first = snapshotEditor(project, "layout-default");
    const second = snapshotEditor({ ...project, name: "Second" }, "layout-default");
    project.componentDefinitions[0]!.id = "changed later";
    expect(first.project.componentDefinitions[0]?.id).toBe("board");
    const undone = undoEditorSnapshot([first, second])!;
    expect(undone.snapshot.project.name).toBe("Second");
    expect(undone.history).toEqual([first]);
    undone.history[0]!.project.componentDefinitions[0]!.id = "changed copy";
    undone.snapshot.project.name = "Changed copy";
    expect(first.project.componentDefinitions[0]?.id).toBe("board");
    expect(second.project.name).toBe("Second");
    expect(undoEditorSnapshot([])).toBeNull();
  });
});
