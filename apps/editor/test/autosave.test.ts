import { createDefaultWorkspaceState } from "./fixtures/defaultProject.js";
import { describe, expect, it } from "vitest";

import {
  BROKEN_WORKSPACE_KEY,
  WORKSPACE_KEY,
  loadWorkspace,
  preserveBrokenWorkspace,
  restoreWorkspace,
  saveWorkspace,
  clearWorkspace,
  WorkspaceLoadError,
  RUNNING_GAME_NOTICE,
} from "../src/autosave.js";
import type { SavedWorkspace, WorkspaceStore } from "../src/autosave.js";
import type { Move } from "@web-bg/engine";
import { applyPlayMove, undoPlayMove } from "../src/playSession.js";
import { setSession } from "../src/workspaceState.js";

function fakeStore(initial?: Record<string, unknown>): WorkspaceStore & {
  data: Map<string, unknown>;
} {
  const data = new Map<string, unknown>(Object.entries(initial ?? {}));
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, value) => {
      data.set(key, value);
    },
    delete: async (key) => {
      data.delete(key);
    },
  };
}

function savedWithMoves(moves: Move[]): SavedWorkspace {
  const state = createDefaultWorkspaceState();
  return {
    version: 1,
    project: state.project,
    baseline: state.baseline,
    sampleId: state.sampleId,
    layoutId: state.layoutId,
    players: state.seats.length,
    mode: "play",
    seed: state.seed,
    moves,
    edited: state.edited,
  };
}

describe("browser workspace persistence", () => {
  it("saves portable data and replays moves instead of states", async () => {
    const store = fakeStore();
    let state = createDefaultWorkspaceState();
    const move = {
      id: "move-1",
      type: "component.move" as const,
      actor: "s1",
      payload: {
        componentId: "token",
        toZoneId: "pool",
        position: null,
        cell: null,
      },
    };
    state = setSession(state, applyPlayMove(state.session!, move));
    await saveWorkspace(state, "play", store);
    const saved = await loadWorkspace(store);
    expect(saved).toMatchObject({
      version: 1,
      mode: "play",
      players: 2,
      seed: 42,
      edited: false,
    });
    expect(saved?.moves).toHaveLength(1);
    expect(saved).not.toHaveProperty("states");
    const restored = await restoreWorkspace(saved!);
    expect(restored.project.name).toBe(state.project.name);
    expect(restored.session?.moves).toHaveLength(1);
    expect(restored.session?.state.components.find((piece) => piece.id === "token")?.zoneId).toBe(
      "pool",
    );
    expect(undoPlayMove(restored.session!).moves).toHaveLength(0);
  });

  it("treats stored null as damaged data", async () => {
    const store = fakeStore({ [WORKSPACE_KEY]: null });
    await expect(loadWorkspace(store)).rejects.toBeInstanceOf(WorkspaceLoadError);
    expect(store.data.has(BROKEN_WORKSPACE_KEY)).toBe(true);
    expect(store.data.get(BROKEN_WORKSPACE_KEY)).toBeNull();
  });

  it("keeps the project and starts fresh when a saved move is refused", async () => {
    const saved = savedWithMoves([
      {
        id: "bad-move",
        type: "component.move",
        actor: "s1",
        payload: {
          componentId: "missing-piece",
          toZoneId: "pool",
          position: null,
          cell: null,
        },
      },
    ]);
    const restored = await restoreWorkspace(saved);
    expect(restored.loadError).toContain(RUNNING_GAME_NOTICE);
    expect(restored.project).toEqual(saved.project);
    expect(restored.session?.moves).toHaveLength(0);
    expect(restored.seed).toBe(saved.seed);
  });

  it("keeps the project and starts fresh when replay throws", async () => {
    const saved = savedWithMoves([null as unknown as Move]);
    const restored = await restoreWorkspace(saved);
    expect(restored.loadError).toContain(RUNNING_GAME_NOTICE);
    expect(restored.project).toEqual(saved.project);
    expect(restored.session?.moves).toHaveLength(0);
  });

  it("still rejects an unreadable project", async () => {
    const saved = savedWithMoves([]);
    saved.project = { ...saved.project, layouts: [] };
    await expect(restoreWorkspace(saved)).rejects.toThrow();
  });

  it("returns null for an empty store and preserves damaged data", async () => {
    const empty = fakeStore();
    expect(await loadWorkspace(empty)).toBeNull();
    const damaged = fakeStore({ [WORKSPACE_KEY]: "not a workspace" });
    await expect(loadWorkspace(damaged)).rejects.toBeInstanceOf(WorkspaceLoadError);
    const cause = await loadWorkspace(damaged).catch((error: unknown) => error);
    expect(cause).toBeInstanceOf(WorkspaceLoadError);
    if (cause instanceof WorkspaceLoadError) {
      await preserveBrokenWorkspace(cause.raw, damaged);
    }
    expect(damaged.data.get(BROKEN_WORKSPACE_KEY)).toBe("not a workspace");
    await clearWorkspace(damaged);
    expect(damaged.data.has(WORKSPACE_KEY)).toBe(false);
    expect(damaged.data.has(BROKEN_WORKSPACE_KEY)).toBe(true);
  });
});
