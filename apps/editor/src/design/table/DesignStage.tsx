import { useCallback, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { EntityId, Point } from "@web-bg/engine";

import { tablePalette } from "../../theme/palette.js";
import { drawScene } from "../../table/draw/index.js";
import type { StageInteraction } from "../../table/draw/index.js";
import { roundedPolygon } from "../../table/draw/primitives.js";
import { hitTest } from "../../table/scene.js";
import type { Scene, SceneItem } from "../../table/types.js";
import { stageMetrics } from "../../table/stage/stageMetrics.js";
import { useCamera } from "../../table/stage/useCamera.js";
import { useFontsReady } from "../../table/stage/useFontsReady.js";
import { useStageDrawing } from "../../table/stage/useStageDrawing.js";
import { useStagePublisher } from "../../table/stage/useStagePublisher.js";
import { useStageSize } from "../../table/stage/useStageSize.js";
import { useTableScene } from "../../table/stage/useTableScene.js";
import { ZoomControls } from "../../table/stage/ZoomControls.js";
import { canvasPoint, DRAG_THRESHOLD } from "../../table/stage/utils.js";
import stageStyles from "../../table/stage/TableStage.module.css";
import { useDesign } from "../context.js";
import { HelperZoneIcon } from "../icons.js";
import { projectSelection, selectedZoneIds } from "../selection.js";
import styles from "./DesignStage.module.css";

const INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const NO_VALUES = {};

interface Press {
  pointerId: number;
  start: Point;
  last: Point;
  item: SceneItem | null;
  moved: boolean;
}

export function DesignStage() {
  const { state, selection, select, scheme, tableSeat, camera, onCameraChange } = useDesign();
  const canvasState = state.canvasState;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<ReturnType<typeof useTableScene>["scene"] | null>(null);
  const pressRef = useRef<Press | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const fonts = useFontsReady();
  const palette = useMemo(() => tablePalette(scheme), [scheme]);
  const { containerRef, size, sizeRef, insetsRef } = useStageSize(INSETS);
  const {
    camera: currentCamera,
    setCamera,
    zoomCentre,
    panByPoints,
    handleCameraKey,
  } = useCamera({
    canvasRef,
    sceneRef,
    sizeRef,
    insetsRef,
    initialCamera: camera ?? null,
    onCameraChange,
  });
  const { layout, scene } = useTableScene({
    state: canvasState,
    view: null,
    viewer: null,
    play: false,
    seat: tableSeat,
    values: NO_VALUES,
    insets: INSETS,
    size,
    camera: currentCamera,
    canvasRef,
    sceneRef,
    fontsReady: fonts.ready,
  });
  const drawnSceneRef = useRef<Scene>(scene);
  drawnSceneRef.current = scene;
  const publishScene = useStagePublisher(sceneRef, drawnSceneRef);
  const selectedZones = selectedZoneIds(selection);
  const selectedZoneInstances = useMemo(
    () =>
      new Set(
        layout.zones
          .filter((zone) => selectedZones.includes(zone.definition.id))
          .map((zone) => zone.zoneId),
      ),
    [layout, selectedZones],
  );
  const interaction = useMemo<StageInteraction>(
    () => ({
      selected: selection.kind === "placed" ? selection.id : null,
      hovered: null,
      focused: null,
      legalPieces: new Set<EntityId>(),
      legalTargets: [],
    }),
    [selection],
  );
  const render = useCallback(
    (context: CanvasRenderingContext2D): void => {
      drawScene(context, scene, canvasState, interaction, palette);
      if (selectedZoneInstances.size === 0) return;
      context.save();
      context.strokeStyle = palette.accent;
      context.lineWidth = 3;
      for (const item of scene.items) {
        if (item.kind !== "zone" || !selectedZoneInstances.has(item.zoneId)) continue;
        roundedPolygon(context, item.polygon, 10);
        context.stroke();
      }
      context.restore();
    },
    [canvasState, interaction, palette, scene, selectedZoneInstances],
  );
  useStageDrawing({
    canvasRef,
    size,
    render,
    revision: fonts.revision,
  });

  const selectItem = useCallback(
    (item: SceneItem | null, shift: boolean): void => {
      if (item === null) {
        select(projectSelection);
        return;
      }
      if (item.kind === "piece" && item.piece.componentId !== null) {
        select({ kind: "placed", id: item.piece.componentId }, shift);
        return;
      }
      if (!("zoneId" in item)) return;
      const zone = layout.zones.find((candidate) => candidate.zoneId === item.zoneId);
      if (zone !== undefined) select({ kind: "zone", id: zone.definition.id }, shift);
    },
    [layout, select],
  );
  const pointFor = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>): Point =>
      canvasPoint(event.currentTarget, event.clientX, event.clientY),
    [],
  );
  const pointerDown = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>): void => {
      if (event.button !== 0) return;
      const point = pointFor(event);
      const item = hitTest(scene, point);
      pressRef.current = {
        pointerId: event.pointerId,
        start: point,
        last: point,
        item,
        moved: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.focus();
      event.preventDefault();
    },
    [pointFor, scene],
  );
  const pointerMove = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>): void => {
      const point = pointFor(event);
      const press = pressRef.current;
      if (press === null || press.pointerId !== event.pointerId) {
        setHovered(hitTest(scene, point)?.id ?? null);
        return;
      }
      const distance = Math.hypot(point.x - press.start.x, point.y - press.start.y);
      if (!press.moved && distance < DRAG_THRESHOLD) return;
      press.moved = true;
      if (press.item === null) {
        panByPoints(point.x - press.last.x, point.y - press.last.y);
      }
      press.last = point;
    },
    [panByPoints, pointFor, scene],
  );
  const pointerUp = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>): void => {
      const press = pressRef.current;
      if (press === null || press.pointerId !== event.pointerId) return;
      pressRef.current = null;
      if (!press.moved) selectItem(hitTest(scene, pointFor(event)), event.shiftKey);
    },
    [pointFor, scene, selectItem],
  );
  const keyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLCanvasElement>): void => {
      if (handleCameraKey(event)) return;
      if (event.key === "Escape") select(projectSelection);
    },
    [handleCameraKey, select],
  );
  const { percentage, controlsBottom } = stageMetrics(scene, INSETS, size);
  const helperLabels = scene.items.filter(
    (item): item is Extract<SceneItem, { kind: "label" }> =>
      item.kind === "label" && item.helper === true && item.iconBox !== undefined,
  );

  return (
    <div ref={containerRef} className={stageStyles.stage}>
      <canvas
        ref={canvasRef}
        className={stageStyles.canvas}
        role="img"
        aria-label="Game table"
        tabIndex={0}
        style={{ cursor: hovered === null ? "default" : "pointer" }}
        onFocus={publishScene}
        onKeyDown={keyDown}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={() => {
          pressRef.current = null;
        }}
        onPointerLeave={() => {
          if (pressRef.current === null) setHovered(null);
        }}
      />
      {helperLabels.map((item) => {
        const box = item.iconBox;
        if (box === undefined) return null;
        return (
          <span
            key={item.id}
            className={styles.helperIcon}
            style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
            aria-hidden="true"
          >
            <HelperZoneIcon size={14} />
          </span>
        );
      })}
      <ZoomControls
        percentage={percentage}
        bottom={controlsBottom}
        onZoomOut={() => zoomCentre(1 / 1.2)}
        onReset={() => setCamera(null)}
        onZoomIn={() => zoomCentre(1.2)}
      />
    </div>
  );
}

export default DesignStage;
