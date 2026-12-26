import { initializeGame } from "@web-bg/engine";
import type { GameState, Project, Seat } from "@web-bg/engine";

import { createDefaultSeats } from "./project.js";
import { createPlaySession } from "./playSession.js";
import type { PlaySession } from "./playSession.js";
import { samples } from "./samples/index.js";

export const defaultSeed = 42;

export function parseDealNumber(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return value <= 4294967295 ? value : null;
}

export interface EditorSnapshot {
  project: Project;
  layoutId: string;
}

export interface WorkspaceState {
  project: Project;
  layoutId: string;
  seats: Seat[];
  sampleId: string;
  canvasState: GameState;
  startError: string | null;
  loadError: string | null;
  pendingSampleId: string | null;
  history: EditorSnapshot[];
  edited: boolean;
  session: PlaySession | null;
  /** Seed of the current game; Reset keeps it, a new game replaces it. */
  seed: number;
  /** Rises whenever the table starts again. */
  resetVersion: number;
  /** Rises only when a project is loaded, so that selections survive undo and reset. */
  loadVersion: number;
}

export interface LoadedProject {
  project: Project;
  layoutId: string;
  seats: Seat[];
  state: GameState;
  session: PlaySession;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function seatCountOptions(project: Project): number[] {
  const range = project.seatRange;
  if (range === undefined) return [];
  return Array.from(
    { length: range.maximum - range.minimum + 1 },
    (_, index) => range.minimum + index,
  );
}

export function sampleSeatCount(project: Project): number {
  const range = project.seatRange;
  if (range === undefined) return 2;
  const count = Math.max(2, range.minimum);
  return count <= range.maximum ? count : range.minimum;
}

export function loadSampleProject(id: string): LoadedProject {
  const sample = samples.find((candidate) => candidate.id === id);
  if (sample === undefined) throw new Error(`Unknown project sample "${id}".`);
  const project = sample.load();
  const layoutId = project.layouts[0]?.id ?? "";
  const seats = createDefaultSeats(sampleSeatCount(project));
  const { state } = initializeGame(project, layoutId, seats, defaultSeed);
  const session = createPlaySession(project, layoutId, seats, defaultSeed);
  return { project, layoutId, seats, state, session };
}

function fromLoaded(
  sampleId: string,
  loaded: LoadedProject,
  loadError: string | null = null,
): WorkspaceState {
  return {
    project: loaded.project,
    layoutId: loaded.layoutId,
    seats: loaded.seats,
    sampleId,
    canvasState: loaded.state,
    startError: null,
    loadError,
    pendingSampleId: null,
    history: [],
    edited: false,
    session: loaded.session,
    seed: defaultSeed,
    resetVersion: 0,
    loadVersion: 0,
  };
}

export function createWorkspaceState(initialSampleId?: string): WorkspaceState {
  const fallbackId = samples[0]?.id;
  if (fallbackId === undefined) throw new Error("No project samples are available.");
  if (initialSampleId === undefined) {
    return fromLoaded(fallbackId, loadSampleProject(fallbackId));
  }
  try {
    return fromLoaded(initialSampleId, loadSampleProject(initialSampleId));
  } catch (cause) {
    return fromLoaded(
      fallbackId,
      loadSampleProject(fallbackId),
      `Could not load project: ${errorMessage(cause)}`,
    );
  }
}

export function snapshotEditor(project: Project, layoutId: string): EditorSnapshot {
  return structuredClone({ project, layoutId });
}

export function undoEditorSnapshot(
  history: readonly EditorSnapshot[],
): { snapshot: EditorSnapshot; history: EditorSnapshot[] } | null {
  const snapshot = history[history.length - 1];
  if (snapshot === undefined) return null;
  return { snapshot: structuredClone(snapshot), history: structuredClone(history.slice(0, -1)) };
}

function sameJson(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => sameJson(item, right[index]));
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  const rightKeys = Object.keys(rightRecord);
  return leftKeys.length === rightKeys.length && leftKeys.every((key) =>
    Object.hasOwn(rightRecord, key) && sameJson(leftRecord[key], rightRecord[key]),
  );
}

function editedFor(
  state: WorkspaceState,
  project: Project,
  layoutId: string,
): boolean {
  const sample = samples.find((candidate) => candidate.id === state.sampleId);
  if (sample === undefined) return true;
  try {
    const loaded = sample.load();
    return layoutId !== (loaded.layouts[0]?.id ?? "") || !sameJson(project, loaded);
  } catch {
    return true;
  }
}

