import { useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import { viewFor } from "@web-bg/engine";
import type { CellAddress, EntityId, GameState, Point, SeatId, ZoneShape } from "@web-bg/engine";
import { componentName } from "./playMoves.js";
import { setFont } from "./table/draw/primitives.js";
import { useFontsReady } from "./table/stage/useFontsReady.js";
import { tablePalette } from "./theme/palette.js";
import type { TablePalette } from "./theme/palette.js";
import type { Scheme } from "./theme/tokens.js";
import {
  cellFrame,
  componentFrame,
  drawnComponentIds,
  gridCellAt,
  hitTest,
  tableScale,
  zoneDepth,
  zoneFrame,
  zonePolygon,
  zoomViewport,
  type Frame,
  type Viewport,
} from "./tableGeometry.js";
import { COMPONENT_MIME, readComponentDrag } from "./dragTypes.js";
import {
  isResizeHandle,
  moveZoneShape,
  resizeZoneShape,
  snapSizeForZone,
  zoneResizeHandle,
} from "./zoneGeometry.js";

const DEFAULT_VIEWPORT: Viewport = { width: 1200, height: 800 };

interface Transform { zoom: number; offsetX: number; offsetY: number }
interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  moved: boolean;
  mode: "pan" | "component" | "zone-move" | "zone-resize";
  componentId?: EntityId;
  zoneId?: EntityId;
  originalShape?: ZoneShape;
}

export interface DragGhost {
  componentId: EntityId;
  point: Point;
}

export interface LegalCell {
  zoneId: EntityId;
  cell: CellAddress;
}

export interface ZoneDraft {
  zoneId: EntityId;
  shape: ZoneShape;
}
export type ZoneDraw = ZoneDraft;

function cloneZoneShape(shape: ZoneShape): ZoneShape {
  return structuredClone(shape);
}

export function zoneDraftState(state: GameState, draft: ZoneDraft): GameState {
  const zones = state.zones.filter((zone) => zone.id === draft.zoneId);
  if (zones.length !== 1) throw new Error(`Zone "${draft.zoneId}" must match exactly one zone instance.`);
  const selectedId = zones[0]!.definitionId;
  const definitions = state.project.zoneDefinitions.filter((definition) => definition.id === selectedId);
  if (definitions.length !== 1) throw new Error(`Zone definition "${selectedId}" must match exactly one record.`);
  return {
    ...state,
    project: {
      ...state.project,
      zoneDefinitions: state.project.zoneDefinitions.map((definition) => definition.id === selectedId
        ? { ...definition, shape: cloneZoneShape(draft.shape) }
        : definition),
    },
  };
}

export function zonePointInHostSpace(
  state: GameState,
  zoneId: EntityId,
  viewport: Viewport,
  point: Point,
  player?: SeatId,
): Point {
  const zone = state.zones.find((candidate) => candidate.id === zoneId);
  const definition = state.project.zoneDefinitions.find((candidate) => candidate.id === zone?.definitionId);
  if (zone === undefined || definition === undefined) throw new Error(`Missing zone "${zoneId}".`);
  const hostId = definition.host.kind === "table" ? null : definition.host.componentId;
  const host = hostId === null ? undefined : state.components.find((candidate) => candidate.id === hostId);
  if (hostId !== null && host === undefined) throw new Error(`Missing host component for zone "${zoneId}".`);
  const origin = host === undefined
    ? { x: viewport.offsetX ?? 0, y: viewport.offsetY ?? 0 }
    : componentFrame(state, host.id, viewport, player);
  const scale = tableScale(state, viewport);
  return { x: (point.x - origin.x) / scale, y: (point.y - origin.y) / scale };
}

