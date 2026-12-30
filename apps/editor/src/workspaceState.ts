import { withoutAssets } from "@web-bg/engine";
import type { GameState, Project, Seat } from "@web-bg/engine";

import { prepareProject, removeUnusedAssets } from "./assets.js";
import { initializeEditorGame } from "./game.js";
import { validateProjectLayouts, validateProjectLayoutsDetailed } from "./projectValidation.js";
import { generalError, plainError } from "./errorMessages.js";
import { createDefaultSeats } from "./project.js";
import { createPlaySession } from "./playSession.js";
import type { PlaySession } from "./playSession.js";
import { samples } from "./samples/index.js";
import { emptyTable } from "./templates/emptyTable.js";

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

export interface EditGroup {
  key: string;
  at: number;
}

export interface WorkspaceState {
  project: Project;
  layoutId: string;
  seats: Seat[];
  sampleId: string | null;
  /** The starting position of the chosen table layout, before setup. */
  canvasState: GameState;
  startError: string | null;
  loadError: string | null;
  pendingSampleId: string | null;
  /** The project and layout most recently loaded from a sample or file. */
  baseline: EditorSnapshot;
  history: EditorSnapshot[];
  future: EditorSnapshot[];
  edited: boolean;
  session: PlaySession | null;
  /** Seed of the current game; Reset keeps it, a new game replaces it. */
  seed: number;
  /** Rises whenever the table starts again. */
  resetVersion: number;
  /** Rises only when a project is loaded, so that selections survive undo and reset. */
  loadVersion: number;
  /** The last keyed edit, used to join consecutive typing steps. */
  lastEdit: EditGroup | null;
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

function loadProject(project: Project): LoadedProject {
  const layoutId = project.layouts[0]?.id ?? "";
  const seats = createDefaultSeats(sampleSeatCount(project));
  const validationError = validateProjectLayouts(project, layoutId, seats, defaultSeed);
  if (validationError !== null) throw new Error(validationError);
  const { state } = initializeEditorGame(project, layoutId, seats, defaultSeed, {
    setup: false,
  });
  const session = createPlaySession(project, layoutId, seats, defaultSeed);
  return { project, layoutId, seats, state, session };
}

export function loadSampleProject(id: string): LoadedProject {
  const sample = samples.find((candidate) => candidate.id === id);
  if (sample === undefined) throw new Error(`Unknown project sample "${id}".`);
  return loadProject(sample.load());
}

/** Give each template opened in the browser its own project identity. */
export function startTemplate(project: Project): Project {
  if (typeof window === "undefined") return project;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const suffix = [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
  return { ...project, id: `project-${suffix}` };
}

function loadEmptyTableProject(): LoadedProject {
  return loadProject(startTemplate(emptyTable()));
}

/** Start a workspace from a project supplied by a template or a test fixture. */
export function createWorkspaceStateFromProject(project: Project): WorkspaceState {
  return fromLoaded(null, loadProject(project));
}

function fromLoaded(
  sampleId: string | null,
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
    baseline: snapshotEditor(loaded.project, loaded.layoutId),
    history: [],
    future: [],
    edited: false,
    session: loaded.session,
    seed: defaultSeed,
    resetVersion: 0,
    loadVersion: 0,
    lastEdit: null,
  };
}

export function createWorkspaceState(initialSampleId?: string): WorkspaceState {
  if (initialSampleId === undefined) {
    return fromLoaded(null, loadEmptyTableProject());
  }
  try {
    return fromLoaded(initialSampleId, loadSampleProject(initialSampleId));
  } catch (cause) {
    return fromLoaded(
      null,
      loadEmptyTableProject(),
      `Could not load project: ${errorMessage(cause)}`,
    );
  }
}

export function cloneEditorSnapshot(snapshot: EditorSnapshot): EditorSnapshot {
  const project = structuredClone(withoutAssets(snapshot.project));
  if (snapshot.project.assets !== undefined) project.assets = snapshot.project.assets;
  return { project, layoutId: snapshot.layoutId };
}

export function snapshotEditor(project: Project, layoutId: string): EditorSnapshot {
  return cloneEditorSnapshot({ project, layoutId });
}

/** Keep immutable project structure in history without cloning it per keystroke. */
export function snapshotEditorReference(project: Project, layoutId: string): EditorSnapshot {
  return { project, layoutId };
}

export function undoEditorSnapshot(
  history: readonly EditorSnapshot[],
): { snapshot: EditorSnapshot; history: EditorSnapshot[] } | null {
  const snapshot = history[history.length - 1];
  if (snapshot === undefined) return null;
  return {
    snapshot: cloneEditorSnapshot(snapshot),
    history: history.slice(0, -1).map(cloneEditorSnapshot),
  };
}

export function sameJson(left: unknown, right: unknown): boolean {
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
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key) => Object.hasOwn(rightRecord, key) && sameJson(leftRecord[key], rightRecord[key]),
    )
  );
}

