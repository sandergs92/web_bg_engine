import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { EntityId, Point, Size, ZoneShape } from "@web-bg/engine";

import type { Camera } from "../../table/camera.js";
import { bounds } from "../../table/geometry.js";
import type { Box, TableLayout } from "../../table/layout.js";
import type { Scene } from "../../table/types.js";
import { canvasPoint } from "../../table/stage/utils.js";
import type { ScreenBox, ScreenGuides, ScreenPoint } from "../canvas/types.js";
import { useDesign } from "../context.js";
import { defaultZoneName } from "../tree/actions.js";
import { addZone } from "../edits/zones.js";
import { snapPoint } from "./geometry.js";
import { gridStepForZone } from "./draft.js";
import {
  cardAt,
  cardAtCenter,
  isClickRectangle,
  polygonFromPoints,
  rectangleBetween,
  wholeMillimetres,
} from "./tools.js";

interface RectangleDraft {
  kind: "rectangle";
  start: Point;
  raw: ZoneShape;
  shape: ZoneShape;
  guides: ScreenGuides;
}

interface FreeDraft {
  kind: "free";
  points: Point[];
  pointer: Point;
  guides: ScreenGuides;
}

export type DrawingDraft = RectangleDraft | FreeDraft;

export interface DrawingPreview {
  box?: ScreenBox;
  points?: ScreenPoint[];
  guides: ScreenGuides;
  open: boolean;
}

interface DrawingOptions {
  size: Size;
  camera: Camera | null;
  setCamera: (next: Camera | null, userInitiated?: boolean) => void;
}

function screenBox(box: Box, camera: Camera): ScreenBox {
  return {
    x: box.x * camera.scale + camera.x,
    y: box.y * camera.scale + camera.y,
    width: box.width * camera.scale,
    height: box.height * camera.scale,
  };
}

function screenPoint(point: Point, camera: Camera): ScreenPoint {
  return { x: point.x * camera.scale + camera.x, y: point.y * camera.scale + camera.y };
}

function screenGuides(guides: { vertical: number[]; horizontal: number[] }, camera: Camera) {
  return {
    vertical: guides.vertical.map((x) => x * camera.scale + camera.x),
    horizontal: guides.horizontal.map((y) => y * camera.scale + camera.y),
  };
}

