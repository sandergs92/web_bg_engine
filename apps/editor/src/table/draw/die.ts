import type { ComponentDefinition, DieFace } from "@web-bg/engine";
import { cardColors } from "../../theme/palette.js";
import type { TablePalette } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";
import type { Box } from "../layout.js";
import { roundedRect, setFont } from "./primitives.js";
import { drawSymbol, isSymbol } from "./symbols.js";

export interface DrawDieInput {
  definition: ComponentDefinition;
  state: string | null;
  box: Box;
  palette: TablePalette;
}

const PIPS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.27, 0.27],
    [0.5, 0.5],
    [0.73, 0.73],
  ],
  4: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  5: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.5, 0.5],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  6: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.5],
    [0.73, 0.5],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
};

function currentFace(definition: ComponentDefinition, state: string | null): DieFace | null {
  const appearance = definition.appearance;
  if (appearance?.kind !== "die") return null;
  return appearance.faces.find((face) => face.id === state) ?? null;
}

function drawPips(context: CanvasRenderingContext2D, box: Box, value: number): void {
  const positions = PIPS[value];
  if (positions === undefined) return;
  const radius = Math.min(box.width, box.height) * tokens.tableStage.diePipRadiusRatio;
  context.fillStyle = cardColors.text;
  for (const [horizontal, vertical] of positions) {
    context.beginPath();
    context.arc(
      box.x + box.width * horizontal,
      box.y + box.height * vertical,
      radius,
      0,
      Math.PI * 2,
    );
    context.fill();
  }
}

function ellipsize(context: CanvasRenderingContext2D, text: string, width: number): string {
  if (context.measureText(text).width <= width) return text;
  const characters = Array.from(text);
  let low = 0;
  let high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const candidate = `${characters.slice(0, middle).join("")}…`;
    if (context.measureText(candidate).width <= width) low = middle;
    else high = middle - 1;
  }
  return low === 0 ? "" : `${characters.slice(0, low).join("")}…`;
}

function drawFaceText(
  context: CanvasRenderingContext2D,
  definition: ComponentDefinition,
  face: DieFace,
  box: Box,
): void {
  const icon = definition.icons.find((candidate) => candidate.id === face.icon);
  const symbol = icon?.picture ?? icon?.name;
  if (symbol !== undefined && (icon?.picture !== undefined || isSymbol(symbol))) {
    const size = Math.min(box.width, box.height) * tokens.tableStage.dieTextRatio;
    drawSymbol(
      context,
      symbol,
      {
        x: box.x + (box.width - size) / 2,
        y: box.y + (box.height - size) / 2,
        width: size,
        height: size,
      },
      cardColors.text,
    );
    return;
  }
  const text = face.text || icon?.name || "";
  if (text.length === 0) return;
  const side = Math.min(box.width, box.height);
  const padding = tokens.tableStage.dieTextPadding;
  const maxWidth = Math.max(0, box.width - padding * 2);
  const maxHeight = Math.max(1, box.height - padding * 2);
  let size = side * tokens.tableStage.dieTextRatio;
  setFont(context, size, "bold");
  while (size > 1 && (context.measureText(text).width > maxWidth || size > maxHeight)) {
    size -= 1;
    setFont(context, size, "bold");
  }
  const fitted = ellipsize(context, text, maxWidth);
  if (fitted.length === 0) return;
  context.fillStyle = cardColors.text;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(fitted, box.x + box.width / 2, box.y + box.height / 2);
}

/** Draw the current face of a six-sided die, or its authored text or symbol. */
export function drawDie(context: CanvasRenderingContext2D, input: DrawDieInput): void {
  const { definition, state, box, palette } = input;
  if (box.width <= 0 || box.height <= 0) return;
  const appearance = definition.appearance;
  if (appearance?.kind !== "die") return;
  const face = currentFace(definition, state);
  const radius = Math.min(8, box.width / 4, box.height / 4);
  context.save();
  context.shadowColor = cardColors.shadow;
  context.shadowBlur = 3;
  context.shadowOffsetY = 1;
  context.fillStyle = cardColors.background;
  roundedRect(context, box, radius);
  context.fill();
  context.restore();
  context.save();
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  roundedRect(context, box, radius);
  context.stroke();
  context.restore();
  if (appearance.sideCount === 6 && face?.value !== null && face?.value !== undefined) {
    if (PIPS[face.value] !== undefined) {
      drawPips(context, box, face.value);
      return;
    }
  }
  if (face !== null) drawFaceText(context, definition, face, box);
}
