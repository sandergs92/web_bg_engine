import { useEffect, useRef } from "react";
import type { GameState } from "@web-bg/engine";
import {
  componentFrame,
  tableScale,
  zoneDepth,
  zoneFrame,
  zonePolygon,
  type Viewport,
} from "./tableGeometry.js";

const DEFAULT_VIEWPORT: Viewport = { width: 1200, height: 800 };
const SEAT_COLORS = ["#90caf9", "#ffb74d", "#a5d6a7", "#ce93d8", "#fff59d", "#80cbc4"];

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
  context.strokeRect(0, 0, state.project.table.width * scale, state.project.table.height * scale);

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
}: {
  state: GameState;
  viewport?: Viewport;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (context !== null && context !== undefined) drawTable(context, state, viewport);
  }, [state, viewport]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="Game table"
      width={viewport.width}
      height={viewport.height}
    >
      Your browser does not support canvas.
    </canvas>
  );
}
