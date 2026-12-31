import type {
  EntityId,
  GameState,
  OtherPlace,
  Point,
  Project,
  RectangleZoneShape,
  Size,
  ZoneShape,
} from "@web-bg/engine";

import { bounds } from "../../table/geometry.js";
import type { Box, SheetLayout, TableLayout, ZoneLayout } from "../../table/layout.js";
import { movePoint, moveShape, resizeShape, snap, snapPoint, snapResize } from "./geometry.js";
import type { ResizeHandle, SnapGuides, SnapTarget } from "./geometry.js";
import { shapePointToTable, shapeToTable, tableToShape, zoneShapeSpace } from "./coordinates.js";

export interface ShapeChange {
  zoneId: EntityId;
  shape: ZoneShape;
  otherPlace?: { index: number; rectangle: OtherPlace };
}

export interface DraftResult {
  changes: ShapeChange[];
  guides: SnapGuides;
}

export interface DraftOptions {
  step: Size;
  /** Screen pixels per table millimetre, used for the six-pixel threshold. */
  scale: number;
  snap?: boolean;
}

const NO_GUIDES: SnapGuides = { vertical: [], horizontal: [] };

function requiredZone(layout: TableLayout, zoneId: EntityId): ZoneLayout {
  const zone = layout.zones.find((candidate) => candidate.definition.id === zoneId);
  if (zone === undefined) throw new Error(`Missing zone definition "${zoneId}".`);
  return zone;
}

function requiredSheet(layout: TableLayout, sheetId: EntityId): SheetLayout {
  const sheet = layout.sheets.find((candidate) => candidate.id === sheetId);
  if (sheet === undefined) throw new Error(`Missing score sheet "${sheetId}".`);
  return sheet;
}

function tableFor(project: Project): Box {
  return { x: 0, y: 0, width: project.table.width, height: project.table.height };
}

function otherBoxes(layout: TableLayout, excluded: readonly EntityId[]): SnapTarget[] {
  return [
    ...layout.zones
      .filter((zone) => !excluded.includes(zone.definition.id))
      .map((zone) => zone.box),
    ...layout.sheets.filter((sheet) => !excluded.includes(sheet.id)).map((sheet) => sheet.box),
  ];
}

function hostMovesWithSelection(
  project: Project,
  layout: TableLayout,
  zone: ZoneLayout,
  selected: ReadonlySet<EntityId>,
): boolean {
  if (zone.definition.host.kind === "table") return false;
  const hostId = zone.definition.host.componentId;
  const visibleHost = layout.zones
    .flatMap((candidate) => candidate.pieces)
    .find((piece) => piece.componentId === hostId);
  if (visibleHost !== undefined) {
    const hostZone = layout.zones.find((candidate) => candidate.zoneId === visibleHost.zoneId);
    return hostZone !== undefined && selected.has(hostZone.definition.id);
  }
  const candidates = new Set<EntityId>();
  for (const candidateLayout of project.layouts) {
    const host = candidateLayout.components.find((piece) => piece.id === hostId);
    const hostZone = candidateLayout.zones.find((candidate) => candidate.id === host?.zoneId);
    if (hostZone !== undefined) candidates.add(hostZone.definitionId);
  }
  return candidates.size === 1 && selected.has([...candidates][0]!);
}

