import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { Button, Paper } from "@mantine/core";
import type { GameState, JsonValue, Size } from "@web-bg/engine";
import type { TablePalette } from "../../theme/palette.js";
import { drawCard } from "../draw/card.js";
import type { DrawCardInput } from "../draw/card.js";
import type { Box } from "../layout.js";
import type { SceneItem } from "../types.js";
import styles from "./TableStage.module.css";
import { PREVIEW_HEIGHT, SMALL_CARD_WIDTH, TOOLTIP_GAP, TOOLTIP_WIDTH } from "./utils.js";

function previewInput(
  state: GameState,
  item: SceneItem,
): Omit<DrawCardInput, "box" | "palette"> | null {
  if (item.kind !== "piece" || item.piece.componentId === null || item.piece.back !== null) {
    return null;
  }
  const component = state.components.find((candidate) => candidate.id === item.piece.componentId);
  if (component === undefined) return null;
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component.definitionId,
  );
  if (definition?.type !== "card") return null;
  const attributes: Record<string, JsonValue> = {};
  for (const attribute of definition.attributes) {
    attributes[attribute.id] = attribute.defaultValue;
  }
  for (const attribute of component.attributes) attributes[attribute.definitionId] = attribute.value;
  return {
    definition,
    attributes,
    project: state.project,
    side: item.piece.face,
    ...(item.piece.look === "faded" ? { look: "faded" as const } : {}),
  };
}

export function CardPreview({
  input,
  palette,
  revision,
}: {
  input: Omit<DrawCardInput, "box" | "palette">;
  palette: TablePalette;
  revision: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ratio = input.definition.size.width / Math.max(input.definition.size.height, 0.001);
  const width = PREVIEW_HEIGHT * ratio;
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas === null || context === null || context === undefined) return;
    const density = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(PREVIEW_HEIGHT * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    drawCard(context, {
      ...input,
      box: { x: 0, y: 0, width, height: PREVIEW_HEIGHT },
      palette,
    });
  }, [input, palette, revision, width]);
  return <canvas ref={canvasRef} className={styles.preview} aria-hidden="true" />;
}

interface StageTooltipProps {
  state: GameState;
  item: SceneItem;
  text: string;
  box: Box;
  stageSize: Size;
  palette: TablePalette;
  revision: number;
  lift: number;
  canShuffle?: boolean;
  onShuffle?(): void;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

/** Keep the enlarged card clear of the lifted piece, including at stage edges. */
export function StageTooltip({
  state,
  item,
  text,
  box,
  stageSize,
  palette,
  revision,
  lift,
  canShuffle = false,
  onShuffle,
}: StageTooltipProps) {
  const preview = previewInput(state, item);
  const showPreview =
    preview !== null &&
    item.kind === "piece" &&
    (box.width < SMALL_CARD_WIDTH || box.height < SMALL_CARD_WIDTH);
  const previewWidth =
    showPreview && preview !== null
      ? PREVIEW_HEIGHT *
        (preview.definition.size.width / Math.max(preview.definition.size.height, 0.001))
      : 0;
  const liftedTop = box.y - lift;
  const desiredBottom = liftedTop - TOOLTIP_GAP;
  const aboveRoom = desiredBottom >= (showPreview ? PREVIEW_HEIGHT : 0) + 48;
  const width = Math.min(TOOLTIP_WIDTH, Math.max(0, stageSize.width));
  const besideWidth = Math.min(stageSize.width, Math.max(width, previewWidth + 16));
  const right = box.x + box.width + TOOLTIP_GAP;
  const leftSide = box.x - TOOLTIP_GAP - besideWidth;
  const rightFits = right + besideWidth <= stageSize.width;
  const leftFits = leftSide >= 0;
  const previewVisible = showPreview && (aboveRoom || rightFits || leftFits);
  const left = clamp(box.x, 0, Math.max(0, stageSize.width - width));
  const style: CSSProperties = { left };
  if (aboveRoom) {
    // The preview is the last child, so anchoring its bottom leaves the 12 px gap.
    style.bottom = Math.max(0, stageSize.height - desiredBottom);
  } else {
    style.left = rightFits ? right : leftFits ? leftSide : left;
    style.top = clamp(liftedTop, 0, Math.max(0, stageSize.height - 48));
  }
  return (
    <Paper className={styles.tooltip} role="tooltip" style={style}>
      <div className={styles.tooltipText}>{text}</div>
      {canShuffle ? (
        <div className={styles.tooltipActions}>
          <Button size="xs" variant="subtle" onClick={onShuffle}>
            Shuffle
          </Button>
          <span>Press S to shuffle</span>
        </div>
      ) : null}
      {previewVisible && preview !== null ? (
        <CardPreview input={preview} palette={palette} revision={revision} />
      ) : null}
    </Paper>
  );
}
