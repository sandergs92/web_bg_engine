import { useEffect, useMemo, useRef } from "react";
import { useComputedColorScheme } from "@mantine/core";
import type {
  CardFace,
  ComponentDefinition,
  ComponentInstance,
  GameState,
  JsonValue,
} from "@web-bg/engine";
import { drawCard, drawHiddenCard } from "../draw/card.js";
import { drawBoard } from "../draw/board.js";
import { drawDie } from "../draw/die.js";
import { defaultTokenAppearance } from "../draw/defaults.js";
import { plainBack } from "../draw/index.js";
import { drawToken } from "../draw/token.js";
import { useImageRevision } from "../draw/useImageRevision.js";
import { tablePalette } from "../../theme/palette.js";
import styles from "./OpenTopPile.module.css";

/** A compact card or other piece, or its public back, for an open-pile row. */
export function OpenTopPiecePicture({
  state,
  component,
  definition,
  back,
  side,
}: {
  state: GameState;
  component: ComponentInstance;
  definition: ComponentDefinition;
  back: CardFace | null;
  side: "front" | "back";
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRevision = useImageRevision();
  const scheme = useComputedColorScheme("light");
  const palette = useMemo(() => tablePalette(scheme), [scheme]);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas == null || context == null) return;
    const density = window.devicePixelRatio || 1;
    const height = 24;
    const width = Math.max(
      12,
      Math.round((height * definition.size.width) / Math.max(1, definition.size.height)),
    );
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(density, 0, 0, density, 0, 0);
    const attributes: Record<string, JsonValue> = {};
    for (const attribute of definition.attributes) {
      attributes[attribute.id] = attribute.defaultValue;
    }
    for (const attribute of component.attributes) {
      attributes[attribute.definitionId] = attribute.value;
    }
    const box = { x: 0, y: 0, width, height };
    if (side === "back") {
      if (back !== null) drawHiddenCard(context, back, box, palette, state.project);
      else plainBack(context, box, palette);
    } else if (definition.type === "card") {
      drawCard(context, {
        definition,
        attributes,
        project: state.project,
        side,
        box,
        palette,
      });
    } else if (definition.type === "token") {
      const appearance = defaultTokenAppearance(
        definition,
        state.project,
        palette.seats.map((seat) => seat.fill),
      );
      if (appearance !== null) drawToken(context, { appearance, box, palette });
    } else if (definition.appearance?.kind === "die") {
      drawDie(context, { definition, state: component.state, box, palette });
    } else if (definition.type === "board") {
      const board =
        definition.appearance?.kind === "board"
          ? definition.appearance
          : { kind: "board" as const, image: "" };
      drawBoard(context, { appearance: board, box, palette });
    }
  }, [back, component, definition, imageRevision, palette, side, state.project]);
  return <canvas ref={canvasRef} className={styles.picture} aria-hidden="true" />;
}