export function computeZoneDraft(
  state: GameState,
  mode: "zone-move" | "zone-resize",
  zoneId: EntityId,
  originalShape: ZoneShape,
  point: Point,
  delta: Point,
  viewport: Viewport,
  onError: (message: string) => void,
  player?: SeatId,
): ZoneDraft | undefined {
  try {
    const snap = snapSizeForZone(state, zoneId);
    const scale = tableScale(state, viewport);
    const shape = mode === "zone-move"
      ? moveZoneShape(originalShape, { x: delta.x / scale, y: delta.y / scale }, snap)
      : resizeZoneShape(originalShape, zonePointInHostSpace(state, zoneId, viewport, point, player), snap);
    return { zoneId, shape };
  } catch (cause) {
    onError(cause instanceof Error ? cause.message : String(cause));
    return undefined;
  }
}

function transformFromViewport(viewport: Viewport): Transform {
  return { zoom: viewport.zoom ?? 1, offsetX: viewport.offsetX ?? 0, offsetY: viewport.offsetY ?? 0 };
}

export function canvasPoint(
  rect: { left: number; top: number },
  clientX: number,
  clientY: number,
): Point {
  if (![rect.left, rect.top, clientX, clientY].every(Number.isFinite))
    throw new RangeError("Canvas rectangle and client coordinates must be finite numbers.");
  const point = { x: clientX - rect.left, y: clientY - rect.top };
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y))
    throw new RangeError("Canvas point must be finite.");
  return point;
}

export function panViewport(viewport: Viewport, dx: number, dy: number): Viewport {
  const offsetX = viewport.offsetX ?? 0, offsetY = viewport.offsetY ?? 0;
  if (![viewport.width, viewport.height, viewport.zoom ?? 1, offsetX, offsetY, dx, dy].every(Number.isFinite))
    throw new RangeError("Pan deltas and viewport values must be finite numbers.");
  const nextOffsetX = offsetX + dx, nextOffsetY = offsetY + dy;
  if (!Number.isFinite(nextOffsetX) || !Number.isFinite(nextOffsetY))
    throw new RangeError("Pan transform must produce finite coordinates.");
  return { ...viewport, offsetX: nextOffsetX, offsetY: nextOffsetY };
}

export function hitTestVisible(
  state: GameState,
  viewport: Viewport,
  point: Point,
  player?: SeatId,
  seeEverything = true,
): { componentId: EntityId | null; zoneId: EntityId | null } {
  const hit = hitTest(state, viewport, point, player);
  if (seeEverything || player === undefined) return hit;
  const view = viewFor(state, player);
  const hiddenComponent = hit.componentId !== null &&
    !view.components.some((component) => component.id === hit.componentId);
  const hiddenZone = hit.zoneId !== null && !view.zones.some((zone) => zone.id === hit.zoneId);
  return hiddenComponent || hiddenZone ? { componentId: null, zoneId: null } : hit;
}

export function isVisibleResizeHandle(
  state: GameState,
  viewport: Viewport,
  point: Point,
  selectedZoneId: EntityId | undefined,
  player: SeatId | undefined,
  seeEverything: boolean,
  hasGeometryHandler: boolean,
): boolean {
  if (selectedZoneId === undefined || !hasGeometryHandler) return false;
  const hit = hitTestVisible(state, viewport, point, player, seeEverything);
  return hit.zoneId === selectedZoneId && isResizeHandle(state, selectedZoneId, viewport, point, player);
}

export function dropTarget(
  state: GameState,
  viewport: Viewport,
  point: Point,
  player?: SeatId,
  seeEverything = true,
): EntityId | null {
  return hitTestVisible(state, viewport, point, player, seeEverything).zoneId;
}

/** Return the declared grid cell under a canvas point, if the zone has one. */
export function cellAtPoint(
  state: GameState,
  viewport: Viewport,
  zoneId: EntityId,
  point: Point,
  player?: SeatId,
): CellAddress | null {
  const zone = state.zones.find((candidate) => candidate.id === zoneId);
  const definition = state.project.zoneDefinitions.find(
    (candidate) => candidate.id === zone?.definitionId,
  );
  if (zone === undefined || definition?.type !== "grid") return null;
  return gridCellAt(state, zoneId, viewport, point, player);
}