/** Owns rectangle and free-shape drawing drafts and their keyboard completion. */
export function useDrawingTools({ size, camera, setCamera }: DrawingOptions) {
  const {
    state,
    project,
    selection,
    select,
    edit,
    tableTool,
    onTableToolChange,
    focusInspector,
  } = useDesign();
  const canvasState = state.canvasState;
  const layoutRef = useRef<TableLayout | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const draftRef = useRef<DrawingDraft | null>(null);
  const cameraLockRef = useRef<{ previous: Camera | null; locked: boolean }>({
    previous: null,
    locked: false,
  });
  const [draft, setDraft] = useState<DrawingDraft | null>(null);
  const [createdZoneId, setCreatedZoneId] = useState<EntityId | null>(null);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const tableToolRef = useRef(tableTool);
  tableToolRef.current = tableTool;
  const creationPendingRef = useRef(false);
  const framesRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const frame of framesRef.current) cancelAnimationFrame(frame);
    };
  }, []);

  const updateScene = useCallback((layout: TableLayout, scene: Scene): void => {
    layoutRef.current = layout;
    sceneRef.current = scene;
  }, []);
  const currentLayout = useCallback((): TableLayout => {
    const value = layoutRef.current;
    if (value === null) throw new Error("The table layout is not ready.");
    return value;
  }, []);
  const currentScene = useCallback((): Scene => {
    const value = sceneRef.current;
    if (value === null) throw new Error("The table scene is not ready.");
    return value;
  }, []);

  const cancelDraft = useCallback((): void => {
    draftRef.current = null;
    setDraft(null);
    if (cameraLockRef.current.locked) {
      setCamera(cameraLockRef.current.previous, false);
      cameraLockRef.current.locked = false;
    }
  }, [setCamera]);

  const lockCamera = useCallback((): void => {
    if (cameraLockRef.current.locked) return;
    const scene = currentScene();
    cameraLockRef.current = { previous: camera, locked: true };
    setCamera(scene.camera, false);
  }, [camera, currentScene, setCamera]);

  const tablePoint = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
      const scene = currentScene();
      const point = canvasPoint(event.currentTarget, event.clientX, event.clientY);
      return {
        x: (point.x - scene.camera.x) / scene.camera.scale,
        y: (point.y - scene.camera.y) / scene.camera.scale,
      };
    },
    [currentScene],
  );

  const stepForDraw = useCallback((): Size => {
    const zone = currentLayout().zones[0];
    return zone === undefined ? { width: 10, height: 10 } : gridStepForZone(canvasState, zone);
  }, [canvasState, currentLayout]);

  const keyboardFreePoint = useCallback((): Point => {
    const scene = currentScene();
    const center = {
      x: (sizeRef.current.width / 2 - scene.camera.x) / scene.camera.scale,
      y: (sizeRef.current.height / 2 - scene.camera.y) / scene.camera.scale,
    };
    const step = stepForDraw();
    const current = draftRef.current;
    const index = current?.kind === "free" ? current.points.length : 0;
    const offsets = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ];
    const offset = offsets[index % offsets.length]!;
    return { x: center.x + offset.x * step.width, y: center.y + offset.y * step.height };
  }, [currentScene, stepForDraw]);

  const others = useCallback(() => currentLayout().zones.map((zone) => zone.box), [currentLayout]);
  const table = useCallback(() => {
    return { x: 0, y: 0, width: project.table.width, height: project.table.height };
  }, [project]);

  const rectangleDraft = useCallback(
    (start: Point, end: Point): RectangleDraft => {
      const raw = rectangleBetween(start, end);
      // Each corner snaps on its own, so that the first one stays where the drag began.
      const scale = currentScene().camera.scale;
      const from = snapPoint(start, others(), table(), stepForDraw(), scale);
      const result = snapPoint(end, others(), table(), stepForDraw(), scale);
      const snapped = rectangleBetween(from.point, result.point);
      return {
        kind: "rectangle",
        start,
        raw,
        shape: isClickRectangle(snapped) ? wholeMillimetres(raw) : snapped,
        guides: screenGuides(result.guides, currentScene().camera),
      };
    },
    [currentScene, others, stepForDraw, table],
  );

  const createZone = useCallback(
    (shape: ZoneShape): void => {
      draftRef.current = null;
      setDraft(null);
      let addedId: EntityId | null = null;
      const message = edit((current) => {
        const next = addZone(current, "pool", defaultZoneName(current), shape);
        addedId = next.zoneDefinitions.at(-1)?.id ?? null;
        return next;
      });
      if (message === null && addedId !== null) {
        cameraLockRef.current.locked = false;
        select({ kind: "zone", id: addedId });
        focusInspector();
        onTableToolChange("select");
        setCreatedZoneId(addedId);
      }
    },
    [edit, focusInspector, onTableToolChange, select],
  );

  const finishRectangle = useCallback((): void => {
    const current = draftRef.current;
    if (current?.kind !== "rectangle") return;
    createZone(
      isClickRectangle(current.raw) ? wholeMillimetres(cardAt(current.start)) : current.shape,
    );
  }, [createZone]);

  const finishFree = useCallback((): void => {
    const current = draftRef.current;
    if (current?.kind !== "free" || current.points.length < 3) return;
    createZone(polygonFromPoints(current.points));
  }, [createZone]);

  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (event.button !== 0 || tableTool === "select") return;
    lockCamera();
    const point = tablePoint(event);
    if (tableTool === "zone") {
      const next = rectangleDraft(point, point);
      draftRef.current = next;
      setDraft(next);
    } else {
      const current = draftRef.current;
      if (
        current?.kind === "free" &&
        current.points.length >= 3 &&
        Math.hypot(point.x - current.points[0]!.x, point.y - current.points[0]!.y) *
          currentScene().camera.scale <=
          10
      ) {
        finishFree();
        return;
      }
      const result = snapPoint(
        point,
        others(),
        table(),
        stepForDraw(),
        currentScene().camera.scale,
      );
      const next: FreeDraft = {
        kind: "free",
        points: current?.kind === "free" ? [...current.points, result.point] : [result.point],
        pointer: result.point,
        guides: screenGuides(result.guides, currentScene().camera),
      };
      draftRef.current = next;
      setDraft(next);
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    event.preventDefault();
  }

  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const current = draftRef.current;
    if (current === null) return;
    const point = tablePoint(event);
    if (current.kind === "rectangle") {
      const next = rectangleDraft(current.start, point);
      draftRef.current = next;
      setDraft(next);
      return;
    }
    const result = snapPoint(point, others(), table(), stepForDraw(), currentScene().camera.scale);
    const next: FreeDraft = {
      ...current,
      pointer: result.point,
      guides: screenGuides(result.guides, currentScene().camera),
    };
    draftRef.current = next;
    setDraft(next);
  }

  function pointerUp(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (draftRef.current?.kind === "rectangle") finishRectangle();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function pointerCancel(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (draftRef.current?.kind === "rectangle") cancelDraft();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function createCenteredCard(): void {
    if (creationPendingRef.current) return;
    focusInspector();
    creationPendingRef.current = true;
    const first = requestAnimationFrame(() => {
      const second = requestAnimationFrame(() => {
        creationPendingRef.current = false;
        if (tableToolRef.current !== "zone" || draftRef.current !== null) return;
        lockCamera();
        const scene = currentScene();
        const center = {
          x: (sizeRef.current.width / 2 - scene.camera.x) / scene.camera.scale,
          y: (sizeRef.current.height / 2 - scene.camera.y) / scene.camera.scale,
        };
        createZone(wholeMillimetres(cardAtCenter(center)));
      });
      framesRef.current.push(second);
    });
    framesRef.current.push(first);
  }

  function keyDown(event: ReactKeyboardEvent<HTMLCanvasElement>): boolean {
    if (tableTool === "select") return false;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancelDraft();
      onTableToolChange("select");
      return true;
    }
    if (tableTool === "free" && event.key === "Backspace") {
      event.preventDefault();
      event.stopPropagation();
      const current = draftRef.current;
      if (current?.kind === "free" && current.points.length > 0) {
        const next = { ...current, points: current.points.slice(0, -1) };
        draftRef.current = next;
        setDraft(next);
      }
      return true;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      if (tableTool === "free") {
        const current = draftRef.current;
        if (current?.kind === "free" && current.points.length >= 3) {
          finishFree();
          return true;
        }
        lockCamera();
        const point = keyboardFreePoint();
        const result = snapPoint(
          point,
          others(),
          table(),
          stepForDraw(),
          currentScene().camera.scale,
        );
        const next: FreeDraft = {
          kind: "free",
          points: current?.kind === "free" ? [...current.points, result.point] : [result.point],
          pointer: result.point,
          guides: screenGuides(result.guides, currentScene().camera),
        };
        draftRef.current = next;
        setDraft(next);
        return true;
      }
      if (draftRef.current?.kind === "rectangle") finishRectangle();
      else createCenteredCard();
      return true;
    }
    return false;
  }

  useEffect(() => {
    if (draftRef.current !== null) cancelDraft();
  }, [tableTool, project, state.layoutId, state.seats, cancelDraft]);

  useEffect(() => {
    if (createdZoneId === null || typeof document === "undefined") return;
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Name"]');
    input?.focus();
    input?.select();
    setCreatedZoneId(null);
  }, [createdZoneId, selection]);

  useEffect(() => {
    if (draft === null) return;
    window.addEventListener("blur", cancelDraft);
    return () => window.removeEventListener("blur", cancelDraft);
  }, [draft, cancelDraft]);

  return {
    draft,
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel,
    pointerLostCapture: pointerCancel,
    keyDown,
    updateScene,
    cancelDraft,
  };
}

export function drawingPreview(draft: DrawingDraft | null, camera: Camera): DrawingPreview | null {
  if (draft?.kind === "rectangle") {
    return {
      box: screenBox(bounds(draft.shape), camera),
      guides: draft.guides,
      open: false,
    };
  }
  if (draft?.kind === "free") {
    return {
      points: [
        ...draft.points.map((point) => screenPoint(point, camera)),
        screenPoint(draft.pointer, camera),
      ],
      guides: draft.guides,
      open: true,
    };
  }
  return null;
}
