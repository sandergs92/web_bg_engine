import { useEffect, useMemo, useRef } from "react";
import { useComputedColorScheme } from "@mantine/core";
import { viewFor } from "@web-bg/engine";
import type { Project } from "@web-bg/engine";

import { initializeEditorGame } from "../game.js";
import { createDefaultSeats } from "../project.js";
import { tablePalette } from "../theme/palette.js";
import { tokens } from "../theme/tokens.js";
import { toScreen } from "../table/camera.js";
import { buildScene } from "../table/scene.js";
import { layoutTable } from "../table/layout.js";
import { drawScene, measureWith } from "../table/draw/index.js";
import type { StageInteraction } from "../table/draw/index.js";
import { roundedRect } from "../table/draw/primitives.js";
import { useFontsReady } from "../table/stage/useFontsReady.js";
import styles from "./TemplateDrawing.module.css";

const interaction: StageInteraction = {
  selected: null,
  hovered: null,
  focused: null,
  legalPieces: new Set(),
  legalTargets: [],
  quietTargets: true,
};

/** Draw a template with the same table layout, scene and piece renderers as Play. */
export function TemplateDrawing({
  project,
  kind = "template",
}: {
  project: Project;
  kind?: "template" | "sample";
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scheme = useComputedColorScheme("light");
  const fonts = useFontsReady();
  const width = tokens.tableStage.templatePreviewWidth;
  const height = tokens.tableStage.templatePreviewHeight;
  const preview = useMemo(() => {
    const layoutId = project.layouts[0]?.id ?? "";
    const seats = createDefaultSeats(project.seatRange?.minimum ?? 2);
    const state = initializeEditorGame(project, layoutId, seats, 42, { setup: false }).state;
    const viewer = seats[0]?.id ?? null;
    return { state, viewer, view: viewer === null ? null : viewFor(state, viewer) };
  }, [project]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas === null || context == null) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const { state, viewer, view } = preview;
    const table = layoutTable(state, { viewer, view, play: true });
    const scene = buildScene({
      state,
      layout: table,
      view,
      viewer,
      values: view?.derivedValues ?? {},
      size: { width, height },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      camera: null,
      trayMaxHeight: 48,
      fitMargin: 8,
      measure: measureWith(context),
    });
    const items = scene.items.filter(
      (item) => item.kind !== "label" && item.kind !== "count" && item.kind !== "pin",
    );
    const palette = tablePalette(scheme === "dark" ? "dark" : "light");
    drawScene(context, { ...scene, items }, state, interaction, palette);
    if (table.zones.length === 0) {
      const box = toScreen(scene.camera, table.content);
      context.save();
      context.strokeStyle = palette.zoneLine;
      context.lineWidth = 1;
      roundedRect(context, box, 4);
      context.stroke();
      context.restore();
    }
  }, [fonts.revision, height, preview, scheme, width]);

  return (
    <canvas
      ref={canvasRef}
      className={styles.canvas}
      width={width}
      height={height}
      aria-hidden="true"
      data-template-drawing={kind === "template" ? "true" : undefined}
      data-sample-drawing={kind === "sample" ? "true" : undefined}
    />
  );
}
