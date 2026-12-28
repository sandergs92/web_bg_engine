import { useCallback, useMemo, useRef } from "react";
import type { EntityId, Point } from "@web-bg/engine";
import { Button } from "@mantine/core";

import { tablePalette } from "../../theme/palette.js";
import { drawScene } from "../../table/draw/index.js";
import type { StageInteraction } from "../../table/draw/index.js";
import { roundedPolygon } from "../../table/draw/primitives.js";
import type { Box } from "../../table/layout.js";
import type { Scene, SceneItem } from "../../table/types.js";
import type { Camera } from "../../table/camera.js";
import { stageMetrics } from "../../table/stage/stageMetrics.js";
import { useCamera } from "../../table/stage/useCamera.js";
import { useFontsReady } from "../../table/stage/useFontsReady.js";
import { useStageDrawing } from "../../table/stage/useStageDrawing.js";
import { useStagePublisher } from "../../table/stage/useStagePublisher.js";
import { useStageSize } from "../../table/stage/useStageSize.js";
import { useTableScene } from "../../table/stage/useTableScene.js";
import { ZoomControls } from "../../table/stage/ZoomControls.js";
import stageStyles from "../../table/stage/TableStage.module.css";
import { Overlay } from "../canvas/Overlay.js";
import type { ScreenPoint } from "../canvas/types.js";
import { useDesign } from "../context.js";
import { DrawFreeShapeToolIcon, DrawZoneToolIcon, HelperZoneIcon } from "../icons.js";
import { selectedZoneIds } from "../selection.js";
import { useZoneGestures } from "./useZoneGestures.js";
import { drawingPreview, useDrawingTools } from "./useDrawingTools.js";
import styles from "./DesignStage.module.css";

const INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const NO_VALUES = {};

function screenBox(box: Box, camera: Camera) {
  return {
    x: box.x * camera.scale + camera.x,
    y: box.y * camera.scale + camera.y,
    width: box.width * camera.scale,
    height: box.height * camera.scale,
  };
}

function screenPoints(points: readonly Point[], camera: Camera): ScreenPoint[] {
  return points.map((point) => ({
    x: point.x * camera.scale + camera.x,
    y: point.y * camera.scale + camera.y,
  }));
}

