import type { ComponentType, EntityId, Project, Seat } from "@web-bg/engine";

import { EditError } from "../edit.js";
import {
  deleteCardFace,
  deleteLayout,
  deletePiece,
  deleteRegion,
  deleteSheet,
  deleteSheetRow,
  deleteZone,
  duplicateLayout,
  duplicateSheet,
  duplicatePiece,
  duplicateZone,
  newId,
  placePiece,
  removeFromTable,
  updatePiece,
  updateSheet,
  setZoneHost,
  usedBy,
  layoutHasZone,
} from "../edits/index.js";
import { regionLabel } from "../cardFace/labels.js";
import type { Selection } from "../selection.js";
import { projectSelection, selectedZoneIds } from "../selection.js";

export type TreeKind = "piece" | "zone" | "layout" | "sheet" | "cardFace";

const pieceLabels: Record<ComponentType, string> = {
  card: "Card",
  token: "Token",
  die: "Die",
  board: "Board",
};

/** A display name never falls back to a stable identity. */
export function pieceDisplayName(project: Project, id: EntityId): string {
  const piece = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (piece === undefined) return "Piece";
  if (piece.name !== undefined && piece.name.trim() !== "") return piece.name;
  const siblings = project.componentDefinitions.filter(
    (candidate) => candidate.type === piece.type,
  );
  const index = siblings.findIndex((candidate) => candidate.id === id);
  return siblings.length > 1 && index >= 0
    ? `${pieceLabels[piece.type]} ${index + 1}`
    : pieceLabels[piece.type];
}

export function zoneDisplayName(project: Project, id: EntityId): string {
  const zone = project.zoneDefinitions.find((candidate) => candidate.id === id);
  if (zone === undefined) return "Zone";
  if (zone.name.trim() !== "") return zone.name;
  const labels = {
    stack: "Pile",
    pool: "Group",
    grid: "Grid",
    row: "Row",
    track: "Track",
    hand: "Hand",
  };
  const siblings = project.zoneDefinitions.filter((candidate) => candidate.type === zone.type);
  const index = siblings.findIndex((candidate) => candidate.id === id);
  return siblings.length > 1 && index >= 0
    ? `${labels[zone.type]} ${index + 1}`
    : labels[zone.type];
}

function pieceName(project: Project, id: EntityId): string {
  return pieceDisplayName(project, id);
}

function uniqueName(base: string, names: readonly string[]): string {
  if (!names.includes(base)) return base;
  let suffix = 2;
  while (names.includes(`${base} ${suffix}`)) suffix += 1;
  return `${base} ${suffix}`;
}

export function defaultPieceName(project: Project, type: ComponentType): string {
  const labels: Record<ComponentType, string> = {
    card: "Card",
    token: "Token",
    die: "Die",
    board: "Board",
  };
  const base = labels[type];
  const count = project.componentDefinitions.filter((piece) => piece.type === type).length;
  return uniqueName(
    count === 0 ? base : `${base} ${count + 1}`,
    project.componentDefinitions.map((piece) => piece.name ?? piece.type),
  );
}

export function defaultZoneName(project: Project): string {
  return uniqueName(
    `Zone ${project.zoneDefinitions.length + 1}`,
    project.zoneDefinitions.map((zone) => zone.name),
  );
}

export function defaultLayoutName(project: Project): string {
  return uniqueName(
    `Layout ${project.layouts.length + 1}`,
    project.layouts.map((layout) => layout.name),
  );
}

export function defaultCardFaceName(project: Project): string {
  return uniqueName(
    `Card face ${(project.cardLayouts ?? []).length + 1}`,
    (project.cardLayouts ?? []).map((face) => face.name),
  );
}

export function defaultSheetName(project: Project): string {
  return uniqueName(
    `Score sheet ${(project.sheets ?? []).length + 1}`,
    (project.sheets ?? []).map((sheet) => sheet.name),
  );
}

