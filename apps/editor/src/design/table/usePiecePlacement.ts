import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type {
  CellAddress,
  ComponentInstance,
  EntityId,
  GameState,
  Point,
  Project,
} from "@web-bg/engine";

import { hitTest } from "../../table/scene.js";
import type { Scene, ScenePieceItem, SceneZoneItem } from "../../table/types.js";
import type { TableLayout } from "../../table/layout.js";
import type { Camera } from "../../table/camera.js";
import { canvasPoint, DRAG_THRESHOLD } from "../../table/stage/utils.js";
import { useDesign } from "../context.js";
import { EditError } from "../edit.js";
import { defaultZoneName } from "../tree/actions.js";
import { addZone } from "../edits/zones.js";
import { moveOnTable, placeOnTable } from "../edits/table.js";
import { readComponentDrag, COMPONENT_MIME } from "../../dragTypes.js";
import { readPicture } from "../../assets.js";
import type { PictureInput } from "../../assets.js";
import { addCardPicture, addPiecePicture } from "../edits/pictures.js";
import { selectedZoneIds } from "../selection.js";
import {
  emptyZoneShape,
  nextZone,
  pieceCoversZone,
  pieceForDrag,
  placeForZone,
  targetAtPoint,
} from "./placement.js";
import type { PlacementTarget } from "./placement.js";

interface PieceDrag {
  item: ScenePieceItem;
  point: Point;
  placed: boolean;
  state: GameState;
  project: Project;
  definitionId: EntityId;
  placedId?: EntityId;
  layoutId: string;
  tableSeat: string;
  target: PlacementTarget | null;
}

interface Press {
  pointerId: number;
  start: Point;
  last: Point;
  item: ScenePieceItem;
  moved: boolean;
}

interface PlacementOptions {
  camera: Camera | null;
  setCamera: (next: Camera | null, userInitiated?: boolean) => void;
}

function screenPoint(point: Point, camera: Camera): Point {
  return { x: point.x * camera.scale + camera.x, y: point.y * camera.scale + camera.y };
}

