import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { EntityId, GameState, Point, Project, ZoneShape } from "@web-bg/engine";

import { bounds } from "../../table/geometry.js";
import { hitTest } from "../../table/scene.js";
import type { Scene, SceneItem, SceneZoneItem } from "../../table/types.js";
import type { TableLayout } from "../../table/layout.js";
import type { Camera } from "../../table/camera.js";
import { canvasPoint, DRAG_THRESHOLD } from "../../table/stage/utils.js";
import type { CanvasHandle, OverlayPhase, ScreenGuides, ScreenPoint } from "../canvas/types.js";
import { useGestureSession } from "../canvas/useGestureSession.js";
import type { GestureSession } from "../canvas/useGestureSession.js";
import { useDesign } from "../context.js";
import { EditError } from "../edit.js";
import { updateZone } from "../edits/zones.js";
import { projectSelection, sameSelection, selectedZoneIds, toggle } from "../selection.js";
import type { Selection } from "../selection.js";
import { addPoint, removePoint } from "./geometry.js";
import type { SnapGuides } from "./geometry.js";
import { tablePointToShape, zoneShapeSpace } from "./coordinates.js";
import {
  applyShapeChanges,
  gridStepForZone,
  moveZonePoint,
  moveOtherPlace,
  moveSheets,
  moveZones,
  resizeOtherPlace,
  resizeSheet,
  resizeZone,
} from "./draft.js";
import type { DraftResult, ShapeChange } from "./draft.js";

type GhostTarget = { zoneId: EntityId; index: number };
type Operation =
  | { kind: "move"; zoneIds: EntityId[]; ghost?: GhostTarget }
  | { kind: "resize"; zoneId: EntityId; handle: CanvasHandle; ghost?: GhostTarget }
  | { kind: "point"; zoneId: EntityId; index: number }
  | { kind: "sheetMove"; sheetId: EntityId }
  | { kind: "sheetResize"; sheetId: EntityId; handle: CanvasHandle };

interface DraftSession extends GestureSession {
  operation: Operation;
  state: GameState;
  project: Project;
  layout: TableLayout;
  layoutId: string;
  tableSeat: string;
  camera: Camera;
  previousCamera: Camera | null;
  changes: ShapeChange[];
  cameraLocked: boolean;
}

interface DraftView {
  project: Project;
  guides: ScreenGuides;
  badge: { zoneId: EntityId; text: string } | null;
}

interface Press {
  pointerId: number;
  start: Point;
  last: Point;
  item: SceneItem | null;
  moved: boolean;
  selectedOnDown: boolean;
  session?: DraftSession;
}

function sheetSelection(item: SceneItem, point: Point): Selection | null {
  if (!("sheetId" in item)) return null;
  const rowId =
    item.kind === "sheetCell"
      ? item.rowId
      : item.kind === "sheetText" && item.rowId !== undefined
        ? item.rowId
        : item.kind === "sheet"
          ? item.rows.find(
              ({ box }) =>
                point.x >= box.x &&
                point.x <= box.x + box.width &&
                point.y >= box.y &&
                point.y <= box.y + box.height,
            )?.row.id
          : undefined;
  return rowId === undefined
    ? { kind: "sheet", id: item.sheetId }
    : { kind: "sheetRow", sheetId: item.sheetId, rowId };
}

interface GestureOptions {
  camera: Camera | null;
  setCamera: (next: Camera | null, userInitiated?: boolean) => void;
  panByPoints: (dx: number, dy: number) => void;
}

function screenGuides(guides: SnapGuides, camera: Camera): ScreenGuides {
  return {
    vertical: guides.vertical.map((x) => x * camera.scale + camera.x),
    horizontal: guides.horizontal.map((y) => y * camera.scale + camera.y),
  };
}

function sizeBadge(shape: ZoneShape): string {
  const box = bounds(shape);
  const clean = (value: number) => String(Math.round(value * 10) / 10);
  return `${clean(box.width)} × ${clean(box.height)} mm`;
}

function direction(key: string): Point | null {
  if (key === "ArrowLeft") return { x: -1, y: 0 };
  if (key === "ArrowRight") return { x: 1, y: 0 };
  if (key === "ArrowUp") return { x: 0, y: -1 };
  if (key === "ArrowDown") return { x: 0, y: 1 };
  return null;
}