function outerBox(boxes: readonly Box[]): Box {
  if (boxes.length === 0) throw new Error("Choose at least one zone.");
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Apply already computed shapes without validating or committing the draft. */
export function applyShapeChanges(project: Project, changes: readonly ShapeChange[]): Project {
  const byId = new Map(changes.map((change) => [change.zoneId, change.shape]));
  return {
    ...project,
    zoneDefinitions: project.zoneDefinitions.map((zone) => {
      let next = zone;
      for (const change of changes) {
        if (change.zoneId !== zone.id) continue;
        if (change.otherPlace === undefined) {
          next = { ...next, shape: change.shape };
          continue;
        }
        const places = [...(next.otherPlaces ?? [])];
        places[change.otherPlace.index] = change.otherPlace.rectangle;
        next = { ...next, otherPlaces: places };
      }
      return next;
    }),
    ...(project.sheets === undefined
      ? {}
      : {
          sheets: project.sheets.map((sheet) => {
            const shape = byId.get(sheet.id);
            return shape === undefined || shape.kind !== "rectangle" ? sheet : { ...sheet, shape };
          }),
        }),
  };
}

/** Move a group in table coordinates, then convert each shape back to its own space. */
export function moveZones(
  project: Project,
  layout: TableLayout,
  zoneIds: readonly EntityId[],
  delta: Point,
  options: DraftOptions,
): DraftResult {
  const zones = zoneIds.map((id) => requiredZone(layout, id));
  const outer = outerBox(zones.map((zone) => zone.box));
  let movement = delta;
  let guides: SnapGuides = { vertical: [], horizontal: [] };
  if (options.snap !== false) {
    const draftOuter = moveShape({ kind: "rectangle", ...outer }, delta);
    const result = snap(
      draftOuter,
      otherBoxes(layout, zoneIds),
      tableFor(project),
      options.step,
      options.scale,
    );
    const snapped = bounds(result.shape);
    movement = { x: snapped.x - outer.x, y: snapped.y - outer.y };
    guides = result.guides;
  } else if (options.snap === false) {
    guides = { ...NO_GUIDES };
  }
  const selected = new Set(zoneIds);
  const changes = zones.flatMap((zone) => {
    if (hostMovesWithSelection(project, layout, zone, selected)) return [];
    const space = zoneShapeSpace(zone);
    if (space === null) return [];
    const tableShape = shapeToTable(zone.definition.shape, space);
    return [
      {
        zoneId: zone.definition.id,
        shape: tableToShape(moveShape(tableShape, movement), space),
      },
    ];
  });
  return { changes, guides };
}

/** Move score-sheet rectangles in table coordinates. */
export function moveSheets(
  project: Project,
  layout: TableLayout,
  sheetIds: readonly EntityId[],
  delta: Point,
  options: DraftOptions,
): DraftResult {
  const sheets = sheetIds.map((id) => requiredSheet(layout, id));
  const outer = outerBox(sheets.map((sheet) => sheet.box));
  let movement = delta;
  let guides: SnapGuides = { vertical: [], horizontal: [] };
  if (options.snap !== false) {
    const result = snap(
      moveShape({ kind: "rectangle", ...outer }, delta),
      otherBoxes(layout, sheetIds),
      tableFor(project),
      options.step,
      options.scale,
    );
    const snapped = bounds(result.shape);
    movement = { x: snapped.x - outer.x, y: snapped.y - outer.y };
    guides = result.guides;
  }
  return {
    changes: sheets.map((sheet) => ({
      zoneId: sheet.id,
      shape: moveShape({ kind: "rectangle", ...sheet.box }, movement),
    })),
    guides,
  };
}

/** Resize one score sheet while keeping its opposite edges fixed. */
export function resizeSheet(
  project: Project,
  layout: TableLayout,
  sheetId: EntityId,
  handle: ResizeHandle,
  delta: Point,
  options: DraftOptions,
): DraftResult {
  const sheet = requiredSheet(layout, sheetId);
  let next = { kind: "rectangle" as const, ...sheet.box };
  let guides: SnapGuides = { vertical: [], horizontal: [] };
  if (options.snap !== false) {
    const result = snapResize(
      next,
      handle,
      delta,
      otherBoxes(layout, [sheetId]),
      tableFor(project),
      options.step,
      options.scale,
    );
    next = result.shape as typeof next;
    guides = result.guides;
  } else {
    next = resizeShape(next, handle, delta) as typeof next;
  }
  return { changes: [{ zoneId: sheetId, shape: next }], guides };
}

/** Resize one zone while keeping its opposite edges fixed in table coordinates. */
export function resizeZone(
  project: Project,
  layout: TableLayout,
  zoneId: EntityId,
  handle: ResizeHandle,
  delta: Point,
  options: DraftOptions,
): DraftResult {
  const zone = requiredZone(layout, zoneId);
  const space = zoneShapeSpace(zone);
  if (space === null) return { changes: [], guides: { ...NO_GUIDES } };
  const tableShape = shapeToTable(zone.definition.shape, space);
  let next = tableShape;
  let guides: SnapGuides = { vertical: [], horizontal: [] };
  if (options.snap === false) {
    next = resizeShape(tableShape, handle, delta);
  } else {
    const result = snapResize(
      tableShape,
      handle,
      delta,
      otherBoxes(layout, [zoneId]),
      tableFor(project),
      options.step,
      options.scale,
    );
    next = result.shape;
    guides = result.guides;
  }
  return {
    changes: [{ zoneId, shape: tableToShape(next, space) }],
    guides,
  };
}

function otherPlaceRectangle(zone: ZoneLayout): { index: number; place: OtherPlace } | null {
  const index = zone.ghost?.index;
  const place = index === undefined ? undefined : zone.definition.otherPlaces?.[index];
  return index === undefined || place === undefined ? null : { index, place };
}

function otherPlaceChange(
  zone: ZoneLayout,
  shape: RectangleZoneShape,
  index: number,
): ShapeChange {
  return {
    zoneId: zone.definition.id,
    shape: zone.definition.shape,
    otherPlace: {
      index,
      rectangle: { x: shape.x, y: shape.y, width: shape.width, height: shape.height },
    },
  };
}

/** Move one ghost rectangle without changing the zone's own shape. */
export function moveOtherPlace(
  project: Project,
  layout: TableLayout,
  zone: ZoneLayout,
  delta: Point,
  options: DraftOptions,
): DraftResult {
  const current = otherPlaceRectangle(zone);
  if (current === null) return { changes: [], guides: { ...NO_GUIDES } };
  const tableShape: RectangleZoneShape = { kind: "rectangle", ...current.place };
  let movement = delta;
  let guides: SnapGuides = { vertical: [], horizontal: [] };
  if (options.snap !== false) {
    const result = snap(
      moveShape(tableShape, delta),
      otherBoxes(layout, [zone.definition.id]),
      tableFor(project),
      options.step,
      options.scale,
    );
    const snapped = bounds(result.shape);
    movement = { x: snapped.x - current.place.x, y: snapped.y - current.place.y };
    guides = result.guides;
  }
  const next = moveShape(tableShape, movement) as RectangleZoneShape;
  return {
    changes: [otherPlaceChange(zone, next, current.index)],
    guides,
  };
}

/** Resize one ghost rectangle while keeping its opposite edges fixed. */
export function resizeOtherPlace(
  project: Project,
  layout: TableLayout,
  zone: ZoneLayout,
  handle: ResizeHandle,
  delta: Point,
  options: DraftOptions,
): DraftResult {
  const current = otherPlaceRectangle(zone);
  if (current === null) return { changes: [], guides: { ...NO_GUIDES } };
  const tableShape: RectangleZoneShape = { kind: "rectangle", ...current.place };
  let next = tableShape;
  let guides: SnapGuides = { vertical: [], horizontal: [] };
  if (options.snap === false) {
    next = resizeShape(tableShape, handle, delta) as RectangleZoneShape;
  } else {
    const result = snapResize(
      tableShape,
      handle,
      delta,
      otherBoxes(layout, [zone.definition.id]),
      tableFor(project),
      options.step,
      options.scale,
    );
    next = result.shape as RectangleZoneShape;
    guides = result.guides;
  }
  return {
    changes: [otherPlaceChange(zone, next, current.index)],
    guides,
  };
}

/** Move one polygon vertex, leaving every other vertex untouched. */
export function moveZonePoint(
  project: Project,
  layout: TableLayout,
  zoneId: EntityId,
  index: number,
  delta: Point,
  options: DraftOptions,
): DraftResult {
  const zone = requiredZone(layout, zoneId);
  if (zone.definition.shape.kind !== "polygon") {
    throw new Error("Only a free shape has movable points.");
  }
  const points = zone.definition.shape.points;
  if (!Number.isInteger(index) || index < 0 || index >= points.length) {
    throw new RangeError("The point index is outside the free shape.");
  }
  const space = zoneShapeSpace(zone);
  if (space === null) return { changes: [], guides: { ...NO_GUIDES } };
  const tableShape = shapeToTable(zone.definition.shape, space);
  if (tableShape.kind !== "polygon") throw new Error("Expected a polygon.");
  const original = shapePointToTable(points[index]!, space);
  let point = movePoint(original, delta);
  let guides: SnapGuides = { vertical: [], horizontal: [] };
  if (options.snap !== false) {
    const result = snapPoint(
      point,
      otherBoxes(layout, [zoneId]),
      tableFor(project),
      options.step,
      options.scale,
    );
    point = result.point;
    guides = result.guides;
  }
  const nextPoints = tableShape.points.map((candidate, candidateIndex) =>
    candidateIndex === index ? point : candidate,
  );
  return {
    changes: [
      {
        zoneId,
        shape: tableToShape({ kind: "polygon", points: nextPoints }, space),
      },
    ],
    guides,
  };
}

/** The automatic step follows the same footprint convention as the old table editor. */
export function gridStepForZone(state: GameState, zone: ZoneLayout): Size {
  const explicit = state.project.table.snapGrid;
  if (explicit !== null) return { ...explicit };
  const definition = zone.definition;
  if (definition.grid !== undefined) {
    return {
      width: zone.box.width / definition.grid.columns,
      height: zone.box.height / definition.grid.rows,
    };
  }
  if (zone.pieces.length > 0) {
    return {
      width: Math.max(1, ...zone.pieces.map((piece) => piece.box.width)),
      height: Math.max(1, ...zone.pieces.map((piece) => piece.box.height)),
    };
  }
  const space = zoneShapeSpace(zone);
  if (space === null) return { width: 1, height: 1 };
  const sizes = state.project.componentDefinitions.map((piece) => piece.size);
  return {
    width: Math.max(1, ...sizes.map((size) => size.width * space.scale.x)),
    height: Math.max(1, ...sizes.map((size) => size.height * space.scale.y)),
  };
}
