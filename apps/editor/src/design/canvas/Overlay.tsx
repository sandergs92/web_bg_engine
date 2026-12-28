import { useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";

import type {
  CanvasHandle,
  OverlayMove,
  OverlayPhase,
  OverlayPointMove,
  OverlayResize,
  ScreenBox,
  ScreenGuides,
  ScreenPoint,
  ScreenSize,
} from "./types.js";
import styles from "./Overlay.module.css";

const HANDLES: readonly CanvasHandle[] = [
  "top-left",
  "top",
  "top-right",
  "right",
  "bottom-right",
  "bottom",
  "bottom-left",
  "left",
];
const HANDLE_LABELS: Record<CanvasHandle, string> = {
  "top-left": "Top-left corner",
  top: "Top edge",
  "top-right": "Top-right corner",
  right: "Right edge",
  "bottom-right": "Bottom-right corner",
  bottom: "Bottom edge",
  "bottom-left": "Bottom-left corner",
  left: "Left edge",
};
const HIT_SIZE = 20;
const NO_GUIDES: ScreenGuides = { vertical: [], horizontal: [] };

interface Gesture {
  pointerId: number;
  start: ScreenPoint;
  callback: (delta: ScreenPoint, phase: OverlayPhase, shift?: boolean) => void;
}

export interface OverlayProps {
  name: string;
  size: ScreenSize;
  box?: ScreenBox;
  points?: readonly ScreenPoint[];
  guides?: ScreenGuides;
  badge?: string;
  showHandles?: boolean;
  showPoints?: boolean;
  bodyInteractive?: boolean;
  preview?: boolean;
  outline?: boolean;
  open?: boolean;
  onMove?: OverlayMove;
  onResize?: OverlayResize;
  onPointMove?: OverlayPointMove;
  onPointAdd?: (edge: number, point: ScreenPoint) => void;
  onPointRemove?: (index: number) => void;
  onPointSelect?: (index: number) => void;
}

const FREE_SHAPE_HANDLE_OFFSET = 24;

function handlePoint(handle: CanvasHandle, box: ScreenBox, offset = 0): ScreenPoint {
  return {
    x: handle.includes("left")
      ? box.x - offset
      : handle.includes("right")
        ? box.x + box.width + offset
        : box.x + box.width / 2,
    y: handle.includes("top")
      ? box.y - offset
      : handle.includes("bottom")
        ? box.y + box.height + offset
        : box.y + box.height / 2,
  };
}

function arrowDelta(key: string): ScreenPoint | null {
  if (key === "ArrowLeft") return { x: -1, y: 0 };
  if (key === "ArrowRight") return { x: 1, y: 0 };
  if (key === "ArrowUp") return { x: 0, y: -1 };
  if (key === "ArrowDown") return { x: 0, y: 1 };
  return null;
}

function edgeMiddle(points: readonly ScreenPoint[], edge: number): ScreenPoint {
  const first = points[edge]!;
  const second = points[(edge + 1) % points.length]!;
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
}

/** A screen-space drawing overlay. It has no knowledge of zones or projects. */
export function Overlay({
  name,
  size,
  box,
  points,
  guides = NO_GUIDES,
  badge,
  showHandles = true,
  showPoints = true,
  bodyInteractive = true,
  preview = false,
  outline = false,
  open = false,
  onMove,
  onResize,
  onPointMove,
  onPointAdd,
  onPointRemove,
  onPointSelect,
}: OverlayProps) {
  const gestureRef = useRef<Gesture | null>(null);

  function begin(
    event: ReactPointerEvent<HTMLElement | SVGElement>,
    callback: (delta: ScreenPoint, phase: OverlayPhase, shift?: boolean) => void,
  ): void {
    if (event.button !== 0) return;
    event.currentTarget.focus({ preventScroll: true });
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    gestureRef.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      callback,
    };
    callback({ x: 0, y: 0 }, "start", event.shiftKey);
  }

  function move(event: ReactPointerEvent<HTMLElement | SVGElement>): void {
    const gesture = gestureRef.current;
    if (gesture === null || gesture.pointerId !== event.pointerId) return;
    gesture.callback(
      { x: event.clientX - gesture.start.x, y: event.clientY - gesture.start.y },
      "draft",
      event.shiftKey,
    );
  }

  function end(event: ReactPointerEvent<HTMLElement | SVGElement>): void {
    const gesture = gestureRef.current;
    if (gesture === null || gesture.pointerId !== event.pointerId) return;
    gesture.callback(
      { x: event.clientX - gesture.start.x, y: event.clientY - gesture.start.y },
      "commit",
      event.shiftKey,
    );
    gestureRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function cancel(event: ReactPointerEvent<HTMLElement | SVGElement>): void {
    const gesture = gestureRef.current;
    if (gesture === null || gesture.pointerId !== event.pointerId) return;
    gesture.callback({ x: 0, y: 0 }, "cancel");
    gestureRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function keyDown(
    event: ReactKeyboardEvent<HTMLElement | SVGElement>,
    callback: (delta: ScreenPoint, phase: OverlayPhase, shift?: boolean) => void,
    pointIndex?: number,
  ): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      callback({ x: 0, y: 0 }, "cancel");
      return;
    }
    if (event.key === "Delete" && pointIndex !== undefined && onPointRemove !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      onPointRemove(pointIndex);
      return;
    }
    const delta = arrowDelta(event.key);
    if (delta === null) return;
    event.preventDefault();
    event.stopPropagation();
    callback(delta, "key", event.shiftKey);
  }

  const polygon = points !== undefined && points.length >= (open ? 2 : 3);
  const shapeProps = {
    className: preview
      ? styles.preview
      : outline
        ? bodyInteractive
          ? styles.shapeOutlineInteractive
          : styles.shapeOutline
        : bodyInteractive
          ? styles.shape
          : styles.shapeStatic,
    ...(bodyInteractive
      ? {
          role: "button",
          tabIndex: 0,
          "aria-label": `${name} shape`,
          onPointerDown: (event: ReactPointerEvent<SVGElement>) =>
            begin(event, (delta, phase, shift) => onMove?.(delta, phase, shift)),
          onPointerMove: move,
          onPointerUp: end,
          onPointerCancel: cancel,
          onLostPointerCapture: cancel,
          onKeyDown: (event: ReactKeyboardEvent<SVGElement>) =>
            keyDown(event, (delta, phase, shift) => onMove?.(delta, phase, shift)),
        }
      : {}),
  };

  return (
    <div className={styles.overlay} {...(preview ? { "data-drawing-preview": true } : {})}>
      <svg
        className={styles.svg}
        width={size.width}
        height={size.height}
        aria-hidden={bodyInteractive ? undefined : true}
      >
        {guides.vertical.map((x, index) => (
          <line
            key={`v${index}`}
            className={styles.guide}
            data-canvas-guide="vertical"
            x1={x}
            x2={x}
            y1={0}
            y2={size.height}
          />
        ))}
        {guides.horizontal.map((y, index) => (
          <line
            key={`h${index}`}
            className={styles.guide}
            data-canvas-guide="horizontal"
            x1={0}
            x2={size.width}
            y1={y}
            y2={y}
          />
        ))}
        {polygon && open ? (
          <polyline
            {...shapeProps}
            points={points!.map((point) => `${point.x},${point.y}`).join(" ")}
          />
        ) : polygon ? (
          <polygon
            {...shapeProps}
            points={points!.map((point) => `${point.x},${point.y}`).join(" ")}
          />
        ) : box !== undefined ? (
          <rect {...shapeProps} x={box.x} y={box.y} width={box.width} height={box.height} />
        ) : null}
      </svg>
      {box !== undefined && showHandles
        ? HANDLES.map((handle) => {
            const point = handlePoint(
              handle,
              box,
              points === undefined ? 0 : FREE_SHAPE_HANDLE_OFFSET,
            );
            return (
              <button
                key={handle}
                type="button"
                className={styles.handle}
                style={{ left: point.x - HIT_SIZE / 2, top: point.y - HIT_SIZE / 2 }}
                aria-label={`${HANDLE_LABELS[handle]} of ${name}`}
                onPointerDown={(event) =>
                  begin(event, (delta, phase, shift) => onResize?.(handle, delta, phase, shift))
                }
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={cancel}
                onLostPointerCapture={cancel}
                onKeyDown={(event) =>
                  keyDown(event, (delta, phase, shift) => onResize?.(handle, delta, phase, shift))
                }
              />
            );
          })
        : null}
      {points !== undefined && showPoints
        ? points.map((point, index) => (
            <button
              key={`point-${index}`}
              type="button"
              className={styles.point}
              style={{ left: point.x - HIT_SIZE / 2, top: point.y - HIT_SIZE / 2 }}
              aria-label={`Point ${index + 1} of ${name}`}
              onPointerDown={(event) => {
                onPointSelect?.(index);
                begin(event, (delta, phase, shift) => onPointMove?.(index, delta, phase, shift));
              }}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={cancel}
              onLostPointerCapture={cancel}
              onKeyDown={(event) =>
                keyDown(
                  event,
                  (delta, phase, shift) => onPointMove?.(index, delta, phase, shift),
                  index,
                )
              }
            />
          ))
        : null}
      {points !== undefined && showPoints && polygon
        ? points.map((_, edge) => {
            const point = edgeMiddle(points, edge);
            return (
              <button
                key={`edge-${edge}`}
                type="button"
                className={styles.edgePoint}
                style={{ left: point.x - HIT_SIZE / 2, top: point.y - HIT_SIZE / 2 }}
                aria-label={`Add point on edge ${edge + 1} of ${name}`}
                disabled={onPointAdd === undefined}
                onClick={() => onPointAdd?.(edge, point)}
              />
            );
          })
        : null}
      {badge !== undefined && box !== undefined ? (
        <div
          className={styles.badge}
          data-size-badge
          style={{ left: box.x + box.width / 2, top: box.y + box.height + 8 }}
        >
          {badge}
        </div>
      ) : null}
    </div>
  );
}

export default Overlay;