export function DesignStage() {
  const {
    state,
    selection,
    scheme,
    tableSeat,
    tableTool,
    onTableToolChange,
    camera,
    onCameraChange,
    cameraResetKey,
    endEdit,
  } = useDesign();
  const canvasState = state.canvasState;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<ReturnType<typeof useTableScene>["scene"] | null>(null);
  const fonts = useFontsReady();
  const palette = useMemo(() => tablePalette(scheme), [scheme]);
  const { containerRef, size, sizeRef, insetsRef } = useStageSize(INSETS);
  const {
    camera: currentCamera,
    setCamera,
    zoomCentre,
    panByPoints,
    handleCameraKey,
    fit,
  } = useCamera({
    canvasRef,
    sceneRef,
    sizeRef,
    insetsRef,
    initialCamera: camera ?? null,
    onCameraChange,
    resetKey: cameraResetKey,
  });
  const gestures = useZoneGestures({
    camera: currentCamera,
    setCamera,
    panByPoints,
  });
  const displayProject = gestures.displayProject;
  const displayState = useMemo(
    () => ({ ...canvasState, project: displayProject }),
    [canvasState, displayProject],
  );
  const { layout, scene } = useTableScene({
    state: displayState,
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
  gestures.updateScene(layout, scene);
  const drawing = useDrawingTools({ size, camera: currentCamera, setCamera });
  drawing.updateScene(layout, scene);
  const preview = drawingPreview(drawing.draft, scene.camera);
  const drawnSceneRef = useRef<Scene>(scene);
  drawnSceneRef.current = scene;
  const publishScene = useStagePublisher(sceneRef, drawnSceneRef);
  const selectedZones = useMemo(() => selectedZoneIds(selection), [selection]);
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
      drawScene(context, scene, displayState, interaction, palette);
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
    [displayState, interaction, palette, scene, selectedZoneInstances],
  );
  useStageDrawing({
    canvasRef,
    size,
    render,
    revision: fonts.revision,
    immediate: true,
  });

  const { percentage, controlsBottom } = stageMetrics(scene, INSETS, size);
  const helperLabels = scene.items.filter(
    (item): item is Extract<SceneItem, { kind: "label" }> =>
      item.kind === "label" && item.helper === true && item.iconBox !== undefined,
  );
  const zoneOverlays =
    selection.kind === "zone"
      ? layout.zones.filter((zone) => selectedZones.includes(zone.definition.id))
      : [];
  const draft = gestures.draft;
  const empty = layout.zones.length === 0;
  const showGuides =
    draft !== null && (draft.guides.vertical.length > 0 || draft.guides.horizontal.length > 0);

  return (
    <div ref={containerRef} className={`${stageStyles.stage} ${styles.stage} design-table-stage`}>
      <canvas
        ref={canvasRef}
        className={stageStyles.canvas}
        role="img"
        aria-label="Game table"
        tabIndex={0}
        style={{
          cursor:
            tableTool !== "select"
              ? "crosshair"
              : gestures.dragging
                ? "grabbing"
                : gestures.hovered === null
                  ? "default"
                  : "pointer",
        }}
        onFocus={publishScene}
        onBlur={() => endEdit()}
        onKeyDown={(event) => {
          if (drawing.keyDown(event)) return;
          if (!gestures.keyDown(event)) handleCameraKey(event);
        }}
        onPointerDown={(event) =>
          tableTool === "select" ? gestures.pointerDown(event) : drawing.pointerDown(event)
        }
        onPointerMove={(event) =>
          tableTool === "select" ? gestures.pointerMove(event) : drawing.pointerMove(event)
        }
        onPointerUp={(event) =>
          tableTool === "select" ? gestures.pointerUp(event) : drawing.pointerUp(event)
        }
        onPointerCancel={(event) =>
          tableTool === "select" ? gestures.pointerCancel(event) : drawing.pointerCancel(event)
        }
        onLostPointerCapture={(event) =>
          tableTool === "select"
            ? gestures.pointerLostCapture(event)
            : drawing.pointerLostCapture(event)
        }
        onPointerLeave={gestures.pointerLeave}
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
      {preview === null ? null : (
        <Overlay
          name="Drawing"
          size={size}
          {...preview}
          preview
          bodyInteractive={false}
          showHandles={false}
          showPoints={false}
        />
      )}
      {zoneOverlays.map((zone) => {
        const polygon = zone.definition.shape.kind === "polygon";
        const badge = draft?.badge?.zoneId === zone.definition.id ? draft.badge.text : undefined;
        return (
          <Overlay
            key={zone.zoneId}
            name={zone.definition.name || "Zone"}
            size={size}
            box={screenBox(zone.box, scene.camera)}
            {...(polygon ? { points: screenPoints(zone.polygon, scene.camera) } : {})}
            {...(badge === undefined ? {} : { badge })}
            bodyInteractive={false}
            showPoints={polygon}
            onResize={(handle, delta, phase, shift) =>
              gestures.overlayResize(zone.definition.id, handle, delta, phase, shift)
            }
            onPointMove={(index, delta, phase, shift) =>
              gestures.overlayPointMove(zone.definition.id, index, delta, phase, shift)
            }
            onPointAdd={(edge, point) => gestures.addPointAt(zone.definition.id, edge, point)}
            onPointRemove={(index) => gestures.removePointAt(zone.definition.id, index)}
            onPointSelect={(index) => gestures.selectPoint(zone.definition.id, index)}
          />
        );
      })}
      {showGuides ? (
        <Overlay
          name="Table"
          size={size}
          guides={draft.guides}
          bodyInteractive={false}
          showHandles={false}
          showPoints={false}
        />
      ) : null}
      {empty && tableTool === "select" ? (
        <div className={styles.emptyHint}>
          <span>Draw a zone, or drag a piece here.</span>
          <div className={styles.emptyActions}>
            <Button
              leftSection={<DrawZoneToolIcon size={16} />}
              onClick={() => onTableToolChange("zone")}
            >
              Draw a zone
            </Button>
            <Button
              leftSection={<DrawFreeShapeToolIcon size={16} />}
              onClick={() => onTableToolChange("free")}
            >
              Draw a free shape
            </Button>
          </div>
        </div>
      ) : null}
      {tableTool === "select" ? null : (
        <div className={styles.toolHint}>
          {tableTool === "free"
            ? "Click to add points. Enter closes the shape."
            : "Drag a rectangle. Enter places a card-sized zone."}
        </div>
      )}
      <ZoomControls
        percentage={percentage}
        bottom={controlsBottom}
        onZoomOut={() => zoomCentre(1 / 1.2)}
        onReset={fit}
        onZoomIn={() => zoomCentre(1.2)}
      />
    </div>
  );
}

export default DesignStage;
