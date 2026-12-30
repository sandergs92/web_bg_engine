import { withoutAssets } from "@web-bg/engine";
import type { Project } from "@web-bg/engine";

import { replaceProjectInSession } from "../playSession.js";
import { validateProjectLayouts } from "../projectValidation.js";
import { plainError } from "../errorMessages.js";
import {
  editedFor,
  sameJson,
  snapshotEditorReference,
  startTransition,
  seatsForEdit,
} from "../workspaceState.js";
import type { WorkspaceState } from "../workspaceState.js";

export type EditResult = { project: Project } | { error: string };
export type Edit = (project: Project) => Project;

/** An error whose message is already suitable for a designer. */
export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EditError";
  }
}

export interface EditGroupOptions {
  key?: string;
  now?: number;
}

export { plainError } from "../errorMessages.js";

function onlyPresentationChanged(before: Project, after: Project): boolean {
  const comparable = (project: Project): Project => ({
    ...project,
    name: "",
    description: "",
    table: { ...project.table, width: 0, height: 0, snapGrid: null },
    rulebook: { ...project.rulebook, markdown: "" },
  });
  return sameJson(comparable(before), comparable(after));
}

function joinedEdit(state: WorkspaceState, key: string | undefined, now: number): boolean {
  if (key === undefined || state.lastEdit === null || state.lastEdit.key !== key) {
    return false;
  }
  const elapsed = now - state.lastEdit.at;
  return elapsed >= 0 && elapsed <= 600;
}

/** Apply one pure project edit, validate it, and maintain design undo steps. */
export function applyEdit(
  state: WorkspaceState,
  edit: Edit,
  options: EditGroupOptions = {},
): { state: WorkspaceState; error: string | null } {
  const now = options.now ?? Date.now();
  let candidateProject = state.project;
  try {
    const project = edit(state.project);
    candidateProject = project;
    const seats = seatsForEdit(state, project);
    const layoutId = project.layouts.some((layout) => layout.id === state.layoutId)
      ? state.layoutId
      : (project.layouts[0]?.id ?? state.layoutId);
    const validationError = validateProjectLayouts(
      project,
      layoutId,
      seats,
      state.seed,
      project.assets === state.project.assets,
    );
    if (validationError !== null) throw new EditError(validationError);
    if (sameJson(project, state.project)) return { state, error: null };
    const join = joinedEdit(state, options.key, now);
    const history = join
      ? state.history
      : [...state.history, snapshotEditorReference(state.project, state.layoutId)];
    const lastEdit = options.key === undefined ? null : { key: options.key, at: now };
    const next = onlyPresentationChanged(state.project, project)
      ? {
          ...state,
          project,
          canvasState: { ...state.canvasState, project: withoutAssets(project) },
          session: state.session === null ? null : replaceProjectInSession(state.session, project),
          history,
          future: [],
          edited: editedFor(state, project, layoutId),
          pendingSampleId: null,
          lastEdit,
          startError: null,
        }
      : startTransition(
          state,
          project,
          layoutId,
          seats,
          {
            history,
            future: [],
            edited: editedFor(state, project, layoutId),
            pendingSampleId: null,
            lastEdit,
          },
          seats !== state.seats,
        );
    if (next.startError !== null) {
      return { state, error: plainError(next.startError, project) };
    }
    return { state: next, error: null };
  } catch (cause) {
    if (cause instanceof EditError) return { state, error: cause.message };
    return { state, error: plainError(cause, candidateProject) };
  }
}

/** Finish a typing/slider group so the next keyed edit starts a new step. */
export function endEditGroup(state: WorkspaceState): WorkspaceState {
  return state.lastEdit === null ? state : { ...state, lastEdit: null };
}
