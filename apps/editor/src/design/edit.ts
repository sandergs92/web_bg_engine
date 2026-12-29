import { withoutAssets } from "@web-bg/engine";
import type { Project, Seat } from "@web-bg/engine";

import { validateCardReferences } from "../attributeEdits.js";
import { initializeEditorGame } from "../game.js";
import { replaceProjectInSession } from "../playSession.js";
import { validateDefinition as validateZoneDefinition } from "../zoneEdits.js";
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

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function quotedNames(message: string): string[] {
  return Array.from(message.matchAll(/"([^"]+)"/g), (match) => match[1]!);
}

function zoneNamed(project: Project, message: string) {
  const ids = quotedNames(message);
  return (project.zoneDefinitions ?? []).find((zone) => ids.includes(zone.id));
}

function pieceNamed(project: Project, message: string) {
  const ids = quotedNames(message);
  return (project.componentDefinitions ?? []).find((piece) => ids.includes(piece.id));
}

function faceNamed(project: Project, message: string) {
  const ids = quotedNames(message);
  return (project.cardLayouts ?? []).find((face) => ids.includes(face.id));
}

function attributeNamed(project: Project, message: string) {
  const ids = quotedNames(message);
  for (const piece of project.componentDefinitions ?? []) {
    const attribute = piece.attributes.find((candidate) => ids.includes(candidate.id));
    if (attribute !== undefined) return attribute;
  }
  return undefined;
}

function withName(name: string | undefined, fallback: string): string {
  return name === undefined || name.trim() === "" ? fallback : ` “${name}”`;
}

/** Translate engine diagnostics without exposing internal IDs to designers. */
export function plainError(cause: unknown, project: Project): string {
  const message = errorMessage(cause);
  const zone = zoneNamed(project, message);
  const piece = pieceNamed(project, message);
  const face = faceNamed(project, message);
  const zoneName = withName(zone?.name, "");
  const pieceName = withName(piece?.name, "");
  const faceName = withName(
    face?.name ?? (piece?.appearance?.kind === "card" ? piece.name : undefined),
    "",
  );
  const attributeName = withName(attributeNamed(project, message)?.name, "");

  if (/at least three points|polygon.*points.*(?:three|3)|points.*at least/i.test(message)) {
    return `A free shape needs at least three points${zoneName}.`;
  }
  if (/cell.*outside.*grid|outside.*grid.*cell|grid.*cell.*outside/i.test(message)) {
    return `That piece${pieceName} is in a cell outside the grid${zoneName}.`;
  }
  if (/quantity.*(?:exceeded|below)|supply|more pieces|layout instances/i.test(message)) {
    return `There are more${pieceName ? `${pieceName} pieces` : " pieces"} than the supply allows.`;
  }
  if (
    /conflict|overlap|already occupied|two pieces|cannot share|same cell|cell.*occupied/i.test(
      message,
    )
  ) {
    return `Those pieces are in conflict${zoneName}.`;
  }
  if (/card.*(?:value|field)|(?:value|field).*card/i.test(message)) {
    return `That card face${faceName} has a value the cards do not have${attributeName}.`;
  }
  if (/duplicate.*name|name.*duplicate|already in use/i.test(message)) {
    return "That name is already in use.";
  }
  if (
    /zone.*(?:too small|positive finite|width\/height)|polygon bounds.*positive|zone.*small/i.test(
      message,
    )
  ) {
    return `That zone${zoneName} is too small.`;
  }
  const numberPatterns = [
    /range|positive|non-negative|safe integer|finite/i,
    /outside.*(?:minimum|maximum)|must be.*(?:number|integer)/i,
    /width|height|size|quantity|cell row|cell column/i,
  ];
  if (numberPatterns.some((pattern) => pattern.test(message))) {
    return "That number is outside the allowed range.";
  }
  console.debug(message);
  return "That change is not possible here.";
}

function validateZoneRules(project: Project): void {
  for (const zone of project.zoneDefinitions) {
    validateZoneDefinition(zone);
    if (
      zone.grid !== undefined &&
      (!Number.isSafeInteger(zone.grid.rows) ||
        !Number.isSafeInteger(zone.grid.columns) ||
        zone.grid.rows < 1 ||
        zone.grid.columns < 1)
    ) {
      throw new RangeError(
        `Zone "${zone.id}" grid rows and columns must be positive whole numbers.`,
      );
    }
    if (zone.shape.kind === "polygon") {
      const xs = zone.shape.points.map((point) => point.x);
      const ys = zone.shape.points.map((point) => point.y);
      if (Math.max(...xs) === Math.min(...xs) || Math.max(...ys) === Math.min(...ys)) {
        throw new RangeError(`Polygon zone "${zone.id}" bounds must be positive finite numbers.`);
      }
    }
  }
}

function validateLayouts(
  project: Project,
  layoutId: string,
  seats: Seat[],
  seed: number,
  assetsValidated = false,
): void {
  validateZoneRules(project);
  for (const piece of project.componentDefinitions) {
    if (piece.appearance?.kind !== "card") continue;
    validateCardReferences(
      project,
      piece,
      new Map(piece.attributes.map((attribute) => [attribute.id, attribute])),
    );
  }
  if (project.layouts.length === 0) {
    // A shallow root makes the engine validate this project rather than reuse
    // its cache; the engine still makes its own JSON copy.
    initializeEditorGame({ ...project }, layoutId, seats, seed, {}, assetsValidated);
    return;
  }
  for (const layout of project.layouts) {
    initializeEditorGame({ ...project }, layout.id, seats, seed, {}, assetsValidated);
  }
  if (!project.layouts.some((layout) => layout.id === layoutId)) {
    initializeEditorGame({ ...project }, layoutId, seats, seed, {}, assetsValidated);
  }
}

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
    validateLayouts(
      project,
      layoutId,
      seats,
      state.seed,
      project.assets === state.project.assets,
    );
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
