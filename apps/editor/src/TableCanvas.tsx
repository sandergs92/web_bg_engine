import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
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

export function drawTable(
  context: CanvasRenderingContext2D,
  state: GameState,
  viewport: Viewport,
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
}

export default function TableCanvas({
  state,
  viewport = DEFAULT_VIEWPORT,
  onSelectComponent,
  onSelectZone,
}: {
  state: GameState;
  viewport?: Viewport;
  onSelectComponent?: (componentId: EntityId) => void;
  onSelectZone?: (zoneId: EntityId) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number } | null>(null);
  const [transform, setTransform] = useState<Transform>(() => transformFromViewport(viewport));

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
      drawTable(context, state, currentViewport);
  }, [state, currentViewport]);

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

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (event.button !== 0) return;
    const canvas = event.currentTarget;
    canvas.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: transform.offsetX,
      offsetY: transform.offsetY,
      moved: false,
    };
    event.preventDefault();
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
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
    dragRef.current = null;
    const canvas = event.currentTarget;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (drag.moved) return;
    const point = canvasPoint(canvas.getBoundingClientRect(), event.clientX, event.clientY);
    const hit = hitTest(state, currentViewport, point);
    if (hit.componentId !== null) onSelectComponent?.(hit.componentId);
    else if (hit.zoneId !== null) onSelectZone?.(hit.zoneId);
  }

  function handlePointerCancel(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const canvas = event.currentTarget;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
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
