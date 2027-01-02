import { useCallback, useMemo } from "react";
import type { RefObject } from "react";
import type { EntityId, GameState, JsonValue, PlayerView, SeatId, Size } from "@web-bg/engine";
import type { Camera, Insets } from "../camera.js";
import { layoutTable } from "../layout.js";
import { buildScene } from "../scene.js";
import type { Scene, SceneItem } from "../scene.js";
import type { ScreenZone } from "../types.js";
import { measureWith } from "../draw/index.js";
import { fallbackMeasure, itemIsVisible } from "./utils.js";
import type { ProxyEntry } from "./utils.js";

/** The zoom controls with their distance to the edges. */
const ZOOM_CONTROLS = { width: 160, height: 44 };

interface TableSceneOptions {
  state: GameState;
  view: PlayerView | null;
  viewer: SeatId | null;
  actor?: SeatId | null;
  play: boolean;
  seat?: SeatId | null;
  includeTable?: boolean;
  values: Record<string, JsonValue>;
  sheetView?: PlayerView | null;
  sheetValues?: Record<string, JsonValue>;
  insets: Insets;
  trayBottom?: number;
  trayLabel?: (zone: ScreenZone) => string;
  trayMaxWidth?: number;
  size: Size;
  camera: Camera | null;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  sceneRef: RefObject<Scene | null>;
  describe?: ((item: SceneItem) => string | null) | undefined;
  fontsReady?: boolean;
  pileZones?: ReadonlySet<EntityId> | undefined;
  /** Owner-only open-top piles remain focusable even when their top is face down. */
  openTopZones?: ReadonlySet<EntityId> | undefined;
}

/** Build the authoritative redacted scene and its final-scene focus proxies. */
export function useTableScene({
  state,
  view,
  viewer,
  actor,
  play,
  seat,
  includeTable,
  values,
  sheetView,
  sheetValues,
  insets,
  trayBottom,
  trayLabel,
  trayMaxWidth,
  size,
  camera,
  canvasRef,
  sceneRef,
  describe,
  fontsReady = true,
  pileZones,
  openTopZones,
}: TableSceneOptions) {
  const layout = useMemo(
    () =>
      layoutTable(state, {
        viewer,
        view,
        play,
        ...(seat === undefined ? {} : { seat }),
        ...(includeTable === undefined ? {} : { includeTable }),
      }),
    [state, viewer, view, play, seat, includeTable],
  );
  const hiddenZones = useMemo(
    () => new Set(layout.zones.filter((zone) => zone.hidden).map((zone) => zone.zoneId)),
    [layout],
  );
  const measure = useCallback(
    (text: string, fontSize: number, bold: boolean): number => {
      const context = canvasRef.current?.getContext("2d");
      if (context == null) return fallbackMeasure(text, fontSize, bold);
      return measureWith(context)(text, fontSize, bold);
    },
    [canvasRef],
  );
  const emptyScene = useMemo<Scene>(
    () => ({
      items: [],
      camera: { scale: 1, x: 0, y: 0 },
      fit: { scale: 1, x: 0, y: 0 },
      tray: null,
    }),
    [],
  );
  const scene = useMemo(() => {
    if (!fontsReady) return emptyScene;
    return buildScene({
      state,
      layout,
      view,
      viewer,
      ...(actor === undefined ? {} : { actor }),
      values,
      ...(sheetView === undefined ? {} : { sheetView }),
      ...(sheetValues === undefined ? {} : { sheetValues }),
      size,
      insets,
      ...(trayBottom === undefined ? {} : { trayBottom }),
      ...(trayLabel === undefined ? {} : { trayLabel }),
      ...(trayMaxWidth === undefined ? {} : { trayMaxWidth }),
      keepClear: ZOOM_CONTROLS,
      camera,
      measure,
    });
  }, [
    emptyScene,
    fontsReady,
    state,
    layout,
    view,
    viewer,
    actor,
    values,
    sheetView,
    sheetValues,
    size,
    insets,
    trayBottom,
    trayLabel,
    trayMaxWidth,
    camera,
    measure,
  ]);
  sceneRef.current = scene;
  const proxies = useMemo<ProxyEntry[]>(() => {
    if (describe === undefined) return [];
    const result: ProxyEntry[] = [];
    for (const item of scene.items) {
      if (!("box" in item) || (item.kind === "piece" && item.motionOnly === true)) continue;
      const coveredOpenTop =
        item.kind === "zone" &&
        openTopZones?.has(item.zoneId) === true &&
        scene.items.some(
          (candidate) =>
            candidate.kind === "piece" &&
            candidate.piece.zoneId === item.zoneId &&
            candidate.piece.openTop === true,
        );
      if (coveredOpenTop) continue;
      const hiddenPile =
        item.kind === "piece" &&
        item.piece.componentId === null &&
        item.piece.top === true &&
        pileZones?.has(item.piece.zoneId) === true;
      const openTop =
        item.kind === "piece" &&
        item.piece.openTop === true &&
        openTopZones?.has(item.piece.zoneId) === true;
      if (!itemIsVisible(item) && !hiddenPile && !openTop) continue;
      const description = describe(item);
      if (description !== null) result.push({ item, description, box: item.box });
    }
    return result;
  }, [scene, describe, pileZones, openTopZones]);
  const itemIsUsable = useCallback(
    (item: SceneItem): boolean => {
      if (describe === undefined || (item.kind === "piece" && item.motionOnly === true)) {
        return false;
      }
      const hiddenPile =
        item.kind === "piece" &&
        item.piece.componentId === null &&
        item.piece.top === true &&
        pileZones?.has(item.piece.zoneId) === true;
      const openTop =
        item.kind === "piece" &&
        item.piece.openTop === true &&
        openTopZones?.has(item.piece.zoneId) === true;
      if (!itemIsVisible(item) && !hiddenPile && !openTop) return false;
      return describe(item) !== null;
    },
    [describe, pileZones, openTopZones],
  );
  return { layout, hiddenZones, scene, proxies, itemIsUsable };
}