export function componentLabel(state: GameState, componentId: EntityId): string {
  const component = state.components.find((candidate) => candidate.id === componentId);
  if (component === undefined) throw new Error(`Missing component "${componentId}".`);
  const name = componentName(state, componentId);
  if (name === undefined) throw new Error(`Missing component definition "${component.definitionId}".`);
  if (component.state === null) return name;
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component.definitionId,
  );
  const stateName = definition?.states.find((candidate) => candidate.id === component.state)?.name
    ?? component.state;
  return `${name} (${stateName})`;
}

function labelFontSize(viewport: Viewport): number {
  return Math.max(9, 12 * (viewport.zoom ?? 1));
}

function wrappedLines(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    if (word.length === 0) continue;
    const candidate = line.length === 0 ? word : `${line} ${word}`;
    if (context.measureText(candidate).width <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line.length > 0) {
      lines.push(line);
      line = "";
    }
    let fragment = "";
    for (const character of word) {
      if (fragment.length > 0 && context.measureText(fragment + character).width > maxWidth) {
        lines.push(fragment);
        fragment = character;
      } else {
        fragment += character;
      }
    }
    line = fragment;
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

function drawWrappedText(
  context: CanvasRenderingContext2D,
  text: string,
  frame: Frame,
  viewport: Viewport,
  color: string,
): void {
  const fontSize = labelFontSize(viewport);
  context.save();
  try {
    setFont(context, fontSize);
    context.fillStyle = color;
    context.beginPath();
    context.rect(frame.x, frame.y, frame.width, frame.height);
    context.clip();
    const lines = wrappedLines(context, text, Math.max(1, frame.width - 4));
    lines.forEach((line, index) => {
      context.fillText(line, frame.x + 2, frame.y + fontSize + index * fontSize * 1.2);
    });
  } finally {
    context.restore();
  }
}

function drawCount(
  context: CanvasRenderingContext2D,
  frame: Frame,
  count: number,
  viewport: Viewport,
  color: string,
): void {
  const fontSize = labelFontSize(viewport);
  context.save();
  try {
    setFont(context, fontSize);
    context.fillStyle = color;
    context.textAlign = "right";
    context.textBaseline = "top";
    context.fillText(String(count), frame.x + frame.width - 2, frame.y + 2);
  } finally {
    context.restore();
  }
}

function drawBack(context: CanvasRenderingContext2D, frame: Frame, palette: TablePalette): void {
  context.fillStyle = palette.surface2;
  context.fillRect(frame.x, frame.y, frame.width, frame.height);
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  context.strokeRect(frame.x, frame.y, frame.width, frame.height);
}

export function drawTable(
  context: CanvasRenderingContext2D,
  state: GameState,
  viewport: Viewport,
  ghost?: DragGhost,
  selectedZoneId?: EntityId,
  zoneDraft?: ZoneDraw,
  player?: SeatId,
  seeEverything = true,
  legalZoneIds?: readonly EntityId[],
  selectedComponentId?: EntityId,
  legalCells?: readonly LegalCell[],
  scheme: Scheme = "light",
): void {
  if (context === null) throw new Error("A canvas rendering context is required to draw the table.");
  const palette = tablePalette(scheme);
  const drawingState = zoneDraft === undefined ? state : zoneDraftState(state, zoneDraft);
  const view = seeEverything || player === undefined ? null : viewFor(drawingState, player);
  const highlightView = legalZoneIds === undefined && selectedComponentId === undefined && legalCells === undefined
    ? view
    : player === undefined || view !== null ? view : viewFor(drawingState, player);
  const visibleZones = new Set(view?.zones.map((zone) => zone.id));
  const visibleComponents = new Set(view?.components.map((component) => component.id));
  const highlightZones = new Set(highlightView?.zones.map((zone) => zone.id));
  const highlightComponents = new Set(highlightView?.components.map((component) => component.id));
  const legalZones = new Set(legalZoneIds ?? []);
  const legalCellsByZone = new Map<EntityId, CellAddress[]>();
  for (const item of legalCells ?? []) {
    const cells = legalCellsByZone.get(item.zoneId) ?? [];
    cells.push(item.cell);
    legalCellsByZone.set(item.zoneId, cells);
  }

  const scale = tableScale(drawingState, viewport);
  context.clearRect(0, 0, viewport.width, viewport.height);
  context.strokeStyle = palette.zoneLine;
  context.setLineDash([]);
  context.strokeRect(
    viewport.offsetX ?? 0,
    viewport.offsetY ?? 0,
    drawingState.project.table.width * scale,
    drawingState.project.table.height * scale,
  );

  const zones = drawingState.zones
    .filter((zone) => player === undefined || zone.seatId === null || zone.seatId === player)
    .map((zone, index) => ({ zone, index, depth: zoneDepth(drawingState, zone.id) }))
    .sort((a, b) => a.depth - b.depth || a.index - b.index);

  for (const { zone } of zones) {
    const definition = drawingState.project.zoneDefinitions.find((candidate) => candidate.id === zone.definitionId)!;
    const hidden = view !== null && !visibleZones.has(zone.id);
    const zoneLegalCells = legalCellsByZone.get(zone.id) ?? [];
    const canHighlight = !hidden && (player === undefined || highlightZones.has(zone.id)) &&
      definition.visibility !== "hidden-from-all";
    const legal = canHighlight && legalZones.has(zone.id) &&
      (definition.type !== "grid" || zoneLegalCells.length === 0);
    const points = zonePolygon(drawingState, zone.id, viewport, player);
    context.beginPath();
    points.forEach((point, index) => {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    });
    context.closePath();
    context.strokeStyle = legal ? palette.legal : hidden ? palette.text2 : definition.visibility === "owner-only"
      ? palette.accent
      : definition.visibility === "hidden-from-all" ? palette.text2 : palette.zoneLine;
    context.setLineDash(hidden || definition.visibility === "hidden-from-all" ? [4, 2] : []);
    context.lineWidth = legal ? 3 : 1;
    context.stroke();
    context.lineWidth = 1;
    context.setLineDash([]);

    if (definition.grid !== undefined) {
      context.strokeStyle = palette.zoneLine;
      for (let row = 0; row < definition.grid.rows; row += 1) {
        for (let column = 0; column < definition.grid.columns; column += 1) {
          const cell = cellFrame(drawingState, zone.id, { row, column }, viewport, player);
          context.strokeRect(cell.x, cell.y, cell.width, cell.height);
        }
      }
    }
    if (definition.type === "grid" && canHighlight) {
      for (const cell of zoneLegalCells) {
        const frame = cellFrame(drawingState, zone.id, cell, viewport, player);
        context.strokeStyle = palette.legal;
        context.lineWidth = 3;
        context.strokeRect(frame.x, frame.y, frame.width, frame.height);
      }
      context.lineWidth = 1;
    }

    const frame = zoneFrame(drawingState, zone.id, viewport, player);
    const hiddenStackOrHand = hidden && player !== undefined &&
      (definition.type === "stack" || definition.type === "hand");
    const hiddenBack = hiddenStackOrHand && zone.componentIds.length > 0;
    context.fillStyle = hidden ? palette.text2 : palette.text;
    if (!hiddenStackOrHand)
      context.fillText(hidden ? `Hidden (${zone.componentIds.length})` : definition.name, frame.x + 2, frame.y + 12);
    else if (!hiddenBack)
      context.fillText(definition.name, frame.x + 2, frame.y + 12);
    if (hidden) {
      if (hiddenBack) {
        const ids = drawnComponentIds(drawingState, zone, player);
        const backs = ids.map((id) => componentFrame(drawingState, id, viewport, player));
        for (const back of backs) drawBack(context, back, palette);
        drawWrappedText(context, definition.name, backs[0]!, viewport, palette.text);
        drawCount(context, backs[backs.length - 1]!, zone.componentIds.length, viewport, palette.text);
      } else if (hiddenStackOrHand) {
        drawCount(context, frame, 0, viewport, palette.text2);
      }
      continue;
    }

    const componentIds = drawnComponentIds(drawingState, zone, player);
    for (const id of componentIds) {
      if (view !== null && !visibleComponents.has(id)) continue;
      const component = drawingState.components.find((candidate) => candidate.id === id)!;
      const componentBounds = componentFrame(drawingState, id, viewport, player);
      const selected = selectedComponentId === id &&
        (player === undefined || highlightComponents.has(id)) && definition.visibility !== "hidden-from-all";
      const seatIndex = drawingState.seats.findIndex((seat) => seat.id === component.owner);
      const seatPalette = seatIndex < 0 ? undefined : palette.seats[seatIndex % palette.seats.length];
      context.fillStyle = component.owner === null
        ? palette.surface
        : seatPalette?.fill ?? palette.surface2;
      context.fillRect(componentBounds.x, componentBounds.y, componentBounds.width, componentBounds.height);
      context.strokeStyle = selected ? palette.accent : palette.border;
      context.lineWidth = selected ? 3 : 1;
      context.strokeRect(componentBounds.x, componentBounds.y, componentBounds.width, componentBounds.height);
      context.lineWidth = 1;
      drawWrappedText(
        context, componentLabel(drawingState, id), componentBounds, viewport,
        component.owner === null ? palette.text : seatPalette?.text ?? palette.text,
      );
    }
    if (player !== undefined && definition.type === "stack" && componentIds.length > 0) {
      const topId = componentIds[componentIds.length - 1]!;
      const topFrame = componentFrame(drawingState, topId, viewport, player);
      drawCount(context, topFrame, zone.componentIds.length, viewport, palette.text);
    }
  }

  if (ghost !== undefined && (view === null || visibleComponents.has(ghost.componentId))) {
    const previousAlpha = context.globalAlpha;
    try {
      const frame = componentFrame(drawingState, ghost.componentId, viewport, player);
      context.globalAlpha = 0.5;
      context.fillStyle = palette.accent;
      context.fillRect(ghost.point.x, ghost.point.y, frame.width, frame.height);
      drawWrappedText(
        context, `Moving ${componentLabel(drawingState, ghost.componentId)}`,
        { x: ghost.point.x, y: ghost.point.y, width: frame.width, height: frame.height }, viewport,
        palette.text,
      );
    } finally {
      context.globalAlpha = previousAlpha;
    }
  }

  if (selectedZoneId !== undefined && (view === null || visibleZones.has(selectedZoneId))) {
    const handle = zoneResizeHandle(drawingState, selectedZoneId, viewport, player);
    context.fillStyle = palette.surface;
    context.strokeStyle = palette.accent;
    context.fillRect(handle.x, handle.y, handle.width, handle.height);
    context.strokeRect(handle.x, handle.y, handle.width, handle.height);
  }
}

export default function TableCanvas({
  state,
  viewport = DEFAULT_VIEWPORT,
  onSelectComponent,
  onSelectZone,
  onComponentDrop,
  onComponentMove,
  onDropError,
  selectedZoneId,
  onZoneGeometryChange,
  onViewportChange,
  player,
  seeEverything = true,
  legalZoneIds,
  legalCells,
  selectedComponentId,
  scheme = "light",
}: {
  state: GameState;
  scheme?: Scheme;
  viewport?: Viewport;
  player?: SeatId;
  seeEverything?: boolean;
  legalZoneIds?: readonly EntityId[];
  legalCells?: readonly LegalCell[];
  selectedComponentId?: EntityId;
  onSelectComponent?: (componentId: EntityId) => void;
  onSelectZone?: (zoneId: EntityId, cell?: CellAddress | null) => void;
  onComponentDrop?: (definitionId: EntityId, zoneId: EntityId, point: Point) => void;
  onComponentMove?: (
    componentId: EntityId,
    toZoneId: EntityId,
    point: Point,
    cell?: CellAddress | null,
  ) => void;
  onDropError?: (message: string) => void;
  selectedZoneId?: EntityId;
  onZoneGeometryChange?: (zoneId: EntityId, shape: ZoneShape) => void;
  onViewportChange?: (viewport: Viewport) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fonts = useFontsReady();
  const dragRef = useRef<DragState | null>(null);
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number } | null>(null);
  const [transform, setTransform] = useState<Transform>(() => transformFromViewport(viewport));
  const [dragGhost, setDragGhost] = useState<DragGhost>();
  const [zoneDraft, setZoneDraft] = useState<ZoneDraft>();

  useEffect(() => {
    setTransform(transformFromViewport(viewport));
  }, [viewport.zoom, viewport.offsetX, viewport.offsetY]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null || typeof ResizeObserver === "undefined") {
      setMeasuredSize(null);
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry === undefined) return;
      const { width, height } = entry.contentRect;
      if (Number.isFinite(width) && Number.isFinite(height)) setMeasuredSize({ width, height });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const currentViewport = useMemo<Viewport>(() => ({
    width: measuredSize?.width ?? viewport.width,
    height: measuredSize?.height ?? viewport.height,
    ...transform,
  }), [measuredSize, transform, viewport.width, viewport.height]);

  useEffect(() => {
    if (!fonts.ready) return;
    const context = canvasRef.current?.getContext("2d");
    if (context != null && currentViewport.width > 0 && currentViewport.height > 0)
      drawTable(
        context, state, currentViewport, dragGhost, selectedZoneId, zoneDraft, player, seeEverything,
        legalZoneIds, selectedComponentId, legalCells, scheme,
      );
  }, [
    state,
    currentViewport,
    dragGhost,
    selectedZoneId,
    zoneDraft,
    player,
    seeEverything,
    legalZoneIds,
    selectedComponentId,
    legalCells,
    scheme,
    fonts.ready,
    fonts.revision,
  ]);

  function updateTransform(next: Transform): void {
    setTransform(next);
    onViewportChange?.({ ...currentViewport, ...next });
  }

  function handleWheel(event: ReactWheelEvent<HTMLCanvasElement>): void {
    event.preventDefault();
    if (event.deltaY === 0) return;
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const cursor = canvasPoint(canvas.getBoundingClientRect(), event.clientX, event.clientY);
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    updateTransform(transformFromViewport(zoomViewport(
      { ...currentViewport, ...transform },
      transform.zoom * factor,
      cursor,
    )));
  }

  function clearDrag(canvas: HTMLCanvasElement, pointerId?: number): void {
    const activePointerId = pointerId ?? dragRef.current?.pointerId;
    dragRef.current = null;
    setDragGhost(undefined);
    setZoneDraft(undefined);
    if (activePointerId !== undefined && canvas.hasPointerCapture(activePointerId))
      canvas.releasePointerCapture(activePointerId);
  }

  function handleDragOver(event: ReactDragEvent<HTMLCanvasElement>): void {
    const componentDrag = dragRef.current?.mode === "component";
    const componentData = Array.from(event.dataTransfer.types).includes(COMPONENT_MIME);
    if (!componentDrag && !componentData) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = componentDrag ? "move" : "copy";
  }

  function handleDrop(event: ReactDragEvent<HTMLCanvasElement>): void {
    event.preventDefault();
    const canvas = event.currentTarget;
    try {
      const definitionId = readComponentDrag(event.dataTransfer);
      const point = canvasPoint(canvas.getBoundingClientRect(), event.clientX, event.clientY);
      const zoneId = dropTarget(state, currentViewport, point, player, seeEverything);
      if (definitionId === null) onDropError?.("No component definition was provided.");
      else if (zoneId === null) onDropError?.("Component drops must target a zone.");
      else onComponentDrop?.(definitionId, zoneId, point);
    } finally {
      clearDrag(canvas);
    }
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (event.button !== 0) return;
    const canvas = event.currentTarget;
    const point = canvasPoint(canvas.getBoundingClientRect(), event.clientX, event.clientY);
    const hit = hitTestVisible(state, currentViewport, point, player, seeEverything);
    const selectedZone = selectedZoneId === undefined ? undefined : state.zones.find((zone) => zone.id === selectedZoneId);
    const selectedDefinition = selectedZone === undefined ? undefined : state.project.zoneDefinitions
      .find((definition) => definition.id === selectedZone.definitionId);
    const resizeMode = isVisibleResizeHandle(
      state, currentViewport, point, selectedZoneId, player, seeEverything, onZoneGeometryChange !== undefined,
    );
    const componentMode = hit.componentId !== null && onComponentMove !== undefined;
    const zoneMoveMode = selectedZoneId !== undefined && hit.componentId === null &&
      hit.zoneId === selectedZoneId && onZoneGeometryChange !== undefined;
    const mode: DragState["mode"] = resizeMode ? "zone-resize" : componentMode ? "component" : zoneMoveMode ? "zone-move" : "pan";
    const zoneMode = mode === "zone-move" || mode === "zone-resize";
    canvas.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: transform.offsetX,
      offsetY: transform.offsetY,
      moved: false,
      mode,
      ...(mode === "component" ? { componentId: hit.componentId! } : {}),
      ...(zoneMode ? { zoneId: selectedZoneId!, originalShape: cloneZoneShape(selectedDefinition!.shape) } : {}),
    };
    setDragGhost(undefined);
    setZoneDraft(undefined);
    event.preventDefault();
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    if (drag.mode === "component") {
      if (drag.componentId === undefined) return;
      const point = canvasPoint(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
      setDragGhost({ componentId: drag.componentId, point });
      return;
    }
    if (drag.mode === "zone-move" || drag.mode === "zone-resize") {
      if (drag.zoneId === undefined || drag.originalShape === undefined) return;
      const point = canvasPoint(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
      const draft = computeZoneDraft(
        state, drag.mode, drag.zoneId, drag.originalShape, point, { x: dx, y: dy }, currentViewport,
        onDropError ?? (() => undefined), player,
      );
      if (draft === undefined) {
        clearDrag(event.currentTarget, event.pointerId);
        return;
      }
      setZoneDraft(draft);
      return;
    }
    updateTransform(transformFromViewport(panViewport({
      ...currentViewport,
      ...transform,
      offsetX: drag.offsetX,
      offsetY: drag.offsetY,
    }, dx, dy)));
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    const canvas = event.currentTarget;
    try {
      if (drag.moved && drag.mode === "component") {
        const point = canvasPoint(canvas.getBoundingClientRect(), event.clientX, event.clientY);
        const zoneId = dropTarget(state, currentViewport, point, player, seeEverything);
        if (drag.componentId === undefined) onDropError?.("Component drag has no component.");
        else if (zoneId === null) onDropError?.("Component moves must target a zone.");
        else onComponentMove?.(
          drag.componentId, zoneId, point, cellAtPoint(state, currentViewport, zoneId, point, player),
        );
        return;
      }
      if (drag.moved && (drag.mode === "zone-move" || drag.mode === "zone-resize")) {
        if (drag.zoneId === undefined || zoneDraft === undefined || zoneDraft.zoneId !== drag.zoneId)
          onDropError?.("Zone geometry drag has no draft.");
        else onZoneGeometryChange?.(drag.zoneId, zoneDraft.shape);
        return;
      }
      if (drag.moved) return;
      const point = canvasPoint(canvas.getBoundingClientRect(), event.clientX, event.clientY);
      const hit = hitTestVisible(state, currentViewport, point, player, seeEverything);
      if (hit.componentId !== null) onSelectComponent?.(hit.componentId);
      else if (hit.zoneId !== null) {
        onSelectZone?.(
          hit.zoneId, cellAtPoint(state, currentViewport, hit.zoneId, point, player),
        );
      }
    } finally {
      clearDrag(canvas, event.pointerId);
    }
  }

  function handlePointerCancel(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    clearDrag(event.currentTarget, event.pointerId);
  }

  return (
    <div ref={containerRef} className="canvas-viewport">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Game table"
        width={currentViewport.width}
        height={currentViewport.height}
        style={{ touchAction: "none" }}
        onWheel={handleWheel}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        Your browser does not support canvas.
      </canvas>
    </div>
  );
}