export function selectionName(project: Project, selection: Selection): string {
  switch (selection.kind) {
    case "project":
      return project.name;
    case "pieces":
      return selection.ids.length === 1
        ? pieceName(project, selection.ids[0]!)
        : `${selection.ids.length} pieces`;
    case "placed": {
      for (const layout of project.layouts) {
        const placed = layout.components.find((piece) => piece.id === selection.id);
        if (placed !== undefined) return pieceName(project, placed.definitionId);
      }
      return "Placed piece";
    }
    case "zone": {
      const ids = selectedZoneIds(selection);
      return ids.length > 1 ? `${ids.length} zones` : zoneDisplayName(project, selection.id);
    }
    case "layout": {
      const layout = project.layouts.find((candidate) => candidate.id === selection.id);
      if (layout === undefined) return "Table layout";
      if (layout.name.trim() !== "") return layout.name;
      const index = project.layouts.findIndex((candidate) => candidate.id === layout.id);
      return `Layout ${index + 1}`;
    }
    case "sheet": {
      const sheet = (project.sheets ?? []).find((candidate) => candidate.id === selection.id);
      return sheet === undefined ? "Score sheet" : sheet.name;
    }
    case "sheetRow": {
      const sheet = (project.sheets ?? []).find((candidate) => candidate.id === selection.sheetId);
      return sheet?.name ?? "Score sheet";
    }
    case "cardFace": {
      const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === selection.id);
      if (face === undefined) return "Card face";
      if (face.name.trim() !== "") return face.name;
      const index = (project.cardLayouts ?? []).findIndex((candidate) => candidate.id === face.id);
      return `Card face ${index + 1}`;
    }
    case "region": {
      const face = (project.cardLayouts ?? []).find(
        (candidate) => candidate.id === selection.faceId,
      );
      const region = face?.regions.find((candidate) => candidate.id === selection.id);
      return region === undefined ? "Region" : regionLabel(project, region);
    }
  }
}

export function selectionUsedBy(project: Project, selection: Selection): string[] {
  if (selection.kind === "pieces") {
    return [...new Set(selection.ids.flatMap((id) => usedBy(project, "piece", id)))].sort();
  }
  if (selection.kind === "zone") {
    const ids = selectedZoneIds(selection);
    const layouts = project.layouts.filter((layout) =>
      ids.some((id) => layoutHasZone(layout, id)),
    );
    if (layouts.length > 1) return layouts.map((layout) => layout.name);
    return [
      ...new Set(ids.flatMap((id) => usedBy(project, "zone", id))),
    ].sort();
  }
  if (selection.kind === "cardFace") return usedBy(project, "cardFace", selection.id);
  if (selection.kind === "sheet" || selection.kind === "sheetRow") return [];
  return [];
}

function duplicateFace(project: Project, faceId: EntityId): { project: Project; id: string } {
  const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === faceId);
  if (face === undefined) throw new EditError("Choose a card face to duplicate.");
  const id = newId(project, `${face.name} copy`);
  let next: Project = {
    ...project,
    cardLayouts: [
      ...(project.cardLayouts ?? []),
      { ...structuredClone(face), id, name: `${face.name} copy`, regions: [] },
    ],
  };
  for (const region of face.regions) {
    const regionId = newId(next, `${region.id} copy`);
    next = {
      ...next,
      cardLayouts: (next.cardLayouts ?? []).map((candidate) =>
        candidate.id === id
          ? { ...candidate, regions: [...candidate.regions, { ...region, id: regionId }] }
          : candidate,
      ),
    };
  }
  return { project: next, id };
}

function duplicateRegion(project: Project, selection: Extract<Selection, { kind: "region" }>) {
  const face = (project.cardLayouts ?? []).find((candidate) => candidate.id === selection.faceId);
  const region = face?.regions.find((candidate) => candidate.id === selection.id);
  if (face === undefined || region === undefined) {
    throw new EditError("Choose a region to duplicate.");
  }
  const id = newId(project, `${region.id} copy`);
  const duplicate = { ...structuredClone(region), id };
  return {
    project: {
      ...project,
      cardLayouts: (project.cardLayouts ?? []).map((candidate) =>
        candidate.id === face.id
          ? { ...candidate, regions: [...candidate.regions, duplicate] }
          : candidate,
      ),
    },
    selection: { kind: "region", faceId: face.id, id } as Selection,
  };
}

