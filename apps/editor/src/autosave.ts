import { del, get, set } from "idb-keyval";
import type { Move } from "@web-bg/engine";

import { initializeEditorGame } from "./game.js";
import { prepareProject } from "./assets.js";
import { validateProjectLayouts } from "./projectValidation.js";

import { applyPlayMove, createPlaySession, lastMoveRefused } from "./playSession.js";
import { createDefaultSeats } from "./project.js";
import { cloneEditorSnapshot, isProjectShape, sameJson } from "./workspaceState.js";
import type { EditorSnapshot, WorkspaceMode, WorkspaceState } from "./workspaceState.js";

export const WORKSPACE_KEY = "web-bg-editor.workspace";
export const BROKEN_WORKSPACE_KEY = "web-bg-editor.workspace.broken";
export const SAVED_PROJECT_NOTICE = "Your saved project could not be opened.";
export const RUNNING_GAME_NOTICE =
  "Your project is here, but the running game could not be continued.";

export interface SavedWorkspace {
  version: number;
  project: WorkspaceState["project"];
  baseline: EditorSnapshot;
  sampleId: string | null;
  layoutId: string;
  players: number;
  mode: WorkspaceMode;
  seed: number;
  moves: Move[];
  edited: boolean;
}

export interface WorkspaceStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

const browserStore: WorkspaceStore = {
  get: (key) => get(key),
  set: (key, value) => set(key, value),
  delete: (key) => del(key),
};

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function validBaseline(value: unknown): value is EditorSnapshot {
  const baseline = record(value);
  return (
    baseline !== null && typeof baseline.layoutId === "string" && isProjectShape(baseline.project)
  );
}

function parseSaved(value: unknown): SavedWorkspace {
  const saved = record(value);
  if (
    saved === null ||
    saved.version !== 1 ||
    !isProjectShape(saved.project) ||
    !validBaseline(saved.baseline) ||
    (saved.sampleId !== null && typeof saved.sampleId !== "string") ||
    typeof saved.layoutId !== "string" ||
    typeof saved.players !== "number" ||
    !Number.isSafeInteger(saved.players) ||
    saved.players < 1 ||
    (saved.mode !== "design" && saved.mode !== "play") ||
    typeof saved.seed !== "number" ||
    !Number.isInteger(saved.seed) ||
    saved.seed < 0 ||
    saved.seed > 4294967295 ||
    !Array.isArray(saved.moves) ||
    typeof saved.edited !== "boolean"
  ) {
    throw new Error("The saved workspace has an unknown or damaged shape.");
  }
  return saved as unknown as SavedWorkspace;
}

export class WorkspaceLoadError extends Error {
  readonly raw: unknown;

  constructor(raw: unknown, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = "WorkspaceLoadError";
    this.raw = raw;
  }
}

/** Save only portable JSON data; game states are deliberately not persisted. */
export async function saveWorkspace(
  state: WorkspaceState,
  mode: WorkspaceMode,
  store: WorkspaceStore = browserStore,
): Promise<void> {
  const saved: SavedWorkspace = {
    version: 1,
    project: cloneJson(state.project),
    baseline: cloneJson(state.baseline),
    sampleId: state.sampleId,
    layoutId: state.layoutId,
    players: state.seats.length,
    mode,
    seed: state.seed,
    moves: cloneJson(state.session?.moves ?? []),
    edited: state.edited,
  };
  await store.set(WORKSPACE_KEY, saved);
}

/** Read and validate a saved workspace, or return null when none exists. */
export async function loadWorkspace(
  store: WorkspaceStore = browserStore,
): Promise<SavedWorkspace | null> {
  let raw: unknown;
  try {
    raw = await store.get(WORKSPACE_KEY);
  } catch (cause) {
    // No storage, for example in a private window: nothing was saved, so nothing is broken.
    // Saving fails as well, and the project menu says so.
    console.debug(cause);
    return null;
  }
  if (raw === undefined) return null;
  try {
    return parseSaved(raw);
  } catch (cause) {
    await preserveBrokenWorkspace(raw, store);
    throw new WorkspaceLoadError(raw, cause);
  }
}

/** Keep damaged data for diagnosis instead of silently deleting it. */
export async function preserveBrokenWorkspace(
  raw: unknown,
  store: WorkspaceStore = browserStore,
): Promise<void> {
  if (raw === undefined) return;
  try {
    await store.set(BROKEN_WORKSPACE_KEY, structuredClone(raw));
  } catch (cause) {
    console.debug(cause);
  }
}

export async function clearWorkspace(store: WorkspaceStore = browserStore): Promise<void> {
  await store.delete(WORKSPACE_KEY);
}

/** Recreate the running game, or keep a fresh game when continuation fails. */
export async function restoreWorkspace(saved: SavedWorkspace): Promise<WorkspaceState> {
  const current = parseSaved(saved);
  const prepared = await prepareProject(current.project);
  const baselinePrepared = await prepareProject(current.baseline.project);
  const project = cloneEditorSnapshot({
    project: prepared.project,
    layoutId: current.layoutId,
  }).project;
  const seats = createDefaultSeats(current.players);
  const { state: canvasState } = initializeEditorGame(
    project,
    current.layoutId,
    seats,
    current.seed,
    {
      setup: false,
    },
  );
  const baseline = cloneEditorSnapshot({
    project: baselinePrepared.project,
    layoutId: current.baseline.layoutId,
  });
  if (project.assets !== undefined && sameJson(project.assets, baseline.project.assets)) {
    baseline.project.assets = project.assets;
  }
  const notices = [...new Set([...prepared.notices, ...baselinePrepared.notices])];
  const loadError = notices.length === 0 ? null : notices.join(" ");
  const base: WorkspaceState = {
    project,
    layoutId: current.layoutId,
    seats,
    sampleId: current.sampleId,
    canvasState,
    startError: null,
    loadError,
    pendingSampleId: null,
    baseline,
    history: [],
    future: [],
    edited: current.edited,
    session: null,
    seed: current.seed,
    resetVersion: 0,
    loadVersion: 1,
    lastEdit: null,
  };
  const validationError = validateProjectLayouts(project, current.layoutId, seats, current.seed);
  if (validationError !== null) return { ...base, loadError: validationError };
  const freshSession = createPlaySession(project, current.layoutId, seats, current.seed);
  let session = freshSession;
  try {
    for (const move of current.moves) {
      const next = applyPlayMove(session, move);
      if (lastMoveRefused(session, next)) throw new Error("A saved move was refused.");
      session = next;
    }
  } catch {
    return {
      ...base,
      session: freshSession,
      loadError: [...notices, RUNNING_GAME_NOTICE].join(" "),
    };
  }
  return { ...base, session };
}
