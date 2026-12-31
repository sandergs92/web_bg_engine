import { useCallback, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { CellAddress, EntityId, Point } from "@web-bg/engine";
import { hitTest } from "../scene.js";
import type { Scene, SceneItem, ScenePieceItem } from "../types.js";
import { DRAG_THRESHOLD, canvasPoint, hoverItem, itemIsVisible, targetAt } from "./utils.js";
import type { DragState, Press } from "./utils.js";

interface StagePointerOptions {
  scene: Scene;
  sceneRef: RefObject<Scene | null>;
  itemIsUsable(item: SceneItem): boolean;
  activate(item: SceneItem | null): void;
  activateScene(): void;
  panByPoints(dx: number, dy: number): void;
  onClear?: (() => void) | undefined;
  onDrop?: ((id: EntityId, zoneId: EntityId, cell: CellAddress | null) => void) | undefined;
  onPileDrop?:
    | ((
        pileZoneId: EntityId,
        zoneId: EntityId,
        cell: CellAddress | null,
      ) => void)
    | undefined;
  pileZones?: ReadonlySet<EntityId> | undefined;
  onDropError?: (() => void) | undefined;
  targetsFor?:
    | ((item: ScenePieceItem) =>
        | readonly { zoneId: EntityId; cell: CellAddress | null }[]
        | undefined)
    | undefined;
  onDragEnd?:
    | ((
        id: EntityId,
        point: Point,
        target: { zoneId: EntityId; cell: CellAddress | null } | null,
      ) => void)
    | undefined;
}

/** Pointer state is kept here; all hit tests use the final, redacted scene. */
export function useStagePointer({
  scene,
  sceneRef,
  itemIsUsable,
  activate,
  activateScene,
  panByPoints,
  onClear,
  onDrop,
  onPileDrop,
  pileZones,
  onDropError,
  targetsFor,
  onDragEnd,
}: StagePointerOptions) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const pressRef = useRef<Press | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const canDrag = useCallback(
    (item: SceneItem | null): item is ScenePieceItem => {
      if (item?.kind !== "piece") return false;
      const targets = targetsFor?.(item);
      if (targets === undefined || targets.length === 0 || !itemIsUsable(item)) return false;
      const componentId = item.piece.componentId;
      if (componentId !== null || item.piece.choosable === true) return onDrop !== undefined;
      return (
        onPileDrop !== undefined && pileZones?.has(item.piece.zoneId) === true
      );
    },
    [itemIsUsable, onDrop, onPileDrop, pileZones, targetsFor],
  );

  const clearPress = useCallback((canvas: HTMLCanvasElement, pointerId: number): void => {
    pressRef.current = null;
    dragRef.current = null;
    setDrag(null);
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  }, []);

  const cancelDrag = useCallback((): void => {
    pressRef.current = null;
    dragRef.current = null;
    setDrag(null);
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (event.button !== 0 && event.button !== 1) return;
    const canvas = event.currentTarget;
    activateScene();
    canvas.focus({ preventScroll: true });
    const point = canvasPoint(canvas, event.clientX, event.clientY);
    const item = hitTest(scene, point);
    const pan = event.button === 1 || (event.button === 0 && item === null);
    pressRef.current = {
      pointerId: event.pointerId,
      button: event.button,
      start: point,
      last: point,
      mode: pan ? "pan" : canDrag(item) ? "drag" : "click",
      item,
    };
    dragRef.current = null;
    setDrag(null);
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const canvas = event.currentTarget;
    const point = canvasPoint(canvas, event.clientX, event.clientY);
    const press = pressRef.current;
    if (press === null || press.pointerId !== event.pointerId) {
      const item = hoverItem(scene, point);
      setHovered(item !== null && (itemIsVisible(item) || itemIsUsable(item)) ? item.id : null);
      return;
    }
    const distance = Math.hypot(point.x - press.start.x, point.y - press.start.y);
    if (press.mode === "pan") {
      if (distance < DRAG_THRESHOLD && press.last.x === point.x && press.last.y === point.y) {
        return;
      }
      panByPoints(point.x - press.last.x, point.y - press.last.y);
      press.last = point;
      return;
    }
    if (distance < DRAG_THRESHOLD || press.mode !== "drag") return;
    if (press.item === null || !canDrag(press.item)) return;
    const next = { item: press.item, point };
    dragRef.current = next;
    setDrag(next);
    press.last = point;
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const canvas = event.currentTarget;
    const press = pressRef.current;
    if (press === null || press.pointerId !== event.pointerId) return;
    const point = canvasPoint(canvas, event.clientX, event.clientY);
    const distance = Math.hypot(point.x - press.start.x, point.y - press.start.y);
    const activeDrag = dragRef.current;
    if (press.mode === "drag" && activeDrag !== null && distance >= DRAG_THRESHOLD) {
      const current = sceneRef.current;
      const targets = targetsFor?.(activeDrag.item) ?? [];
      const target = current === null ? null : targetAt(current, point, targets);
      const componentId = activeDrag.item.piece.componentId;
      const choiceKey =
        componentId ?? (activeDrag.item.piece.choosable === true ? activeDrag.item.piece.key : null);
      const pileZoneId =
        choiceKey === null && pileZones?.has(activeDrag.item.piece.zoneId) === true
          ? activeDrag.item.piece.zoneId
          : null;
      if (target !== null && choiceKey !== null) {
        onDrop?.(choiceKey, target.target.zoneId, target.target.cell);
      } else if (target !== null && pileZoneId !== null) {
        onPileDrop?.(pileZoneId, target.target.zoneId, target.target.cell);
      } else if (choiceKey !== null || pileZoneId !== null) {
        onDropError?.();
      }
      if (choiceKey !== null) onDragEnd?.(choiceKey, point, target?.target ?? null);
    } else if (press.mode !== "pan" && distance < DRAG_THRESHOLD) {
      const current = sceneRef.current;
      activate(current === null ? null : hitTest(current, point));
    } else if (press.mode === "pan" && press.button === 0 && distance < DRAG_THRESHOLD) {
      onClear?.();
    }
    clearPress(canvas, event.pointerId);
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (pressRef.current?.pointerId !== event.pointerId) return;
    const activeDrag = dragRef.current;
    const choiceKey =
      activeDrag?.item.piece.componentId ??
      (activeDrag?.item.piece.choosable === true ? activeDrag.item.piece.key : null);
    if (choiceKey != null) {
      const point = canvasPoint(event.currentTarget, event.clientX, event.clientY);
      onDragEnd?.(choiceKey, point, null);
    }
    clearPress(event.currentTarget, event.pointerId);
  };

  const handlePointerLeave = (): void => {
    if (pressRef.current === null) setHovered(null);
  };

  return {
    hovered,
    drag,
    cancelDrag,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handlePointerLeave,
  };
}
