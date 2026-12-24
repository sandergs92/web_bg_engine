import { useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import type { EntityId, GameState, Point } from "@web-bg/engine";
import {
  componentFrame,
  hitTest,
  tableScale,
  zoneDepth,
  zoneFrame,
  zonePolygon,
  zoomViewport,
  type Viewport,
} from "./tableGeometry.js";
import { COMPONENT_MIME, readComponentDrag } from "./dragTypes.js";

const DEFAULT_VIEWPORT: Viewport = { width: 1200, height: 800 };
const SEAT_COLORS = ["#90caf9", "#ffb74d", "#a5d6a7", "#ce93d8", "#fff59d", "#80cbc4"];

interface Transform { zoom: number; offsetX: number; offsetY: number }
interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  moved: boolean;
  mode: "pan" | "component";
  componentId?: EntityId;
}

export interface DragGhost {
  componentId: EntityId;
  point: Point;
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

export function dropTarget(state: GameState, viewport: Viewport, point: Point): EntityId | null {
  return hitTest(state, viewport, point).zoneId;
}

export function drawTable(
  context: CanvasRenderingContext2D,
  state: GameState,
  viewport: Viewport,
  ghost?: DragGhost,
): void {
  if (context === null) throw new Error("A canvas rendering context is required to draw the table.");

  const scale = tableScale(state, viewport);
  context.clearRect(0, 0, viewport.width, viewport.height);
  context.strokeStyle = "#222";
  context.setLineDash([]);
  context.strokeRect(
    viewport.offsetX ?? 0,
    viewport.offsetY ?? 0,
    state.project.table.width * scale,
    state.project.table.height * scale,
  );

  const zones = state.zones
    .map((zone, index) => ({ zone, index, depth: zoneDepth(state, zone.id) }))
    .sort((a, b) => a.depth - b.depth || a.index - b.index);

  for (const { zone } of zones) {
    const definition = state.project.zoneDefinitions.find((candidate) => candidate.id === zone.definitionId)!;
    const points = zonePolygon(state, zone.id, viewport);
    context.beginPath();
    points.forEach((point, index) => {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    });
    context.closePath();
    context.strokeStyle = definition.visibility === "owner-only"
      ? "#1769aa"
      : definition.visibility === "hidden-from-all" ? "#777" : "#222";
    context.setLineDash(definition.visibility === "hidden-from-all" ? [4, 2] : []);
    context.stroke();
    context.setLineDash([]);

    const frame = zoneFrame(state, zone.id, viewport);
    context.fillStyle = "#222";
    context.fillText(definition.name, frame.x + 2, frame.y + 12);

    for (const id of zone.componentIds) {
      const component = state.components.find((candidate) => candidate.id === id)!;
      const componentBounds = componentFrame(state, id, viewport);
      const seatIndex = state.seats.findIndex((seat) => seat.id === component.owner);
      context.fillStyle = component.owner === null || seatIndex < 0
        ? "#999"
        : SEAT_COLORS[seatIndex % SEAT_COLORS.length]!;
      context.fillRect(componentBounds.x, componentBounds.y, componentBounds.width, componentBounds.height);
      context.strokeStyle = "#222";
      context.strokeRect(componentBounds.x, componentBounds.y, componentBounds.width, componentBounds.height);
      const suffix = `${component.state === null ? "" : `/${component.state}`}${component.owner === null ? "" : `@${component.owner}`}`;
      context.fillStyle = "#222";
      context.fillText(`${component.id}${suffix}`, componentBounds.x + 2, componentBounds.y + 12);
    }
  }

  if (ghost !== undefined) {
    const previousAlpha = context.globalAlpha;
    try {
      const frame = componentFrame(state, ghost.componentId, viewport);
      context.globalAlpha = 0.5;
      context.fillStyle = "orange";
      context.fillRect(ghost.point.x, ghost.point.y, frame.width, frame.height);
      context.fillStyle = "#222";
      context.fillText(`Moving ${ghost.componentId}`, ghost.point.x + 2, ghost.point.y + 12);
    } finally {
      context.globalAlpha = previousAlpha;
    }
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
}: {
  state: GameState;
  viewport?: Viewport;
  onSelectComponent?: (componentId: EntityId) => void;
  onSelectZone?: (zoneId: EntityId) => void;
  onComponentDrop?: (definitionId: EntityId, zoneId: EntityId, point: Point) => void;
  onComponentMove?: (componentId: EntityId, toZoneId: EntityId, point: Point) => void;
  onDropError?: (message: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number } | null>(null);
  const [transform, setTransform] = useState<Transform>(() => transformFromViewport(viewport));
  const [dragGhost, setDragGhost] = useState<DragGhost>();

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
    const context = canvasRef.current?.getContext("2d");
    if (context != null && currentViewport.width > 0 && currentViewport.height > 0)
      drawTable(context, state, currentViewport, dragGhost);
  }, [state, currentViewport, dragGhost]);

  function handleWheel(event: ReactWheelEvent<HTMLCanvasElement>): void {
    event.preventDefault();
    if (event.deltaY === 0) return;
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const cursor = canvasPoint(canvas.getBoundingClientRect(), event.clientX, event.clientY);
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    setTransform((current) => transformFromViewport(zoomViewport(
      { ...currentViewport, ...current },
      current.zoom * factor,
      cursor,
    )));
  }

  function clearDrag(canvas: HTMLCanvasElement, pointerId?: number): void {
    const activePointerId = pointerId ?? dragRef.current?.pointerId;
    dragRef.current = null;
    setDragGhost(undefined);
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
      const zoneId = dropTarget(state, currentViewport, point);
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
    const hit = hitTest(state, currentViewport, point);
    const componentMode = hit.componentId !== null && onComponentMove !== undefined;
    canvas.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: transform.offsetX,
      offsetY: transform.offsetY,
      moved: false,
      mode: componentMode ? "component" : "pan",
      ...(componentMode ? { componentId: hit.componentId! } : {}),
    };
    setDragGhost(undefined);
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
    setTransform((current) => transformFromViewport(panViewport({
      ...currentViewport,
      ...current,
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
        const zoneId = dropTarget(state, currentViewport, point);
        if (drag.componentId === undefined) onDropError?.("Component drag has no component.");
        else if (zoneId === null) onDropError?.("Component moves must target a zone.");
        else onComponentMove?.(drag.componentId, zoneId, point);
        return;
      }
      if (drag.moved) return;
      const point = canvasPoint(canvas.getBoundingClientRect(), event.clientX, event.clientY);
      const hit = hitTest(state, currentViewport, point);
      if (hit.componentId !== null) onSelectComponent?.(hit.componentId);
      else if (hit.zoneId !== null) onSelectZone?.(hit.zoneId);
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