export function editedFor(state: WorkspaceState, project: Project, layoutId: string): boolean {
  return layoutId !== state.baseline.layoutId || !sameJson(project, state.baseline.project);
}

/** Choose the seat count that fits the project being restored or edited. */
export function seatsForEdit(state: WorkspaceState, project: Project): Seat[] {
  const range = project.seatRange;
  if (range === undefined) return state.seats;
  if (
    !Number.isSafeInteger(range.minimum) ||
    !Number.isSafeInteger(range.maximum) ||
    range.minimum < 1 ||
    range.maximum < range.minimum
  ) {
    throw new RangeError("The player range is outside the allowed numbers.");
  }
  const count = Math.min(range.maximum, Math.max(range.minimum, state.seats.length));
  return count === state.seats.length ? state.seats : createDefaultSeats(count);
}

export function startTransition(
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
    lastEdit: "lastEdit" in changes ? (changes.lastEdit ?? null) : null,
  };
  try {
    const { state: canvasState } = initializeEditorGame(project, layoutId, seats, next.seed, {
      setup: false,
    });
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
      baseline: snapshotEditor(loaded.project, loaded.layoutId),
      history: [],
      future: [],
      edited: false,
      session: loaded.session,
      seed: defaultSeed,
      resetVersion: state.resetVersion + 1,
      loadVersion: state.loadVersion + 1,
      lastEdit: null,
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
      future: [],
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
      future: [],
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
  return startTransition(state, state.project, state.layoutId, createDefaultSeats(count), {}, true);
}

export function undoDesign(state: WorkspaceState): WorkspaceState {
  const undone = undoEditorSnapshot(state.history);
  if (undone === null) return state;
  const seats = seatsForEdit(state, undone.snapshot.project);
  return startTransition(
    state,
    undone.snapshot.project,
    undone.snapshot.layoutId,
    seats,
    {
      history: undone.history,
      future: [...state.future, snapshotEditor(state.project, state.layoutId)],
      edited: editedFor(state, undone.snapshot.project, undone.snapshot.layoutId),
      pendingSampleId: null,
    },
    true,
  );
}

export function redoDesign(state: WorkspaceState): WorkspaceState {
  const snapshot = state.future[state.future.length - 1];
  if (snapshot === undefined) return state;
  const seats = seatsForEdit(state, snapshot.project);
  return startTransition(
    state,
    snapshot.project,
    snapshot.layoutId,
    seats,
    {
      history: [...state.history, snapshotEditor(state.project, state.layoutId)],
      future: state.future.slice(0, -1),
      edited: editedFor(state, snapshot.project, snapshot.layoutId),
      pendingSampleId: null,
    },
    true,
  );
}

/** Restart the current deal without changing the design or its history. */
export function restartDeal(state: WorkspaceState): WorkspaceState {
  return startTransition(state, state.project, state.layoutId, state.seats, {}, true);
}

export function resetWorkspace(state: WorkspaceState): WorkspaceState {
  const restarted = restartDeal(state);
  return {
    ...restarted,
    history: [],
    future: [],
    edited: editedFor(state, state.project, state.layoutId),
    pendingSampleId: null,
  };
}

/** Starts the same project again with another shuffle; the design is untouched. */
export function newGame(state: WorkspaceState, seed: number): WorkspaceState {
  return startTransition(state, state.project, state.layoutId, state.seats, { seed }, true);
}

export type WorkspaceMode = "design" | "play";

export function canUndo(state: WorkspaceState, mode: WorkspaceMode): boolean {
  if (mode === "play") return (state.session?.moves.length ?? 0) > 0;
  return state.history.length > 0;
}

export function canRedo(state: WorkspaceState, mode: WorkspaceMode): boolean {
  if (mode === "play") return (state.session?.undone.length ?? 0) > 0;
  return state.future.length > 0;
}