/** Owns placed-piece and tree-piece placement gestures. */
export function usePiecePlacement({ camera, setCamera }: PlacementOptions) {
  const { state, project, selection, select, edit, layoutId, tableSeat, tableTool } = useDesign();
  const canvasState = state.canvasState;
  const layoutRef = useRef<TableLayout | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const dragRef = useRef<PieceDrag | null>(null);
  const pressRef = useRef<Press | null>(null);
  const cameraLockRef = useRef<{ previous: Camera | null; locked: boolean }>({
    previous: null,
    locked: false,
  });
  const [drag, setDrag] = useState<PieceDrag | null>(null);
  const [targets, setTargets] = useState<{ zoneId: EntityId; cell: CellAddress | null }[]>([]);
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

  const clearDrag = useCallback(
    (restoreCamera: boolean): void => {
      dragRef.current = null;
      pressRef.current = null;
      setDrag(null);
      setTargets([]);
      setHovered(null);
      if (restoreCamera && cameraLockRef.current.locked) {
        setCamera(cameraLockRef.current.previous, false);
        cameraLockRef.current.locked = false;
      } else if (!restoreCamera) cameraLockRef.current.locked = false;
    },
    [setCamera],
  );

  const lockCamera = useCallback((): void => {
    if (cameraLockRef.current.locked) return;
    const scene = currentScene();
    cameraLockRef.current = { previous: camera, locked: true };
    setCamera(scene.camera, false);
  }, [camera, currentScene, setCamera]);

  const tablePoint = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement> | ReactDragEvent<HTMLCanvasElement>): Point => {
      const scene = currentScene();
      const point = canvasPoint(event.currentTarget, event.clientX, event.clientY);
      return {
        x: (point.x - scene.camera.x) / scene.camera.scale,
        y: (point.y - scene.camera.y) / scene.camera.scale,
      };
    },
    [currentScene],
  );

  const updateTarget = useCallback(
    (drag: PieceDrag, point: Point): PieceDrag => {
      const target = targetAtPoint(currentScene(), point);
      setHovered(target?.item.id ?? null);
      setTargets(target === null ? [] : [{ zoneId: target.zoneId, cell: target.cell }]);
      return { ...drag, point, target };
    },
    [currentScene],
  );

  const showDrag = useCallback(
    (next: PieceDrag): void => {
      dragRef.current = next;
      setDrag(next);
      setTargets(
      next.target === null ? [] : [{ zoneId: next.target.zoneId, cell: next.target.cell }],
    );
    },
    [],
  );

  const beginPlaced = useCallback(
    (item: ScenePieceItem, event: ReactPointerEvent<HTMLCanvasElement>): boolean => {
      const scene = currentScene();
      const top = pieceForDrag(scene, currentLayout(), item);
      if (top === null) return false;
      const componentId = top?.piece.componentId;
      if (top === undefined || componentId == null) return false;
      const component = canvasState.components.find((candidate) => candidate.id === componentId);
      if (component === undefined) return false;
      lockCamera();
      select({ kind: "placed", id: componentId });
      const point = screenPoint(tablePoint(event), scene.camera);
      const next: PieceDrag = {
        item: top,
        point,
        placed: true,
        state: canvasState,
        project,
        definitionId: component.definitionId,
        placedId: componentId,
        layoutId,
        tableSeat,
        target: null,
      };
      pressRef.current = {
        pointerId: event.pointerId,
        start: point,
        last: point,
        item: top,
        moved: false,
      };
      showDrag(next);
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.focus();
      event.preventDefault();
      return true;
    },
    [canvasState, currentScene, lockCamera, project, select, showDrag, tablePoint],
  );

  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>): boolean {
    if (tableTool !== "select" || event.button !== 0 || dragRef.current !== null) return false;
    const item = hitTest(
      currentScene(),
      canvasPoint(event.currentTarget, event.clientX, event.clientY),
    );
    if (item?.kind !== "piece") return false;
    const zone = currentLayout().zones.find((candidate) => candidate.zoneId === item.piece.zoneId);
    const zoneSelected =
      selection.kind === "zone" &&
      zone !== undefined &&
      selectedZoneIds(selection).includes(zone.definition.id);
    if (event.altKey || (zoneSelected && pieceCoversZone(canvasState, currentLayout(), item))) {
      return false;
    }
    return beginPlaced(item, event);
  }

  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>): boolean {
    const current = dragRef.current;
    const press = pressRef.current;
    if (current === null || press === null || press.pointerId !== event.pointerId) return false;
    const point = screenPoint(tablePoint(event), currentScene().camera);
    const distance = Math.hypot(point.x - press.start.x, point.y - press.start.y);
    if (!press.moved && distance < DRAG_THRESHOLD) return true;
    press.moved = true;
    const next = updateTarget(current, point);
    press.last = point;
    showDrag(next);
    return true;
  }

  function placeDefinition(definitionId: EntityId, target: PlacementTarget): void {
    const layout = currentLayout();
    const place = placeForZone(layout, target, tableSeat, project, layoutId);
    let placedId: EntityId | null = null;
    const message = edit((current) => {
      const next = placeOnTable(current, layoutId, definitionId, place);
      placedId =
        next.layouts.find((candidate) => candidate.id === layoutId)?.components.at(-1)?.id ?? null;
      return next;
    });
    if (message === null && placedId !== null) select({ kind: "placed", id: placedId });
    clearDrag(false);
  }

  function movePlaced(target: PlacementTarget): void {
    const current = dragRef.current;
    if (current?.placedId === undefined) return;
    const place = placeForZone(currentLayout(), target, tableSeat, project, layoutId);
    const placedId = current.placedId;
    const message = edit((currentProject) =>
      moveOnTable(currentProject, layoutId, placedId, place),
    );
    if (message === null) select({ kind: "placed", id: placedId });
    clearDrag(false);
  }

  function createEmptyZone(definitionId: EntityId, point: Point): void {
    const definition = project.componentDefinitions.find((piece) => piece.id === definitionId);
    if (definition === undefined) return;
    const shape = emptyZoneShape(definition, point);
    let placedId: EntityId | null = null;
    const message = edit((current) => {
      const withZone = addZone(current, "row", defaultZoneName(current), shape);
      const zone = withZone.layouts.find((candidate) => candidate.id === layoutId)?.zones.at(-1);
      if (zone === undefined) throw new EditError("Choose a zone for the piece.");
      const next = placeOnTable(withZone, layoutId, definitionId, { zoneId: zone.id, cell: null });
      placedId =
        next.layouts.find((candidate) => candidate.id === layoutId)?.components.at(-1)?.id ?? null;
      return next;
    });
    if (message === null && placedId !== null) select({ kind: "placed", id: placedId });
    clearDrag(false);
  }

  function pointerUp(event: ReactPointerEvent<HTMLCanvasElement>): boolean {
    const current = dragRef.current;
    const press = pressRef.current;
    if (current === null || press === null || press.pointerId !== event.pointerId) return false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (press.moved && current.target !== null) {
      if (current.placed) movePlaced(current.target);
      else placeDefinition(current.definitionId, current.target);
    } else if (!press.moved && current.placedId !== undefined) {
      select({ kind: "placed", id: current.placedId });
      clearDrag(true);
    } else clearDrag(true);
    return true;
  }

  function pointerCancel(event: ReactPointerEvent<HTMLCanvasElement>): boolean {
    if (dragRef.current === null) return false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    clearDrag(true);
    return true;
  }

  function refuse(message: string): void {
    edit(() => {
      throw new EditError(message);
    });
  }

  async function dropPicture(event: ReactDragEvent<HTMLCanvasElement>): Promise<void> {
    const files = event.dataTransfer.files;
    if (files.length !== 1) {
      refuse("Drop one picture at a time.");
      return;
    }
    const file = files[0];
    if (file === undefined) return;
    const item = hitTest(
      currentScene(),
      canvasPoint(event.currentTarget, event.clientX, event.clientY),
    );
    const componentId = item?.kind === "piece" ? item.piece.componentId : null;
    if (componentId == null) {
      refuse("Drop the picture on a visible board or card.");
      return;
    }
    const component = canvasState.components.find((candidate) => candidate.id === componentId);
    const definition = project.componentDefinitions.find(
      (candidate) => candidate.id === component?.definitionId,
    );
    if (definition === undefined) {
      refuse("Drop the picture on a visible board or card.");
      return;
    }
    const side =
      item?.kind === "piece" && item.piece.back !== null
        ? "back"
        : item?.kind === "piece"
          ? item.piece.face
          : "front";
    let picture: PictureInput;
    try {
      picture = await readPicture(file);
    } catch (cause) {
      refuse(cause instanceof Error ? cause.message : "This picture could not be read.");
      return;
    }
    edit((current) => {
      const currentDefinition = current.componentDefinitions.find(
        (candidate) => candidate.id === definition.id,
      );
      if (currentDefinition?.type === "card") {
        return addCardPicture(current, currentDefinition.id, side, picture);
      }
      if (currentDefinition?.type === "board") {
        return addPiecePicture(current, currentDefinition.id, picture);
      }
      throw new EditError("This piece does not have a picture.");
    });
  }

  function dragOver(event: ReactDragEvent<HTMLCanvasElement>): void {
    if (tableTool !== "select") return;
    if (Array.from(event.dataTransfer.types).includes("Files")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      return;
    }
    const hasComponent = Array.from(event.dataTransfer.types).includes(COMPONENT_MIME);
    if (!hasComponent && dragRef.current === null) return;
    event.preventDefault();
    const definitionId = readComponentDrag(event.dataTransfer);
    if (definitionId === null) return;
    const definition = project.componentDefinitions.find((piece) => piece.id === definitionId);
    if (definition === undefined) return;
    const point = tablePoint(event);
    const scene = currentScene();
    const screen = screenPoint(point, scene.camera);
    const width = definition.size.width * scene.camera.scale;
    const height = definition.size.height * scene.camera.scale;
    const component: ComponentInstance = {
      id: "__design_drag__",
      definitionId,
      zoneId: "__design_drag__",
      position: 0,
      cell: null,
      state: null,
      owner: null,
      attributes: [],
      childZoneIds: [],
    };
    const ghostState: GameState = {
      ...canvasState,
      components: [...canvasState.components, component],
    };
    const box = { x: screen.x - width / 2, y: screen.y - height / 2, width, height };
    const item: ScenePieceItem = {
      kind: "piece",
      id: "piece:__design_drag__",
      piece: {
        key: "__design_drag__",
        componentId: component.id,
        zoneId: component.zoneId,
        box,
        face: "front",
        cell: null,
        back: null,
        top: true,
      },
      box,
      tray: false,
      opacity: 0.85,
    };
    const next: PieceDrag = {
      item,
      point: screen,
      placed: false,
      state: ghostState,
      project,
      definitionId,
      layoutId,
      tableSeat,
      target: null,
    };
    lockCamera();
    showDrag(updateTarget(next, screen));
    const target = targetAtPoint(scene, screen);
    event.dataTransfer.dropEffect =
      target === null && currentLayout().zones.length > 0 ? "none" : "copy";
  }

  function drop(event: ReactDragEvent<HTMLCanvasElement>): void {
    if (tableTool !== "select") return;
    event.preventDefault();
    if (Array.from(event.dataTransfer.types).includes("Files")) {
      void dropPicture(event);
      return;
    }
    const definitionId = readComponentDrag(event.dataTransfer);
    if (definitionId === null) {
      clearDrag(true);
      return;
    }
    const point = tablePoint(event);
    const target = targetAtPoint(currentScene(), screenPoint(point, currentScene().camera));
    if (target === null && currentLayout().zones.length > 0) {
      clearDrag(true);
      return;
    }
    if (target === null) createEmptyZone(definitionId, point);
    else placeDefinition(definitionId, target);
  }

  function dragLeave(): void {
    if (dragRef.current?.placed === false) clearDrag(true);
  }

  function keyDown(event: ReactKeyboardEvent<HTMLCanvasElement>): boolean {
    if (event.key === "Escape" && dragRef.current !== null) {
      event.preventDefault();
      event.stopPropagation();
      clearDrag(true);
      return true;
    }
    if (event.key !== "Tab" || selection.kind !== "placed" || dragRef.current !== null)
      return false;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const layout = currentLayout();
    const current = layout.zones.find((zone) =>
      zone.pieces.some((piece) => piece.componentId === selection.id),
    );
    if (current === undefined) return false;
    const next = nextZone(layout, current.zoneId);
    if (next === undefined || next === null) return false;
    const item = currentScene().items.find(
      (candidate): candidate is SceneZoneItem =>
        candidate.kind === "zone" && candidate.zoneId === next.zoneId,
    );
    if (item === undefined) return false;
    const target: PlacementTarget = { zoneId: next.zoneId, cell: null, item };
    const place = placeForZone(layout, target, tableSeat, project, layoutId);
    try {
      moveOnTable(project, layoutId, selection.id, place);
    } catch {
      return false;
    }
    const message = edit((currentProject) =>
      moveOnTable(currentProject, layoutId, selection.id, place),
    );
    if (message !== null) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  useEffect(() => {
    if (dragRef.current !== null) clearDrag(true);
  }, [tableTool, clearDrag]);

  useEffect(() => {
    const current = dragRef.current;
    if (current === null) return;
    if (
      project !== current.project ||
      layoutId !== current.layoutId ||
      tableSeat !== current.tableSeat
    ) {
      clearDrag(true);
    }
  }, [project, layoutId, tableSeat, clearDrag]);

  useEffect(() => {
    if (dragRef.current === null) return;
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
  }, [drag]);

  useEffect(() => {
    if (dragRef.current === null) return;
    const blur = (): void => clearDrag(true);
    window.addEventListener("blur", blur);
    return () => window.removeEventListener("blur", blur);
  }, [drag, clearDrag]);

  return {
    drag,
    targets,
    hovered,
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel,
    pointerLostCapture: pointerCancel,
    dragOver,
    drop,
    dragLeave,
    keyDown,
    updateScene,
  };
}
