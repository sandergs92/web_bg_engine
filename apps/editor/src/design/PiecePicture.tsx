import { useEffect, useRef } from "react";
import type {
  CardFace,
  CardSide,
  ComponentAppearance,
  ComponentDefinition,
  Project,
} from "@web-bg/engine";

import { tablePalette } from "../theme/palette.js";
import { tokens } from "../theme/tokens.js";
import type { Scheme } from "../theme/tokens.js";
import { defaultTokenAppearance } from "../table/draw/defaults.js";
import { drawCard } from "../table/draw/card.js";
import { drawToken } from "../table/draw/token.js";
import styles from "./PiecePicture.module.css";

type TokenAppearance = Extract<ComponentAppearance, { kind: "token" }>;

export interface PiecePictureProps {
  definition: ComponentDefinition;
  project: Project;
  scheme: Scheme;
  token?: TokenAppearance;
  face?: CardFace;
  side?: CardSide;
}

function automaticFace(definition: ComponentDefinition, side: CardSide): CardFace {
  const front = side === "front";
  return {
    layoutId: front ? "automatic-front" : "automatic-back",
    title: front ? (definition.name ?? "Card") : "",
    text: "",
    image: null,
    icons: [],
    fields: {},
  };
}

function withFace(
  definition: ComponentDefinition,
  face: CardFace | undefined,
  side: CardSide,
): ComponentDefinition {
  if (definition.type !== "card" || face === undefined) return definition;
  const current = definition.appearance?.kind === "card" ? definition.appearance : null;
  return {
    ...definition,
    appearance: {
      kind: "card",
      front: current?.front ?? automaticFace(definition, "front"),
      back: current?.back ?? automaticFace(definition, "back"),
      [side]: face,
    },
  };
}

/** A small canvas drawing shared by picture choices, the tree and the sheet. */
export function PiecePicture({
  definition,
  project,
  scheme,
  token,
  face,
  side = "front",
}: PiecePictureProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const ratio = window.devicePixelRatio || 1;
    const size = tokens.design.piecePictureSize;
    canvas.width = Math.round(size * ratio);
    canvas.height = Math.round(size * ratio);
    const context = canvas.getContext("2d");
    if (context === null) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, size, size);
    const palette = tablePalette(scheme);
    const padding = tokens.design.piecePicturePadding;
    const box = {
      x: padding,
      y: padding,
      width: size - padding * 2,
      height: size - padding * 2,
    };
    if (definition.type === "token") {
      const appearance =
        token ??
        defaultTokenAppearance(
          definition,
          project,
          palette.seats.map((seat) => seat.fill),
        );
      if (appearance !== null) drawToken(context, { appearance, box, palette });
      return;
    }
    if (definition.type === "card") {
      drawCard(context, {
        definition: withFace(definition, face, side),
        attributes: {},
        project,
        side,
        box,
        palette,
      });
    }
  }, [definition, project, scheme, token, face, side]);
  return (
    <canvas
      ref={canvasRef}
      className={styles.canvas}
      width={tokens.design.piecePictureSize}
      height={tokens.design.piecePictureSize}
      aria-hidden="true"
      data-piece-picture="true"
    />
  );
}
