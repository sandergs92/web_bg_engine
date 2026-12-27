import { useCallback, useMemo } from "react";
import type { RefObject } from "react";
import type { GameState, JsonValue, PlayerView, SeatId, Size } from "@web-bg/engine";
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
  play: boolean;
  values: Record<string, JsonValue>;
  insets: Insets;
  trayBottom?: number;
  trayLabel?: (zone: ScreenZone) => string;
  trayMaxWidth?: number;
  size: Size;
  camera: Camera | null;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  sceneRef: RefObject<Scene | null>;
  describe?: ((item: SceneItem) => string | null) | undefined;
}

/** Build the authoritative redacted scene and its final-scene focus proxies. */
export function useTableScene({
  state,
  view,
  viewer,
  play,
  values,
  insets,
  trayBottom,
  trayLabel,
  trayMaxWidth,
  size,
  camera,
  canvasRef,
  sceneRef,
  describe,
}: TableSceneOptions) {
  const layout = useMemo(
    () => layoutTable(state, { viewer, view, play }),
    [state, viewer, view, play],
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
  const scene = useMemo(
    () =>
      buildScene({
        state,
        layout,
        view,
        viewer,
        values,
        size,
        insets,
        ...(trayBottom === undefined ? {} : { trayBottom }),
        ...(trayLabel === undefined ? {} : { trayLabel }),
        ...(trayMaxWidth === undefined ? {} : { trayMaxWidth }),
        keepClear: ZOOM_CONTROLS,
        camera,
        measure,
      }),
    [
      state,
      layout,
      view,
      viewer,
      values,
      size,
      insets,
      trayBottom,
      trayLabel,
      trayMaxWidth,
      camera,
      measure,
    ],
  );
  sceneRef.current = scene;
  const proxies = useMemo<ProxyEntry[]>(() => {
    if (describe === undefined) return [];
    const result: ProxyEntry[] = [];
    for (const item of scene.items) {
      if (!("box" in item) || !itemIsVisible(item)) continue;
      const description = describe(item);
      if (description !== null) result.push({ item, description, box: item.box });
    }
    return result;
  }, [scene, describe]);
  const itemIsUsable = useCallback(
    (item: SceneItem): boolean => {
      if (!itemIsVisible(item) || describe === undefined) return false;
      return describe(item) !== null;
    },
    [describe],
  );
  return { layout, hiddenZones, scene, proxies, itemIsUsable };
}
