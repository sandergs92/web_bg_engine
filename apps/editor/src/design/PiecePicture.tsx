import { useEffect, useRef } from "react";
import type {
  CardFace,
  CardSide,
  ComponentAppearance,
  ComponentDefinition,
  ComponentStateLook,
  Project,
} from "@web-bg/engine";

import { tablePalette } from "../theme/palette.js";
import { tokens } from "../theme/tokens.js";
import type { Scheme } from "../theme/tokens.js";
import { defaultTokenAppearance } from "../table/draw/defaults.js";
import { drawBoard } from "../table/draw/board.js";
import { drawCard } from "../table/draw/card.js";
import { drawDie } from "../table/draw/die.js";
import { drawToken } from "../table/draw/token.js";
import { useImageRevision } from "../table/draw/useImageRevision.js";
import styles from "./PiecePicture.module.css";

type TokenAppearance = Extract<ComponentAppearance, { kind: "token" }>;

export interface PiecePictureProps {
  definition: ComponentDefinition;
  project: Project;
  scheme: Scheme;
  token?: TokenAppearance;
  face?: CardFace;
  side?: CardSide;
  look?: ComponentStateLook;
  /** Width and height of the square it stands in, in points. */
  size?: number;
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
  look = "normal",
  size = tokens.design.piecePictureSize,
}: PiecePictureProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRevision = useImageRevision();
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(size * ratio);
    canvas.height = Math.round(size * ratio);
    const context = canvas.getContext("2d");
    if (context === null) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, size, size);
    const palette = tablePalette(scheme);
    const padding = tokens.design.piecePicturePadding;
    const room = size - padding * 2;
    // A card or board keeps its proportions; the other pieces fill the square.
    const flat = definition.type === "card" || definition.type === "board";
    const longest = Math.max(definition.size.width, definition.size.height);
    const width = flat ? (room * definition.size.width) / longest : room;
    const height = flat ? (room * definition.size.height) / longest : room;
    const box = { x: (size - width) / 2, y: (size - height) / 2, width, height };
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
      const turned = look === "turned";
      context.save();
      if (turned) {
        context.translate(size / 2, size / 2);
        context.rotate(Math.PI / 2);
        context.translate(-size / 2, -size / 2);
      }
      drawCard(context, {
        definition: withFace(definition, face, side),
        attributes: {},
        project,
        side,
        box,
        palette,
        ...(look === "faded" ? { look: "faded" as const } : {}),
      });
      context.restore();
      return;
    }
    if (definition.type === "die") {
      const appearance =
        definition.appearance?.kind === "die"
          ? definition.appearance
          : {
              kind: "die" as const,
              sideCount: 6,
              faces: Array.from({ length: 6 }, (_, index) => ({
                id: `face-${index + 1}`,
                text: String(index + 1),
                icon: null,
                value: index + 1,
              })),
            };
      drawDie(context, {
        definition: { ...definition, appearance },
        state: null,
        box,
        palette,
      });
      return;
    }
    if (definition.type === "board") {
      drawBoard(context, {
        appearance:
          definition.appearance?.kind === "board"
            ? definition.appearance
            : { kind: "board", image: "" },
        box,
        palette,
      });
    }
  }, [definition, project, scheme, token, face, side, size, imageRevision]);
  return (
    <canvas
      ref={canvasRef}
      className={styles.canvas}
      style={{ width: size, height: size }}
      width={size}
      height={size}
      aria-hidden="true"
      data-piece-picture="true"
    />
  );
}