/** Owns table gesture sessions and drafts; the stage only supplies scene data. */
export function useZoneGestures({ camera, setCamera, panByPoints }: GestureOptions) {
  const {
    state,
    project,
    selection,
    select,
    edit,
    duplicate,
    requestDelete,
    layoutId,
    tableSeat,
    tableTool,
  } = useDesign();
  const canvasState = state.canvasState;
  const layoutRef = useRef<TableLayout | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const pressRef = useRef<Press | null>(null);
  const [draft, setDraft] = useState<DraftView | null>(null);
  const [dragging, setDragging] = useState(false);
  const [selectedPoint, setSelectedPoint] = useState<{
    zoneId: EntityId;
    index: number;
  } | null>(null);
  const [selectedGhost, setSelectedGhost] = useState<GhostTarget | null>(null);
  const ghostSelectionRef = useRef(false);
  const [hovered, setHovered] = useState<string | null>(null);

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

  const handleCancel = useCallback(
    (session: DraftSession): void => {
      if (session.cameraLocked === true) setCamera(session.previousCamera, false);
      pressRef.current = null;
      setDraft(null);
      setDragging(false);
    },
    [setCamera],
  );
  const sessionController = useGestureSession<DraftSession>({
    project,
    edit,
    onCancel: handleCancel,
  });
  const dragRef = sessionController.sessionRef;
  const cancelSession = useCallback(
    (): void => sessionController.cancel(),
    [sessionController.cancel],
  );

  function beginSession(operation: Operation): DraftSession | null {
    if (dragRef.current !== null) return null;
    const layout = currentLayout();
    const scene = currentScene();
    if (operation.kind === "move" && operation.zoneIds.length === 0) return null;
    if (operation.kind === "sheetMove" || operation.kind === "sheetResize") {
      if (!layout.sheets.some((sheet) => sheet.id === operation.sheetId)) return null;
    } else if (operation.kind === "move" && operation.ghost !== undefined) {
      const ghost = layout.zones.find((candidate) => candidate.zoneId === operation.ghost?.zoneId);
      if (ghost?.ghost?.index !== operation.ghost.index) return null;
    } else if (operation.kind === "resize" && operation.ghost !== undefined) {
      const ghost = layout.zones.find((candidate) => candidate.zoneId === operation.ghost?.zoneId);
      if (ghost?.ghost?.index !== operation.ghost.index) return null;
    } else if (operation.kind !== "move") {
      const zone = layout.zones.find((candidate) => candidate.definition.id === operation.zoneId);
      if (zone === undefined) return null;
      if (operation.kind === "point" && zone.definition.shape.kind !== "polygon") return null;
      if (zoneShapeSpace(zone) === null) return null;
    }
    const session: DraftSession = {
      operation,
      state: canvasState,
      project,
      layout,
      layoutId,
      tableSeat,
      camera: scene.camera,
      previousCamera: camera,
      changes: [],
      cameraLocked: false,
    };
    setDragging(true);
    return sessionController.begin(session);
  }

  function beginMove(zoneIds = selectedZoneIds(selection), ghost?: GhostTarget): DraftSession | null {
    return beginSession({ kind: "move", zoneIds, ...(ghost === undefined ? {} : { ghost }) });
  }

  function stepFor(session: DraftSession) {
    if (session.operation.kind === "sheetMove" || session.operation.kind === "sheetResize") {
      return session.state.project.table.snapGrid ?? { width: 1, height: 1 };
    }
    const zoneId =
      session.operation.kind === "move" ? session.operation.zoneIds[0] : session.operation.zoneId;
    const zone = session.layout.zones.find((candidate) => candidate.definition.id === zoneId);
    return zone === undefined ? { width: 1, height: 1 } : gridStepForZone(session.state, zone);
  }

  function updateSession(
    session: DraftSession,
    result: DraftResult,
    badge: DraftView["badge"],
  ): void {
    if (dragRef.current !== session) return;
    if (!session.cameraLocked) {
      session.cameraLocked = true;
      setCamera(session.camera, false);
    }
    session.changes = result.changes;
    setDraft({
      project: applyShapeChanges(session.project, result.changes),
      guides: screenGuides(result.guides, session.camera),
      badge,
    });
  }

  function tableDelta(session: DraftSession, delta: Point): Point {
    return { x: delta.x / session.camera.scale, y: delta.y / session.camera.scale };
  }

  function updateMove(session: DraftSession, delta: Point): void {
    if (session.operation.kind === "sheetMove") {
      const result = moveSheets(
        session.project,
        session.layout,
        [session.operation.sheetId],
        tableDelta(session, delta),
        { step: stepFor(session), scale: session.camera.scale },
      );
      updateSession(session, result, null);
      return;
    }
    if (session.operation.kind === "move" && session.operation.ghost !== undefined) {
      const ghostTarget = session.operation.ghost;
      const ghost = session.layout.zones.find(
        (candidate) => candidate.zoneId === ghostTarget.zoneId,
      );
      if (ghost === undefined) return;
      const result = moveOtherPlace(
        session.project,
        session.layout,
        ghost,
        tableDelta(session, delta),
        { step: stepFor(session), scale: session.camera.scale },
      );
      updateSession(session, result, null);
      return;
    }
    if (session.operation.kind !== "move") return;
    const result = moveZones(
      session.project,
      session.layout,
      session.operation.zoneIds,
      tableDelta(session, delta),
      { step: stepFor(session), scale: session.camera.scale },
    );
    updateSession(session, result, null);
  }

  function updateResize(session: DraftSession, delta: Point): void {
    if (session.operation.kind === "resize" && session.operation.ghost !== undefined) {
      const ghostTarget = session.operation.ghost;
      const ghost = session.layout.zones.find(
        (candidate) => candidate.zoneId === ghostTarget.zoneId,
      );
      if (ghost === undefined) return;
      const result = resizeOtherPlace(
        session.project,
        session.layout,
        ghost,
        session.operation.handle,
        tableDelta(session, delta),
        { step: stepFor(session), scale: session.camera.scale },
      );
      const change = result.changes[0];
      updateSession(
        session,
        result,
        change?.otherPlace === undefined
          ? null
          : {
              zoneId: ghost.zoneId,
              text: sizeBadge({ kind: "rectangle", ...change.otherPlace.rectangle }),
            },
      );
      return;
    }
    if (session.operation.kind === "sheetResize") {
      const result = resizeSheet(
        session.project,
        session.layout,
        session.operation.sheetId,
        session.operation.handle,
        tableDelta(session, delta),
        { step: stepFor(session), scale: session.camera.scale },
      );
      const change = result.changes[0];
      updateSession(
        session,
        result,
        change === undefined
          ? null
          : { zoneId: session.operation.sheetId, text: sizeBadge(change.shape) },
      );
      return;
    }
    if (session.operation.kind !== "resize") return;
    const result = resizeZone(
      session.project,
      session.layout,
      session.operation.zoneId,
      session.operation.handle,
      tableDelta(session, delta),
      { step: stepFor(session), scale: session.camera.scale },
    );
    const change = result.changes[0];
    updateSession(
      session,
      result,
      change === undefined
        ? null
        : { zoneId: session.operation.zoneId, text: sizeBadge(change.shape) },
    );
  }

  function updatePoint(session: DraftSession, delta: Point): void {
    if (session.operation.kind !== "point") return;
    const result = moveZonePoint(
      session.project,
      session.layout,
      session.operation.zoneId,
      session.operation.index,
      tableDelta(session, delta),
      { step: stepFor(session), scale: session.camera.scale },
    );
    const change = result.changes[0];
    updateSession(
      session,
      result,
      change === undefined
        ? null
        : { zoneId: session.operation.zoneId, text: sizeBadge(change.shape) },
    );
  }

  function commitSession(session: DraftSession): void {
    if (dragRef.current !== session) return;
    const changes = session.changes;
    pressRef.current = null;
    // Keep the drag camera locked so the table does not jump under the pointer.
    sessionController.commit(session, (current) => applyShapeChanges(current, changes), {
      onCommit: () => {
        setDraft(null);
        setDragging(false);
      },
    });
  }

  function selectItem(item: SceneItem | null, shift: boolean, point: Point): void {
    if (item === null) {
      setSelectedGhost(null);
      select(projectSelection);
      return;
    }
    if (item.kind === "piece" && item.piece.componentId !== null) {
      setSelectedGhost(null);
      select({ kind: "placed", id: item.piece.componentId }, shift);
      return;
    }
    const sheet = sheetSelection(item, point);
    if (sheet !== null) {
      select(sheet, shift);
      return;
    }
    if (!("zoneId" in item)) return;
    const zone = currentLayout().zones.find((candidate) => candidate.zoneId === item.zoneId);
    if (zone !== undefined) select({ kind: "zone", id: zone.definition.id }, shift);
  }

  const pointFor = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>): Point =>
      canvasPoint(event.currentTarget, event.clientX, event.clientY),
    [],
  );

  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (event.button !== 0 || dragRef.current !== null) return;
    const point = pointFor(event);
    const scene = currentScene();
    const layout = currentLayout();
    let item = hitTest(scene, point);
    if (item?.kind === "piece") {
      const piece = item;
      const zone = layout.zones.find((candidate) => candidate.zoneId === piece.piece.zoneId);
      const zoneSelected =
        selection.kind === "zone" &&
        zone !== undefined &&
        selectedZoneIds(selection).includes(zone.definition.id);
      if (event.altKey || zoneSelected) {
        const zoneItem = scene.items.find(
          (candidate): candidate is SceneZoneItem =>
            candidate.kind === "zone" && candidate.zoneId === piece.piece.zoneId,
        );
        if (zoneItem !== undefined) item = zoneItem;
      }
    }
    let session: DraftSession | null = null;
    let selectedOnDown = false;
    if (item !== null && "sheetId" in item) {
      const requested = sheetSelection(item, point) ?? {
        kind: "sheet" as const,
        id: item.sheetId,
      };
      selectedOnDown = sameSelection(selection, requested);
      if (!selectedOnDown) {
        select(event.shiftKey ? toggle(selection, requested) : requested);
      }
      session = beginSession({ kind: "sheetMove", sheetId: item.sheetId });
    }
    if (item !== null && "zoneId" in item) {
      const zone = layout.zones.find((candidate) => candidate.zoneId === item.zoneId);
      if (zone !== undefined) {
        const requested: Selection = { kind: "zone", id: zone.definition.id };
        selectedOnDown = selectedZoneIds(selection).includes(zone.definition.id);
        const next = selectedOnDown
          ? selection
          : event.shiftKey
            ? toggle(selection, requested)
            : requested;
        if (!selectedOnDown) select(next);
        const ghost =
          zone.ghost === undefined
            ? undefined
            : { zoneId: zone.zoneId, index: zone.ghost.index };
        ghostSelectionRef.current = ghost !== undefined;
        setSelectedGhost(ghost ?? null);
        session = beginMove(selectedZoneIds(next), ghost);
      }
    }
    pressRef.current = {
      pointerId: event.pointerId,
      start: point,
      last: point,
      item,
      moved: false,
      selectedOnDown,
      ...(session === null ? {} : { session }),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    event.preventDefault();
  }

  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const point = pointFor(event);
    const press = pressRef.current;
    if (press === null || press.pointerId !== event.pointerId) {
      setHovered(hitTest(currentScene(), point)?.id ?? null);
      return;
    }
    const distance = Math.hypot(point.x - press.start.x, point.y - press.start.y);
    if (!press.moved && distance < DRAG_THRESHOLD) return;
    press.moved = true;
    if (press.session !== undefined) {
      updateMove(press.session, { x: point.x - press.start.x, y: point.y - press.start.y });
    } else if (press.item === null) {
      panByPoints(point.x - press.last.x, point.y - press.last.y);
    }
    press.last = point;
  }

  function pointerUp(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const press = pressRef.current;
    if (press === null || press.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    pressRef.current = null;
    if (press.session !== undefined) {
      if (press.moved) {
        commitSession(press.session);
        if (press.item !== null && "sheetId" in press.item) {
          select({ kind: "sheet", id: press.item.sheetId });
        }
      } else {
        dragRef.current = null;
        setDraft(null);
        setDragging(false);
        if (press.selectedOnDown) {
          selectItem(
            press.item ?? hitTest(currentScene(), pointFor(event)),
            event.shiftKey,
            pointFor(event),
          );
        }
      }
      return;
    }
    if (!press.moved) {
      selectItem(
        press.item ?? hitTest(currentScene(), pointFor(event)),
        event.shiftKey,
        pointFor(event),
      );
    }
  }

  function pointerCancel(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (pressRef.current?.session !== undefined) cancelSession();
    else pressRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function pointerLeave(): void {
    if (pressRef.current === null) setHovered(null);
  }

  function keyboardSheetMove(delta: Point, shift: boolean): void {
    if ((selection.kind !== "sheet" && selection.kind !== "sheetRow") || dragRef.current !== null) {
      return;
    }
    const layout = currentLayout();
    const scene = currentScene();
    const sheetId = selection.kind === "sheet" ? selection.id : selection.sheetId;
    const sheet = layout.sheets.find((candidate) => candidate.id === sheetId);
    if (sheet === undefined) return;
    const step = canvasState.project.table.snapGrid ?? { width: 1, height: 1 };
    const result = moveSheets(
      project,
      layout,
      [sheet.id],
      { x: delta.x * (shift ? 1 : step.width), y: delta.y * (shift ? 1 : step.height) },
      { step, scale: scene.camera.scale, snap: false },
    );
    edit((current) => applyShapeChanges(current, result.changes), "table-sheet-arrows");
  }

  function keyboardSheetResize(
    sheetId: EntityId,
    handle: CanvasHandle,
    delta: Point,
    shift: boolean,
  ): void {
    if (dragRef.current !== null) return;
    const layout = currentLayout();
    const scene = currentScene();
    if (!layout.sheets.some((sheet) => sheet.id === sheetId)) return;
    const step = canvasState.project.table.snapGrid ?? { width: 1, height: 1 };
    const result = resizeSheet(
      project,
      layout,
      sheetId,
      handle,
      {
        x: Math.sign(delta.x) * (shift ? 1 : step.width),
        y: Math.sign(delta.y) * (shift ? 1 : step.height),
      },
      { step, scale: scene.camera.scale, snap: false },
    );
    edit(
      (current) => applyShapeChanges(current, result.changes),
      `table-sheet-resize-${sheetId}-${handle}-arrows`,
    );
  }

  function keyboardMove(delta: Point, shift: boolean): void {
    if (selection.kind === "sheet" || selection.kind === "sheetRow") {
      keyboardSheetMove(delta, shift);
      return;
    }
    if (selection.kind !== "zone" || dragRef.current !== null) return;
    const layout = currentLayout();
    const scene = currentScene();
    const ids = selectedZoneIds(selection);
    const primary = layout.zones.find((zone) => zone.definition.id === ids[0]);
    if (primary === undefined) return;
    const step = gridStepForZone(canvasState, primary);
    const movement = {
      x: delta.x * (shift ? 1 : step.width),
      y: delta.y * (shift ? 1 : step.height),
    };
    if (selectedGhost !== null) {
      const ghost = layout.zones.find((zone) => zone.zoneId === selectedGhost.zoneId);
      if (ghost !== undefined) {
        const result = moveOtherPlace(project, layout, ghost, movement, {
          step,
          scale: scene.camera.scale,
          snap: false,
        });
        edit((current) => applyShapeChanges(current, result.changes), "table-ghost-arrows");
        return;
      }
    }
    const result = moveZones(project, layout, ids, movement, {
      step,
      scale: scene.camera.scale,
      snap: false,
    });
    edit((current) => applyShapeChanges(current, result.changes), "table-zone-arrows");
  }

  function keyboardPoint(zoneId: EntityId, index: number, delta: Point, shift: boolean): void {
    if (dragRef.current !== null) return;
    const layout = currentLayout();
    const scene = currentScene();
    const zone = layout.zones.find((candidate) => candidate.definition.id === zoneId);
    if (zone === undefined) return;
    const step = gridStepForZone(canvasState, zone);
    const movement = {
      x: delta.x * (shift ? 1 : step.width),
      y: delta.y * (shift ? 1 : step.height),
    };
    const result = moveZonePoint(project, layout, zoneId, index, movement, {
      step,
      scale: scene.camera.scale,
      snap: false,
    });
    const message = edit(
      (current) => applyShapeChanges(current, result.changes),
      `table-point-${zoneId}-${index}-arrows`,
    );
    if (message === null) setSelectedPoint({ zoneId, index });
  }

  function keyboardResize(
    zoneId: EntityId,
    handle: CanvasHandle,
    delta: Point,
    shift: boolean,
    ghostTarget?: GhostTarget,
  ): void {
    if (dragRef.current !== null) return;
    const layout = currentLayout();
    const scene = currentScene();
    const target = ghostTarget ?? selectedGhost;
    const zone = target === null || target === undefined
      ? layout.zones.find((candidate) => candidate.definition.id === zoneId)
      : layout.zones.find((candidate) => candidate.zoneId === target.zoneId);
    if (zone === undefined) return;
    const step = gridStepForZone(canvasState, zone);
    const movement = {
      x: Math.sign(delta.x) * (shift ? 1 : step.width),
      y: Math.sign(delta.y) * (shift ? 1 : step.height),
    };
    const result = target === null || target === undefined
      ? resizeZone(project, layout, zoneId, handle, movement, {
          step,
          scale: scene.camera.scale,
          snap: false,
        })
      : resizeOtherPlace(project, layout, zone, handle, movement, {
          step,
          scale: scene.camera.scale,
          snap: false,
        });
    edit(
      (current) => applyShapeChanges(current, result.changes),
      `table-resize-${zoneId}-${handle}-arrows`,
    );
  }

  function overlayResize(
    zoneId: EntityId,
    handle: CanvasHandle,
    delta: Point,
    phase: OverlayPhase,
    shift = false,
    ghostTarget?: GhostTarget,
  ): void {
    if (phase === "start") {
      beginSession({
        kind: "resize",
        zoneId,
        handle,
        ...(ghostTarget === undefined ? {} : { ghost: ghostTarget }),
      });
      return;
    }
    if (phase === "key") {
      keyboardResize(zoneId, handle, delta, shift, ghostTarget);
      return;
    }
    const session = dragRef.current;
    if (session?.operation.kind !== "resize" || session.operation.zoneId !== zoneId) return;
    if (session.operation.handle !== handle) return;
    if (
      ghostTarget !== undefined &&
      (session.operation.ghost?.zoneId !== ghostTarget.zoneId ||
        session.operation.ghost.index !== ghostTarget.index)
    ) {
      return;
    }
    if (phase === "draft") updateResize(session, delta);
    if (phase === "commit") commitSession(session);
    if (phase === "cancel") cancelSession();
  }

  function sheetOverlayResize(
    sheetId: EntityId,
    handle: CanvasHandle,
    delta: Point,
    phase: OverlayPhase,
    shift = false,
  ): void {
    if (phase === "start") {
      beginSession({ kind: "sheetResize", sheetId, handle });
      return;
    }
    if (phase === "key") {
      keyboardSheetResize(sheetId, handle, delta, shift);
      return;
    }
    const session = dragRef.current;
    if (
      session?.operation.kind !== "sheetResize" ||
      session.operation.sheetId !== sheetId ||
      session.operation.handle !== handle
    ) {
      return;
    }
    if (phase === "draft") updateResize(session, delta);
    if (phase === "commit") commitSession(session);
    if (phase === "cancel") cancelSession();
  }

  function overlayPointMove(
    zoneId: EntityId,
    index: number,
    delta: Point,
    phase: OverlayPhase,
    shift = false,
  ): void {
    if (phase === "start") {
      beginSession({ kind: "point", zoneId, index });
      return;
    }
    if (phase === "key") {
      keyboardPoint(zoneId, index, delta, shift);
      return;
    }
    const session = dragRef.current;
    if (
      session?.operation.kind !== "point" ||
      session.operation.zoneId !== zoneId ||
      session.operation.index !== index
    )
      return;
    if (phase === "draft") updatePoint(session, delta);
    if (phase === "commit") commitSession(session);
    if (phase === "cancel") cancelSession();
  }

  function addPointAt(zoneId: EntityId, edge: number, point: ScreenPoint): void {
    if (dragRef.current !== null) return;
    const layout = currentLayout();
    const scene = currentScene();
    const zone = layout.zones.find((candidate) => candidate.definition.id === zoneId);
    if (zone?.definition.shape.kind !== "polygon") return;
    const space = zoneShapeSpace(zone);
    if (space === null) return;
    const tablePoint = {
      x: (point.x - scene.camera.x) / scene.camera.scale,
      y: (point.y - scene.camera.y) / scene.camera.scale,
    };
    const shapePoint = tablePointToShape(tablePoint, space);
    const message = edit((current) => {
      const definition = current.zoneDefinitions.find((candidate) => candidate.id === zoneId);
      if (definition?.shape.kind !== "polygon") {
        throw new EditError("Choose a free shape to edit.");
      }
      return updateZone(current, zoneId, {
        shape: {
          kind: "polygon",
          points: addPoint(definition.shape.points, shapePoint, edge + 1),
        },
      });
    }, "table-point-add");
    if (message === null) setSelectedPoint({ zoneId, index: edge + 1 });
  }

  function removePointAt(zoneId: EntityId, index: number): void {
    if (dragRef.current !== null) return;
    const message = edit((current) => {
      const definition = current.zoneDefinitions.find((candidate) => candidate.id === zoneId);
      if (definition?.shape.kind !== "polygon") {
        throw new EditError("Choose a free shape to edit.");
      }
      return updateZone(current, zoneId, {
        shape: {
          kind: "polygon",
          points: removePoint(definition.shape.points, index),
        },
      });
    }, "table-point-remove");
    if (message === null) setSelectedPoint(null);
  }

  function keyDown(event: ReactKeyboardEvent<HTMLCanvasElement>): boolean {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (dragRef.current !== null) cancelSession();
      else {
        setSelectedPoint(null);
        select(projectSelection);
      }
      return true;
    }
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && key === "z") {
      if (dragRef.current !== null) {
        event.preventDefault();
        event.stopPropagation();
        return true;
      }
      return false;
    }
    if (mod && key === "d") {
      event.preventDefault();
      event.stopPropagation();
      if (dragRef.current === null) duplicate();
      return true;
    }
    if (event.key === "Delete") {
      event.preventDefault();
      event.stopPropagation();
      if (dragRef.current !== null) return true;
      if (selectedPoint !== null) removePointAt(selectedPoint.zoneId, selectedPoint.index);
      else requestDelete();
      return true;
    }
    const delta = direction(event.key);
    if (delta !== null) {
      event.preventDefault();
      event.stopPropagation();
      if (dragRef.current !== null) return true;
      if (selection.kind === "project") {
        panByPoints(delta.x * 20, delta.y * 20);
        return true;
      }
      if (selection.kind === "sheet" || selection.kind === "sheetRow") {
        keyboardSheetMove(delta, event.shiftKey);
        return true;
      }
      if (selection.kind !== "zone" && selectedPoint === null) return false;
      if (selectedPoint !== null) {
        keyboardPoint(selectedPoint.zoneId, selectedPoint.index, delta, event.shiftKey);
      } else keyboardMove(delta, event.shiftKey);
      return true;
    }
    return false;
  }

  useEffect(() => {
    setSelectedPoint(null);
    if (!ghostSelectionRef.current) setSelectedGhost(null);
    ghostSelectionRef.current = false;
  }, [selection]);

  useEffect(() => {
    if (dragRef.current !== null) cancelSession();
  }, [tableTool, cancelSession]);

  useEffect(() => {
    setSelectedGhost(null);
    const session = dragRef.current;
    if (session === null) return;
    if (layoutId !== session.layoutId || tableSeat !== session.tableSeat) cancelSession();
  }, [layoutId, tableSeat, cancelSession, dragRef]);

  useEffect(() => {
    if (!dragging) return;
    const suppress = (event: KeyboardEvent): void => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (event.key === "Delete" || (mod && (key === "d" || key === "z"))) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", suppress, { capture: true });
    return () => window.removeEventListener("keydown", suppress, { capture: true });
  }, [dragging]);

  return {
    displayProject: draft?.project ?? project,
    draft,
    dragging,
    hovered,
    selectedPoint,
    updateScene,
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel,
    pointerLostCapture: pointerCancel,
    pointerLeave,
    keyDown,
    overlayResize,
    sheetOverlayResize,
    overlayPointMove,
    addPointAt,
    removePointAt,
    selectPoint: (zoneId: EntityId, index: number) => setSelectedPoint({ zoneId, index }),
    cancelSession,
  };
}
