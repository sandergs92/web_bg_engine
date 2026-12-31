import { useCallback, useMemo, useRef } from "react";
import { withoutAssets } from "@web-bg/engine";
import type { CellAddress, EntityId, Point } from "@web-bg/engine";
import { Button } from "@mantine/core";

import { tablePalette } from "../../theme/palette.js";
import { drawMovingPiece, drawScene } from "../../table/draw/index.js";
import type { StageInteraction } from "../../table/draw/index.js";
import { roundedPolygon, roundedRect } from "../../table/draw/primitives.js";
import { polygonPath } from "../../table/draw/zone.js";
import { canvasPoint } from "../../table/stage/utils.js";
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
import { CellEditProxies } from "./CellEditProxies.js";
import { editableCellAt, editableCells } from "./cellEdit.js";
import { toggleGridCell } from "../edits/cells.js";
import { useZoneGestures } from "./useZoneGestures.js";
import { usePiecePlacement } from "./usePiecePlacement.js";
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
    layoutId,
    edit,
    cellEditZoneId,
    onCellEditZoneChange,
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
    () => ({ ...canvasState, project: withoutAssets(displayProject) }),
    [canvasState, displayProject],
  );
  const { layout, scene } = useTableScene({
    state: displayState,
    view: null,
    viewer: null,
    play: false,
    seat: tableSeat,
    includeTable: true,
    values: NO_VALUES,
    insets: INSETS,
    size,
    camera: currentCamera,
    canvasRef,
    sceneRef,
    fontsReady: fonts.ready,
  });
  const cellEditZone =
    cellEditZoneId === null
      ? undefined
      : layout.zones.find((zone) => zone.definition.id === cellEditZoneId);
  const editCells = useMemo(
    () => (cellEditZone === undefined ? [] : editableCells(cellEditZone, scene.camera)),
    [cellEditZone, scene.camera],
  );
  const toggleCell = useCallback(
    (cell: CellAddress): void => {
      if (cellEditZone === undefined) return;
      edit((current) =>
        toggleGridCell(current, cellEditZone.definition.id, cell, layoutId),
      );
    },
    [cellEditZone, edit, layoutId],
  );
  gestures.updateScene(layout, scene);
  const drawing = useDrawingTools({ size, camera: currentCamera, setCamera });
  drawing.updateScene(layout, scene);
  const placement = usePiecePlacement({ camera: currentCamera, setCamera });
  placement.updateScene(layout, scene);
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
      hovered: placement.hovered,
      focused: null,
      legalPieces: new Set<EntityId>(),
      legalTargets: placement.targets,
      ...(placement.drag?.placed
        ? { drag: { id: placement.drag.item.id, point: placement.drag.point } }
        : {}),
    }),
    [selection, placement.hovered, placement.targets, placement.drag],
  );
  const sheetOverlays = useMemo(() => {
    const sheetId =
      selection.kind === "sheet"
        ? selection.id
        : selection.kind === "sheetRow"
          ? selection.sheetId
          : null;
    return sheetId === null ? [] : layout.sheets.filter((sheet) => sheet.id === sheetId);
  }, [selection, layout]);
  const render = useCallback(
    (context: CanvasRenderingContext2D): void => {
      drawScene(context, scene, displayState, interaction, palette);
      if (cellEditZone !== undefined) {
        context.save();
        context.strokeStyle = palette.accent;
        context.lineWidth = 1.5;
        context.setLineDash([3, 3]);
        for (const cell of editCells) {
          if (!cell.missing) continue;
          if (cell.screenPolygon === undefined) {
            roundedRect(context, cell.screenBox, 0);
          } else {
            polygonPath(context, cell.screenPolygon);
          }
          context.stroke();
        }
        context.restore();
      }
      context.save();
      context.strokeStyle = palette.zoneLine;
      context.lineWidth = 1;
      roundedRect(
        context,
        screenBox(
          {
            x: 0,
            y: 0,
            width: canvasState.project.table.width,
            height: canvasState.project.table.height,
          },
          scene.camera,
        ),
        0,
      );
      context.stroke();
      context.restore();
      if (selectedZoneInstances.size > 0) {
        context.save();
        context.strokeStyle = palette.accent;
        context.lineWidth = 3;
        for (const item of scene.items) {
          if (item.kind !== "zone" || !selectedZoneInstances.has(item.zoneId)) continue;
          roundedPolygon(context, item.polygon, 10);
          context.stroke();
        }
        context.restore();
      }
      for (const sheet of sheetOverlays) {
        context.save();
        context.strokeStyle = palette.accent;
        context.lineWidth = 3;
        roundedRect(context, screenBox(sheet.box, scene.camera), 6);
        context.stroke();
        context.restore();
      }
      if (placement.drag !== null && !placement.drag.placed) {
        drawMovingPiece(context, placement.drag.item, placement.drag.state, palette);
      }
    },
    [
      canvasState,
      displayState,
      interaction,
      palette,
      scene,
      selectedZoneInstances,
      sheetOverlays,
      placement.drag,
      cellEditZone,
      editCells,
    ],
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
    selection.kind === "zone" && cellEditZone === undefined
      ? layout.zones.filter((zone) => selectedZones.includes(zone.definition.id))
      : [];
  const draft = gestures.draft;
  const empty = layout.zones.length === 0 && layout.sheets.length === 0 && placement.drag === null;
  const showGuides =
    draft !== null && (draft.guides.vertical.length > 0 || draft.guides.horizontal.length > 0);

  return (
    <div ref={containerRef} className={`${stageStyles.stage} ${styles.stage} design-table-stage`}>
      <canvas
        ref={canvasRef}
        className={stageStyles.canvas}
        role="img"
        aria-label="Game table"
        data-piece-drag={placement.drag !== null ? "true" : undefined}
        data-drop-target={placement.hovered !== null ? "true" : undefined}
        data-drop-target-count={placement.targets.length}
        data-cell-edit-mode={cellEditZone === undefined ? undefined : "true"}
        tabIndex={0}
        style={{
          cursor:
            cellEditZone !== undefined
              ? "pointer"
              : tableTool !== "select"
                ? "crosshair"
                : placement.drag !== null
                ? "grabbing"
                : gestures.dragging
                  ? "grabbing"
                  : gestures.hovered === null
                    ? "default"
                    : "pointer",
        }}
        onFocus={publishScene}
        onBlur={() => endEdit()}
        onKeyDown={(event) => {
          if (cellEditZone !== undefined) {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              onCellEditZoneChange(null);
            }
            return;
          }
          if (placement.keyDown(event)) return;
          if (drawing.keyDown(event)) return;
          if (!gestures.keyDown(event)) handleCameraKey(event);
        }}
        onPointerDown={(event) => {
          if (cellEditZone !== undefined && event.button === 0) {
            const point = canvasPoint(event.currentTarget, event.clientX, event.clientY);
            const cell = editableCellAt(editCells, point);
            if (cell !== null) {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              toggleCell(cell.cell);
              return;
            }
          }
          if (cellEditZone !== undefined) return;
          if (tableTool !== "select") drawing.pointerDown(event);
          else if (!placement.pointerDown(event)) gestures.pointerDown(event);
        }}
        onPointerMove={(event) => {
          if (cellEditZone !== undefined) return;
          if (tableTool !== "select") drawing.pointerMove(event);
          else if (!placement.pointerMove(event)) gestures.pointerMove(event);
        }}
        onPointerUp={(event) => {
          if (cellEditZone !== undefined) return;
          if (tableTool !== "select") drawing.pointerUp(event);
          else if (!placement.pointerUp(event)) gestures.pointerUp(event);
        }}
        onPointerCancel={(event) => {
          if (tableTool !== "select") drawing.pointerCancel(event);
          else if (!placement.pointerCancel(event)) gestures.pointerCancel(event);
        }}
        onLostPointerCapture={(event) => {
          if (tableTool !== "select") drawing.pointerLostCapture(event);
          else if (!placement.pointerLostCapture(event)) gestures.pointerLostCapture(event);
        }}
        onDragOver={(event) => {
          if (tableTool === "select") placement.dragOver(event);
        }}
        onDrop={(event) => {
          if (tableTool === "select") placement.drop(event);
        }}
        onDragLeave={() => {
          if (tableTool === "select") placement.dragLeave();
        }}
        onPointerLeave={gestures.pointerLeave}
      />
      {cellEditZone === undefined ? null : (
        <CellEditProxies
          cells={editCells}
          definition={cellEditZone.definition}
          onToggle={toggleCell}
          onEnd={() => onCellEditZoneChange(null)}
        />
      )}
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
            name={zone.label ?? zone.definition.name ?? "Zone"}
            size={size}
            box={screenBox(zone.box, scene.camera)}
            {...(polygon ? { points: screenPoints(zone.polygon, scene.camera) } : {})}
            {...(badge === undefined ? {} : { badge })}
            bodyInteractive={false}
            showPoints={polygon}
            onResize={(handle, delta, phase, shift) =>
              gestures.overlayResize(
                zone.definition.id,
                handle,
                delta,
                phase,
                shift,
                zone.ghost === undefined
                  ? undefined
                  : { zoneId: zone.zoneId, index: zone.ghost.index },
              )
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
      {sheetOverlays.map((sheet) => {
        const badge = draft?.badge?.zoneId === sheet.id ? draft.badge.text : undefined;
        return (
          <Overlay
            key={sheet.id}
            name={sheet.name}
            size={size}
            box={screenBox(sheet.box, scene.camera)}
            {...(badge === undefined ? {} : { badge })}
            bodyInteractive={false}
            showPoints={false}
            onResize={(handle, delta, phase, shift) =>
              gestures.sheetOverlayResize(sheet.id, handle, delta, phase, shift)
            }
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