export function exportProject(project: Project): string {
  return JSON.stringify(removeUnusedAssets(project), null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRecordArray(value: unknown): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.every(isRecord);
}

function isDefinitionArray(value: unknown): value is Record<string, unknown>[] {
  return isRecordArray(value) && value.every((item) => typeof item.id === "string");
}

const projectArrays = [
  "componentDefinitions",
  "zoneDefinitions",
  "layouts",
  "attributes",
  "derivedValues",
  "coreActions",
  "standingRules",
  "phases",
  "effectTemplates",
  "vocabulary",
] as const;

export function isProjectShape(value: unknown): value is Project {
  if (!isRecord(value)) return false;
  if (
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.description !== "string" ||
    !isRecord(value.table) ||
    !isRecord(value.rulebook)
  ) {
    return false;
  }
  const table = value.table;
  const rulebook = value.rulebook;
  if (
    typeof table.width !== "number" ||
    typeof table.height !== "number" ||
    (table.snapGrid !== null && !isRecord(table.snapGrid)) ||
    typeof rulebook.markdown !== "string" ||
    typeof rulebook.version !== "string" ||
    !isDefinitionArray(rulebook.sources)
  ) {
    return false;
  }
  if (!projectArrays.every((key) => isDefinitionArray(value[key]))) return false;
  if (!isRecordArray(value.layouts)) return false;
  if (
    !value.layouts.every(
      (layout) =>
        isDefinitionArray(layout.zones) &&
        isDefinitionArray(layout.components) &&
        isDefinitionArray(layout.setupScript),
    )
  )
    return false;
  if (value.cardLayouts !== undefined && !isDefinitionArray(value.cardLayouts)) return false;
  if (value.assets !== undefined && !isDefinitionArray(value.assets)) return false;
  if (value.seatAttributes !== undefined && !isDefinitionArray(value.seatAttributes)) return false;
  if (value.seatRange !== undefined && !isRecord(value.seatRange)) return false;
  if (value.scoring !== undefined && !isRecord(value.scoring)) return false;
  return value.ruleConfig === undefined || isRecord(value.ruleConfig);
}

function smallestAllowedSeatCount(project: Project): number {
  const minimum = project.seatRange?.minimum;
  return typeof minimum === "number" && Number.isSafeInteger(minimum) && minimum > 0 ? minimum : 2;
}

/** An import has no "change" to refuse; the technical details tell the rest. */
function cannotStart(reason: string): string {
  if (reason.endsWith(generalError))
    return "This project cannot start. Something in it does not fit together.";
  return `This project cannot start: ${reason}`;
}

export async function importProject(
  text: string,
): Promise<{ project: Project; notices: string[] } | { error: string; technicalError?: string }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return { error: "This file is not a project." };
  }
  if (!isProjectShape(parsed)) return { error: "This file is not a project." };
  try {
    const prepared = await prepareProject(parsed);
    const layoutId = prepared.project.layouts[0]?.id ?? "";
    const seats = createDefaultSeats(smallestAllowedSeatCount(prepared.project));
    const issue = validateProjectLayoutsDetailed(prepared.project, layoutId, seats, defaultSeed);
    if (issue !== null) {
      return {
        error: cannotStart(issue.message),
        technicalError: issue.technical,
      };
    }
    return { project: prepared.project, notices: prepared.notices };
  } catch (cause) {
    return {
      error: cannotStart(plainError(cause, parsed)),
      technicalError: errorMessage(cause),
    };
  }
}

export async function openProject(
  state: WorkspaceState,
  project: Project,
  notices?: string[],
): Promise<WorkspaceState> {
  try {
    const prepared = await prepareProject(project);
    const nextProject = prepared.project;
    const layoutId = nextProject.layouts[0]?.id ?? "";
    const seats = createDefaultSeats(sampleSeatCount(nextProject));
    const validationError = validateProjectLayouts(nextProject, layoutId, seats, defaultSeed);
    if (validationError !== null) return { ...state, loadError: validationError };
    const { state: canvasState } = initializeEditorGame(nextProject, layoutId, seats, defaultSeed, {
      setup: false,
    });
    const session = createPlaySession(nextProject, layoutId, seats, defaultSeed);
    return {
      ...state,
      project: nextProject,
      layoutId,
      seats,
      sampleId: null,
      canvasState,
      startError: null,
      loadError:
        (notices ?? prepared.notices).length === 0 ? null : (notices ?? prepared.notices).join(" "),
      pendingSampleId: null,
      baseline: snapshotEditor(nextProject, layoutId),
      history: [],
      future: [],
      edited: false,
      session,
      seed: defaultSeed,
      resetVersion: state.resetVersion + 1,
      loadVersion: state.loadVersion + 1,
      lastEdit: null,
    };
  } catch (cause) {
    return { ...state, loadError: `Could not open project: ${errorMessage(cause)}` };
  }
}

/** A name changes nothing in the game, so the running game goes on. */
export function renameProject(state: WorkspaceState, name: string): WorkspaceState {
  if (name.trim().length === 0) {
    return { ...state, startError: "Project name cannot be empty." };
  }
  const project = { ...state.project, name };
  return {
    ...state,
    project,
    history: [...state.history, snapshotEditor(state.project, state.layoutId)],
    future: [],
    edited: editedFor(state, project, state.layoutId),
    startError: null,
    lastEdit: null,
  };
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