/** Duplicate the selected thing and return the selection of its copy. */
export function duplicateSelection(
  project: Project,
  selection: Selection,
  layoutId: EntityId,
): { project: Project; selection: Selection } {
  switch (selection.kind) {
    case "project":
      return { project, selection: projectSelection };
    case "pieces": {
      let next = project;
      const ids: string[] = [];
      for (const id of selection.ids) {
        next = duplicatePiece(next, id);
        ids.push(next.componentDefinitions.at(-1)!.id);
      }
      return { project: next, selection: { kind: "pieces", ids } };
    }
    case "placed": {
      const layout = project.layouts.find((candidate) => candidate.id === layoutId);
      const current = layout?.components.find((piece) => piece.id === selection.id);
      if (layout === undefined || current === undefined) {
        throw new EditError("Choose a placed piece to duplicate.");
      }
      const updated = placePiece(
        layout,
        current.definitionId,
        current.zoneId,
        current.cell,
        current.owner,
      );
      const added = updated.components.at(-1)!;
      return {
        project: {
          ...project,
          layouts: project.layouts.map((candidate) =>
            candidate.id === layout.id ? updated : candidate,
          ),
        },
        selection: { kind: "placed", id: added.id },
      };
    }
    case "zone": {
      const ids = selectedZoneIds(selection);
      let next = project;
      const copies: EntityId[] = [];
      for (const id of ids) {
        next = duplicateZone(next, id);
        copies.push(next.zoneDefinitions.at(-1)!.id);
      }
      return {
        project: next,
        selection:
          copies.length === 1
            ? { kind: "zone", id: copies[0]! }
            : { kind: "zone", id: copies[0]!, zones: copies },
      };
    }
    case "layout": {
      const next = duplicateLayout(project, selection.id);
      return { project: next, selection: { kind: "layout", id: next.layouts.at(-1)!.id } };
    }
    case "sheet": {
      const next = duplicateSheet(project, selection.id);
      return { project: next, selection: { kind: "sheet", id: next.sheets!.at(-1)!.id } };
    }
    case "sheetRow": {
      const sheet = project.sheets?.find((candidate) => candidate.id === selection.sheetId);
      const row = sheet?.rows.find((candidate) => candidate.id === selection.rowId);
      if (sheet === undefined || row === undefined) throw new EditError("Choose a sheet row.");
      const copy = { ...structuredClone(row), id: newId(project, `${row.id}-copy`) };
      const index = sheet.rows.findIndex((candidate) => candidate.id === row.id);
      const next = updateSheet(project, sheet.id, {
        rows: [...sheet.rows.slice(0, index + 1), copy, ...sheet.rows.slice(index + 1)],
      });
      return { project: next, selection: { kind: "sheetRow", sheetId: sheet.id, rowId: copy.id } };
    }
    case "cardFace": {
      const duplicated = duplicateFace(project, selection.id);
      return { project: duplicated.project, selection: { kind: "cardFace", id: duplicated.id } };
    }
    case "region":
      return duplicateRegion(project, selection);
  }
}

/** Delete a selection after the tree has asked for confirmation. */
export function deleteSelection(
  project: Project,
  selection: Selection,
  layoutId: EntityId,
  seats: readonly Seat[] = [],
): Project {
  switch (selection.kind) {
    case "project":
      return project;
    case "pieces":
      return selection.ids.reduce((next, id) => deletePiece(next, id), project);
    case "placed": {
      let next = project;
      const hosted = project.zoneDefinitions.filter(
        (zone) => zone.host.kind !== "table" && zone.host.componentId === selection.id,
      );
      for (const zone of hosted) next = setZoneHost(next, layoutId, seats, zone.id, null);
      return removeFromTable(next, layoutId, selection.id);
    }
    case "zone":
      return selectedZoneIds(selection).reduce((next, id) => deleteZone(next, id), project);
    case "layout":
      return deleteLayout(project, selection.id);
    case "sheet":
      return deleteSheet(project, selection.id);
    case "sheetRow":
      return deleteSheetRow(project, selection.sheetId, selection.rowId);
    case "cardFace":
      return deleteCardFace(project, selection.id);
    case "region":
      return deleteRegion(project, selection.faceId, selection.id);
  }
}

/** Rename one definition without exposing its stable identity. */
export function renameSelection(project: Project, selection: Selection, name: string): Project {
  if (name.trim().length === 0) throw new EditError("The name cannot be empty.");
  switch (selection.kind) {
    case "project":
      return { ...project, name };
    case "pieces":
      if (selection.ids.length !== 1) throw new EditError("Select one piece to rename.");
      return updatePiece(project, selection.ids[0]!, { name });
    case "zone": {
      if (selectedZoneIds(selection).length !== 1) {
        throw new EditError("Select one zone to rename.");
      }
      return {
        ...project,
        zoneDefinitions: project.zoneDefinitions.map((zone) =>
          zone.id === selection.id ? { ...zone, name } : zone,
        ),
      };
    }
    case "layout":
      return {
        ...project,
        layouts: project.layouts.map((layout) =>
          layout.id === selection.id ? { ...layout, name } : layout,
        ),
      };
    case "sheet":
      return updateSheet(project, selection.id, { name });
    case "sheetRow":
      return updateSheet(project, selection.sheetId, { name });
    case "cardFace":
      return {
        ...project,
        cardLayouts: (project.cardLayouts ?? []).map((face) =>
          face.id === selection.id ? { ...face, name } : face,
        ),
      };
    case "region":
      throw new EditError("Regions do not have names.");
    case "placed":
      throw new EditError("Choose the piece definition to rename.");
  }
}
