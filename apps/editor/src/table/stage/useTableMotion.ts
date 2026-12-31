import { useCallback, useEffect, useRef, useState } from "react";
import type { EntityId, GameState, Point, SeatId } from "@web-bg/engine";
import { toWorld } from "../camera.js";
import type { Camera } from "../camera.js";
import type { Box } from "../layout.js";
import { planMotion, sceneAt } from "../motion.js";
import type { Motion, MotionItem, MovingPiece } from "../motion.js";
import type { Scene, ScenePieceItem } from "../types.js";
import type { DropTarget } from "./utils.js";

interface PendingDrag {
  id: EntityId;
  point: Point;
  before: Scene;
}

interface TableMotionOptions {
  scene: Scene;
  state: GameState;
  viewer: SeatId | null;
  play: boolean;
  viewGiven: boolean;
  reducedMotion: boolean;
}

function now(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

function centered(box: Box, point: Point): Box {
  return {
    x: point.x - box.width / 2,
    y: point.y - box.height / 2,
    width: box.width,
    height: box.height,
  };
}

function pieces(scene: Scene): ScenePieceItem[] {
  return scene.items.filter((item): item is ScenePieceItem => item.kind === "piece");
}

function screenPoint(camera: Camera, point: Point): Point {
  return { x: point.x * camera.scale + camera.x, y: point.y * camera.scale + camera.y };
}

function cameraBox(box: Box, from: Camera, to: Camera): Box {
  const topLeft = screenPoint(to, toWorld(from, { x: box.x, y: box.y }));
  const bottomRight = screenPoint(
    to,
    toWorld(from, { x: box.x + box.width, y: box.y + box.height }),
  );
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
  };
}

function translated(box: Box, dx: number, dy: number): Box {
  return { ...box, x: box.x + dx, y: box.y + dy };
}

/** Keep an in-flight move attached to the world when only the camera or size changes. */
function rebaseMotion(motion: Motion, oldScene: Scene, newScene: Scene): Motion {
  const oldPieces = pieces(oldScene);
  const newPieces = pieces(newScene);
  const items = motion.items.map((draft) => {
    const oldItem = oldPieces.find((item) => item.id === draft.id);
    const newItem = newPieces.find((item) => item.id === draft.id);
    const tray =
      draft.item.tray &&
      (draft.fromItem?.tray ?? draft.item.tray) &&
      (draft.toItem?.tray ?? draft.item.tray);
    const transform = (box: Box): Box => {
      if (!tray) return cameraBox(box, oldScene.camera, newScene.camera);
      if (oldItem === undefined || newItem === undefined) return box;
      return translated(box, newItem.box.x - oldItem.box.x, newItem.box.y - oldItem.box.y);
    };
    const from = transform(draft.from);
    const to = newItem?.box ?? transform(draft.to);
    const fromItem = draft.fromItem ?? draft.item;
    const toItem = newItem ?? draft.toItem ?? draft.item;
    return {
      ...draft,
      from,
      to,
      item: newItem ?? draft.item,
      fromItem: { ...fromItem, box: from, piece: { ...fromItem.piece, box: from } },
      toItem: { ...toItem, box: to, piece: { ...toItem.piece, box: to } },
    };
  });
  return { ...motion, items };
}

function trayOnly(motion: Motion): boolean {
  return motion.items.every((item) => {
    const fromTray = item.fromItem?.tray ?? item.item.tray;
    const toTray = item.toItem?.tray ?? item.item.tray;
    return fromTray && toTray;
  });
}

function endFor(start: number, items: readonly MotionItem[]): number {
  return (
    start + Math.max(...items.map((item) => item.delay + (item.fade === undefined ? 260 : 160)))
  );
}

function manualMotion(item: ScenePieceItem, from: typeof item.box, start: number): Motion {
  const motionItem: MotionItem = {
    id: item.id,
    from,
    to: item.box,
    delay: 0,
    turn: false,
    item,
    fromItem: { ...item, box: from },
    toItem: item,
    overlay: true,
  };
  return { start, items: [motionItem], end: start + 260 };
}

function fullScene(after: Scene, result: { scene: Scene; moving: readonly MovingPiece[] }): Scene {
  const overlays = new Map(result.moving.map((piece) => [piece.item.id, piece.item]));
  const items = after.items.flatMap((item) => {
    const overlay = item.kind === "piece" ? overlays.get(item.id) : undefined;
    return overlay === undefined ? [item] : [overlay];
  });
  const ids = new Set(pieces(after).map((item) => item.id));
  for (const piece of result.moving) {
    if (!ids.has(piece.item.id)) items.push(piece.item);
  }
  return { ...result.scene, items };
}

function dragAdjustedMotion(
  planned: Motion | null,
  pending: PendingDrag,
  after: Scene,
  start: number,
): Motion | null {
  const matches = (item: MotionItem): boolean =>
    item.item.piece.componentId === pending.id ||
    item.item.piece.key === pending.id ||
    item.fromItem?.piece.componentId === pending.id ||
    item.fromItem?.piece.key === pending.id;
  if (planned !== null) {
    const draft = planned.items.find(matches);
    if (draft !== undefined) {
      const from = centered(draft.from, pending.point);
      const fromItem = draft.fromItem ?? draft.item;
      const items = planned.items.map((item) =>
        item === draft ? { ...item, from, fromItem: { ...fromItem, box: from } } : item,
      );
      return { ...planned, items, end: endFor(start, items) };
    }
  }
  const beforeItem = pieces(pending.before).find(
    (item) =>
      item.piece.componentId === pending.id || item.piece.key === pending.id || item.id === pending.id,
  );
  const afterItem = pieces(after).find(
    (item) => item.piece.componentId === pending.id || item.piece.key === pending.id,
  );
  const toItem = afterItem ?? beforeItem;
  if (toItem === undefined) return planned;
  const fromItem = beforeItem ?? toItem;
  const from = centered(fromItem.box, pending.point);
  const dragItem: MotionItem = {
    id: toItem.id,
    from,
    to: toItem.box,
    delay: 0,
    turn: fromItem.piece.face !== toItem.piece.face,
    item: toItem,
    fromItem: { ...fromItem, box: from },
    toItem,
    overlay: true,
  };
  if (planned === null) {
    return { start, items: [dragItem], end: endFor(start, [dragItem]) };
  }
  const items = [...planned.items, dragItem];
  return { ...planned, items, end: endFor(start, items) };
}

