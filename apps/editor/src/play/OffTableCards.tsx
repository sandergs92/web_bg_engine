import { useEffect, useMemo, useRef } from "react";
import { Button } from "@mantine/core";
import { useComputedColorScheme } from "@mantine/core";
import type { EntityId, GameState, JsonValue, Move } from "@web-bg/engine";
import { cardName, drawCard } from "../table/draw/card.js";
import { tablePalette } from "../theme/palette.js";
import { useImageRevision } from "../table/draw/useImageRevision.js";
import { tokens } from "../theme/tokens.js";
import styles from "./PlayScreen.module.css";

export interface OffTableChoice {
  move: Move;
  offTable: EntityId;
}

function OffTableCard({
  state,
  choice,
  onMove,
}: {
  state: GameState;
  choice: OffTableChoice;
  onMove(move: Move): void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRevision = useImageRevision();
  const scheme = useComputedColorScheme("light");
  const palette = useMemo(() => tablePalette(scheme), [scheme]);
  const component = state.components.find((candidate) => candidate.id === choice.offTable);
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component?.definitionId,
  );
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas == null || context == null || component === undefined || definition === undefined) {
      return;
    }
    const width = tokens.play.offTableCardWidth;
    const height = tokens.play.offTableCardHeight;
    const density = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    const attributes: Record<string, JsonValue> = {};
    for (const attribute of definition.attributes) {
      attributes[attribute.id] = attribute.defaultValue;
    }
    for (const attribute of component.attributes) {
      attributes[attribute.definitionId] = attribute.value;
    }
    drawCard(context, {
      definition,
      attributes,
      project: state.project,
      side: "front",
      box: { x: 0, y: 0, width, height },
      palette,
    });
  }, [component, definition, palette, state.project, imageRevision]);
  if (
    component === undefined ||
    definition === undefined ||
    definition.type !== "card"
  ) {
    return null;
  }
  return (
    <Button className={styles.offTableButton} variant="default" onClick={() => onMove(choice.move)}>
      <canvas ref={canvasRef} className={styles.offTableCanvas} aria-hidden="true" />
      {cardName(definition)}
    </Button>
  );
}

export function OffTableCards({
  state,
  choices,
  canSeePiece,
  onMove,
}: {
  state: GameState;
  choices: readonly OffTableChoice[];
  canSeePiece(id: EntityId): boolean;
  onMove(move: Move): void;
}) {
  return (
    <>
      {choices.flatMap((choice, index) =>
        canSeePiece(choice.offTable) ? (
          <OffTableCard key={index} state={state} choice={choice} onMove={onMove} />
        ) : null,
      )}
    </>
  );
}

export default OffTableCards;
