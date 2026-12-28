import type { EntityId, Project } from "@web-bg/engine";

/** One selection is shared by the tree, the work area and the inspector. */
export type Selection =
  | { kind: "project" }
  | { kind: "pieces"; ids: EntityId[] }
  | { kind: "placed"; id: EntityId }
  | { kind: "zone"; id: EntityId }
  | { kind: "layout"; id: EntityId }
  | { kind: "cardFace"; id: EntityId }
  | { kind: "region"; faceId: EntityId; id: EntityId };

export const projectSelection: Selection = { kind: "project" };

export function sameSelection(left: Selection, right: Selection): boolean {
  if (left.kind !== right.kind) return false;
  switch (left.kind) {
    case "project":
      return true;
    case "pieces": {
      if (right.kind !== "pieces") return false;
      const leftIds = new Set(left.ids);
      const rightIds = new Set(right.ids);
      return (
        left.ids.length === right.ids.length &&
        leftIds.size === rightIds.size &&
        [...leftIds].every((id) => rightIds.has(id))
      );
    }
    case "region":
      return right.kind === "region" && left.faceId === right.faceId && left.id === right.id;
    default:
      return right.kind === left.kind && left.id === right.id;
  }
}

function hasPiece(project: Project, id: EntityId): boolean {
  return project.componentDefinitions.some((piece) => piece.id === id);
}

/** Return a selection that still exists, or Project when its target was removed. */
export function validSelection(
  project: Project,
  selection: Selection,
  layoutId?: EntityId,
): Selection {
  switch (selection.kind) {
    case "project":
      return projectSelection;
    case "pieces":
      return selection.ids.length > 0 && selection.ids.every((id) => hasPiece(project, id))
        ? { kind: "pieces", ids: [...selection.ids] }
        : projectSelection;
    case "placed":
      return project.layouts.some(
        (layout) =>
          (layoutId === undefined || layout.id === layoutId) &&
          layout.components.some((piece) => piece.id === selection.id),
      )
        ? selection
        : projectSelection;
    case "zone":
      return project.zoneDefinitions.some((zone) => zone.id === selection.id)
        ? selection
        : projectSelection;
    case "layout":
      return project.layouts.some((layout) => layout.id === selection.id)
        ? selection
        : projectSelection;
    case "cardFace":
      return (project.cardLayouts ?? []).some((face) => face.id === selection.id)
        ? selection
        : projectSelection;
    case "region": {
      const face = (project.cardLayouts ?? []).find(
        (candidate) => candidate.id === selection.faceId,
      );
      return face?.regions.some((region) => region.id === selection.id) === true
        ? selection
        : projectSelection;
    }
  }
}

/** Shift selection adds piece definitions and toggles an already selected one. */
export function toggle(current: Selection, next: Selection): Selection {
  if (sameSelection(current, next)) return projectSelection;
  if (next.kind === "pieces" && next.ids.length === 1 && current.kind === "pieces") {
    const id = next.ids[0]!;
    if (current.ids.includes(id)) {
      const ids = current.ids.filter((candidate) => candidate !== id);
      return ids.length === 0 ? projectSelection : { kind: "pieces", ids };
    }
    return { kind: "pieces", ids: [...current.ids, id] };
  }
  if (current.kind === "pieces" && next.kind === "pieces") {
    return { kind: "pieces", ids: [...new Set([...current.ids, ...next.ids])] };
  }
  return next;
}
