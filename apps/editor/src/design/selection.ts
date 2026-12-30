import type { EntityId, Project } from "@web-bg/engine";

/** One selection is shared by the tree, the work area and the inspector. */
export type Selection =
  | { kind: "project" }
  | { kind: "pieces"; ids: EntityId[] }
  | { kind: "placed"; id: EntityId }
  | { kind: "zone"; id: EntityId; zones?: EntityId[] }
  | { kind: "layout"; id: EntityId }
  | { kind: "sheet"; id: EntityId }
  | { kind: "sheetRow"; sheetId: EntityId; rowId: EntityId }
  | { kind: "cardFace"; id: EntityId }
  | { kind: "region"; faceId: EntityId; id: EntityId };

export const projectSelection: Selection = { kind: "project" };

/** The primary zone keeps the inspector anchored; zones holds the whole canvas selection. */
export function selectedZoneIds(selection: Selection): EntityId[] {
  return selection.kind === "zone" ? (selection.zones ?? [selection.id]) : [];
}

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
    case "sheetRow":
      return (
        right.kind === "sheetRow" && left.sheetId === right.sheetId && left.rowId === right.rowId
      );
    case "zone": {
      if (right.kind !== "zone" || left.id !== right.id) return false;
      const leftIds = selectedZoneIds(left);
      const rightIds = selectedZoneIds(right);
      const rightSet = new Set(rightIds);
      return (
        leftIds.length === rightIds.length &&
        new Set(leftIds).size === rightSet.size &&
        leftIds.every((id) => rightSet.has(id))
      );
    }
    default:
      return right.kind === left.kind && left.id === right.id;
  }
}

/** A tree row is selected when its zone belongs to a multi-zone selection. */
export function selectionIncludes(selection: Selection, target: Selection): boolean {
  if (selection.kind === "sheetRow" && target.kind === "sheet") {
    return selection.sheetId === target.id;
  }
  if (selection.kind === "zone" && target.kind === "zone") {
    return selectedZoneIds(selection).includes(target.id);
  }
  return sameSelection(selection, target);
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
    case "zone": {
      const ids = selectedZoneIds(selection);
      const valid =
        ids.length > 0 &&
        ids.includes(selection.id) &&
        ids.every((id) => project.zoneDefinitions.some((zone) => zone.id === id));
      if (!valid) return projectSelection;
      return selection.zones === undefined ? selection : { ...selection, zones: [...ids] };
    }
    case "layout":
      return project.layouts.some((layout) => layout.id === selection.id)
        ? selection
        : projectSelection;
    case "sheet":
      return (project.sheets ?? []).some((sheet) => sheet.id === selection.id)
        ? selection
        : projectSelection;
    case "sheetRow": {
      const sheet = (project.sheets ?? []).find((candidate) => candidate.id === selection.sheetId);
      if (sheet === undefined) return projectSelection;
      return sheet.rows.some((row) => row.id === selection.rowId)
        ? selection
        : { kind: "sheet", id: sheet.id };
    }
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

/** Choose the next row after a deletion, or the sheet when no row remains. */
export function selectionAfterDelete(project: Project, selection: Selection): Selection {
  if (selection.kind !== "sheetRow") return projectSelection;
  const sheet = (project.sheets ?? []).find((candidate) => candidate.id === selection.sheetId);
  if (sheet === undefined) return projectSelection;
  const index = sheet.rows.findIndex((row) => row.id === selection.rowId);
  const remaining = sheet.rows.filter((row) => row.id !== selection.rowId);
  const next = remaining[Math.min(Math.max(0, index), remaining.length - 1)];
  return next === undefined
    ? { kind: "sheet", id: sheet.id }
    : { kind: "sheetRow", sheetId: sheet.id, rowId: next.id };
}

/** Shift selection adds piece definitions and toggles an already selected one. */
export function toggle(current: Selection, next: Selection): Selection {
  if (sameSelection(current, next)) return projectSelection;
  if (current.kind === "zone" && next.kind === "zone") {
    const currentIds = selectedZoneIds(current);
    if (currentIds.includes(next.id)) {
      const ids = currentIds.filter((id) => id !== next.id);
      if (ids.length === 0) return projectSelection;
      if (ids.length === 1) return { kind: "zone", id: ids[0]! };
      const id = ids.includes(current.id) ? current.id : ids[0]!;
      return { kind: "zone", id, zones: ids };
    }
    return {
      kind: "zone",
      id: current.id,
      zones: [...new Set([...currentIds, next.id])],
    };
  }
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