function startTransition(
  state: WorkspaceState,
  project: Project,
  layoutId: string,
  seats: Seat[],
  changes: Partial<WorkspaceState>,
  bumpReset: boolean,
): WorkspaceState {
  const next: WorkspaceState = {
    ...state,
    ...changes,
    project,
    layoutId,
    seats,
    resetVersion: state.resetVersion + (bumpReset ? 1 : 0),
  };
  try {
    const { state: canvasState } = initializeGame(project, layoutId, seats, next.seed);
    const session = createPlaySession(project, layoutId, seats, next.seed);
    return { ...next, canvasState, session, startError: null };
  } catch (cause) {
    return { ...next, startError: `Could not start project: ${errorMessage(cause)}` };
  }
}

function loadSample(state: WorkspaceState, id: string): WorkspaceState {
  try {
    const loaded = loadSampleProject(id);
    return {
      ...state,
      project: loaded.project,
      layoutId: loaded.layoutId,
      seats: loaded.seats,
      sampleId: id,
      canvasState: loaded.state,
      startError: null,
      loadError: null,
      pendingSampleId: null,
      history: [],
      edited: false,
      session: loaded.session,
      seed: defaultSeed,
      resetVersion: state.resetVersion + 1,
      loadVersion: state.loadVersion + 1,
    };
  } catch (cause) {
    return { ...state, loadError: `Could not load project: ${errorMessage(cause)}` };
  }
}

export function requestSample(state: WorkspaceState, id: string): WorkspaceState {
  if (!state.edited) return loadSample(state, id);
  if (!samples.some((sample) => sample.id === id)) return loadSample(state, id);
  try {
    loadSampleProject(id);
  } catch (cause) {
    return { ...state, loadError: `Could not load project: ${errorMessage(cause)}` };
  }
  return { ...state, pendingSampleId: id, loadError: null };
}

export function confirmSample(
  state: WorkspaceState,
  id: string | null = state.pendingSampleId,
): WorkspaceState {
  if (id === null || id === undefined) return state;
  return loadSample(state, id);
}

export function cancelSample(state: WorkspaceState): WorkspaceState {
  return { ...state, pendingSampleId: null, loadError: null };
}

export function changeProject(state: WorkspaceState, next: Project): WorkspaceState {
  let nextSeats = state.seats;
  if (next.seatRange !== undefined) {
    const count = Math.min(
      next.seatRange.maximum,
      Math.max(next.seatRange.minimum, state.seats.length),
    );
    if (count !== state.seats.length) nextSeats = createDefaultSeats(count);
  }
  return startTransition(
    state,
    next,
    state.layoutId,
    nextSeats,
    {
      history: [...state.history, snapshotEditor(state.project, state.layoutId)],
      edited: editedFor(state, next, state.layoutId),
      pendingSampleId: null,
    },
    nextSeats !== state.seats,
  );
}

export function changeLayout(state: WorkspaceState, next: string): WorkspaceState {
  if (next === state.layoutId) {
    return startTransition(state, state.project, next, state.seats, {}, false);
  }
  return startTransition(
    state,
    state.project,
    next,
    state.seats,
    {
      history: [...state.history, snapshotEditor(state.project, state.layoutId)],
      edited: editedFor(state, state.project, next),
      pendingSampleId: null,
    },
    false,
  );
}

export function changeSeatCount(state: WorkspaceState, count: number): WorkspaceState {
  if (!seatCountOptions(state.project).includes(count)) {
    return { ...state, startError: `Seat count ${count} is outside the allowed seatRange.` };
  }
  if (count === state.seats.length) return state;
  return startTransition(
    state,
    state.project,
    state.layoutId,
    createDefaultSeats(count),
    {},
    true,
  );
}

export function undoDesign(state: WorkspaceState): WorkspaceState {
  const undone = undoEditorSnapshot(state.history);
  if (undone === null) return state;
  return startTransition(
    state,
    undone.snapshot.project,
    undone.snapshot.layoutId,
    state.seats,
    {
      history: undone.history,
      edited: editedFor(state, undone.snapshot.project, undone.snapshot.layoutId),
      pendingSampleId: null,
    },
    true,
  );
}

export function resetWorkspace(state: WorkspaceState): WorkspaceState {
  return startTransition(
    state,
    state.project,
    state.layoutId,
    state.seats,
    {
      history: [],
      edited: editedFor(state, state.project, state.layoutId),
      pendingSampleId: null,
    },
    true,
  );
}

/** Starts the same project again with another shuffle; the design is untouched. */
export function newGame(state: WorkspaceState, seed: number): WorkspaceState {
  return startTransition(
    state, state.project, state.layoutId, state.seats, { seed }, true,
  );
}

export function setSession(
  state: WorkspaceState,
  session: PlaySession | null | undefined,
  reset = false,
): WorkspaceState {
  return {
    ...state,
    session: session ?? null,
    ...(reset ? { resetVersion: state.resetVersion + 1 } : {}),
  };
}
