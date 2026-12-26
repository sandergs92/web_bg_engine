import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import EditorWorkspace from "../src/EditorWorkspace.js";
import { createDefaultProject } from "../src/project.js";
import { samples } from "../src/samples/index.js";
import {
  cancelSample,
  changeLayout,
  changeProject,
  changeSeatCount,
  confirmSample,
  createWorkspaceState,
  newGame,
  parseDealNumber,
  requestSample,
  resetWorkspace,
  setSession,
  undoDesign,
} from "../src/workspaceState.js";

describe("workspace state transitions", () => {
  it("loads each sample with its first layout, canvas, and session", () => {
    let state = createWorkspaceState();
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
    let state = createWorkspaceState();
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
      const initial = createWorkspaceState();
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
    let state = createWorkspaceState();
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
    state = changeSeatCount(state, 3);
    expect(state.seats).toHaveLength(3);
    expect(state.session).not.toBe(oldSession);
    expect(state.session?.seats).toHaveLength(3);
    expect(state.canvasState).not.toBe(oldCanvas);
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
      moves: [{
        id: "move-1",
        type: "component.move" as const,
        actor: "s1",
        payload: { componentId: "token", toZoneId: "pool", position: null, cell: null },
      }],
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
    let state = changeProject(createWorkspaceState(), project);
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
    let state = createWorkspaceState();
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
    const loaded = createWorkspaceState();
    const edited = changeProject(loaded, { ...loaded.project, name: "Edited" });
    expect(undoDesign(edited).loadVersion).toBe(loaded.loadVersion);
    expect(resetWorkspace(edited).loadVersion).toBe(loaded.loadVersion);
    expect(newGame(edited, 7).loadVersion).toBe(loaded.loadVersion);
    expect(requestSample(loaded, "regicide").loadVersion).toBe(loaded.loadVersion + 1);
  });

  it("renders Project and Seats selectors for an initially loaded sample", () => {
    const html = renderToStaticMarkup(createElement(EditorWorkspace, {
      initialSampleId: "tic-tac-toe",
    }));
    expect(html).toContain("Tic-tac-toe");
    expect(html).toContain('id="project-selector"');
    expect(html).toContain('id="seat-count-selector"');
  });
});