/** Owns the current motion while the final scene remains available for input. */
export function useTableMotion({
  scene,
  state,
  viewer,
  play,
  viewGiven,
  reducedMotion,
}: TableMotionOptions) {
  const motionRef = useRef<Motion | null>(null);
  const previousSceneRef = useRef<Scene | null>(null);
  const drawnSceneRef = useRef<Scene>(scene);
  const pendingDragRef = useRef<PendingDrag | null>(null);
  const stateRef = useRef<GameState | null>(null);
  const redactionRef = useRef<string | null>(null);
  const redactionChangedRef = useRef(false);
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;
  const [revision, setRevision] = useState(0);
  const bump = useCallback(() => setRevision((value) => value + 1), []);

  const redaction = JSON.stringify([viewer, play, viewGiven]);
  const redactionChanged = redactionRef.current !== null && redactionRef.current !== redaction;
  if (redactionChanged) {
    // A new redaction must be visible before a frame or a publisher can read it.
    motionRef.current = null;
    pendingDragRef.current = null;
    previousSceneRef.current = scene;
    drawnSceneRef.current = scene;
    redactionChangedRef.current = true;
  }
  useEffect(() => {
    if (redactionChangedRef.current) {
      redactionChangedRef.current = false;
      motionRef.current = null;
      pendingDragRef.current = null;
      stateRef.current = state;
      redactionRef.current = redaction;
      previousSceneRef.current = scene;
      drawnSceneRef.current = scene;
      return;
    }
    if (reducedMotion) {
      motionRef.current = null;
      pendingDragRef.current = null;
      stateRef.current = state;
      redactionRef.current = redaction;
      previousSceneRef.current = scene;
      drawnSceneRef.current = scene;
      bump();
      return;
    }
    const redactionChanged = redactionRef.current !== null && redactionRef.current !== redaction;
    if (stateRef.current === state && !redactionChanged) {
      const previous = previousSceneRef.current;
      if (pendingDragRef.current !== null) pendingDragRef.current.before = scene;
      if (previous !== null && motionRef.current !== null) {
        motionRef.current = rebaseMotion(motionRef.current, previous, scene);
      } else if (previous !== null) {
        const next = planMotion(previous, scene, now());
        if (next !== null && trayOnly(next)) {
          motionRef.current = next;
          previousSceneRef.current = scene;
          bump();
          return;
        }
      }
      previousSceneRef.current = scene;
      if (motionRef.current === null) drawnSceneRef.current = scene;
      return;
    }
    stateRef.current = state;
    redactionRef.current = redaction;
    const previous = previousSceneRef.current;
    if (previous === null || redactionChanged) {
      motionRef.current = null;
      pendingDragRef.current = null;
      previousSceneRef.current = scene;
      drawnSceneRef.current = scene;
      if (redactionChanged) bump();
      return;
    }
    if (JSON.stringify(previous) === JSON.stringify(scene)) {
      motionRef.current = null;
      previousSceneRef.current = scene;
      drawnSceneRef.current = scene;
      bump();
      return;
    }
    const running = motionRef.current;
    const from = running === null ? drawnSceneRef.current : previous;
    motionRef.current = null;
    let next = planMotion(from, scene, now());
    const pending = pendingDragRef.current;
    if (pending !== null && pending.before === previous) {
      next = dragAdjustedMotion(next, pending, scene, now());
      pendingDragRef.current = null;
    }
    motionRef.current = next;
    previousSceneRef.current = scene;
    bump();
  }, [scene, state, reducedMotion, bump, redaction, viewGiven]);

  const sceneAtNow = useCallback(
    (time: number): { scene: Scene; moving: readonly MovingPiece[] } => {
      const motion = motionRef.current;
      if (motion === null) {
        drawnSceneRef.current = scene;
        return { scene, moving: [] };
      }
      const result = sceneAt(scene, motion, time, reducedRef.current);
      if (reducedRef.current || time >= motion.end) {
        motionRef.current = null;
        drawnSceneRef.current = scene;
        return { scene, moving: [] };
      }
      drawnSceneRef.current = fullScene(scene, result);
      return result;
    },
    [scene],
  );
  const shouldAnimate = useCallback(() => motionRef.current !== null && !reducedRef.current, []);
  const dragEnded = useCallback(
    (id: EntityId, point: Point, target: DropTarget | null): void => {
      if (reducedRef.current) return;
      const item = pieces(scene).find(
        (candidate) =>
          candidate.piece.componentId === id ||
          candidate.piece.key === id ||
          candidate.id === id,
      );
      if (item === undefined) return;
      const start = now();
      motionRef.current = null;
      if (target === null) {
        pendingDragRef.current = null;
        motionRef.current = manualMotion(item, centered(item.box, point), start);
        bump();
        return;
      }
      pendingDragRef.current = { id, point, before: scene };
      bump();
    },
    [scene, bump],
  );

  return { revision, sceneAtNow, shouldAnimate, dragEnded, drawnSceneRef };
}
