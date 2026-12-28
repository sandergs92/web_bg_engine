import type { ComponentAppearance } from "@web-bg/engine";
import type { TablePalette } from "../../theme/palette.js";
import type { Box } from "../layout.js";
import { getImage } from "./images.js";
import { roundedRect } from "./primitives.js";

export interface DrawBoardInput {
  appearance: Extract<ComponentAppearance, { kind: "board" }>;
  box: Box;
  palette: TablePalette;
}

function surface(context: CanvasRenderingContext2D, box: Box, palette: TablePalette): void {
  const radius = Math.min(10, box.width / 4, box.height / 4);
  context.save();
  context.shadowColor = palette.border;
  context.shadowBlur = 8;
  context.shadowOffsetX = 0;
  context.shadowOffsetY = 2;
  context.fillStyle = palette.surface;
  roundedRect(context, box, radius);
  context.fill();
  context.restore();
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  roundedRect(context, box, radius);
  context.stroke();
}

/** Draw a board image, retaining a plain surface until the image is available. */
export function drawBoard(context: CanvasRenderingContext2D, input: DrawBoardInput): void {
  const { appearance, box, palette } = input;
  if (box.width <= 0 || box.height <= 0) return;
  const image = getImage(appearance.image);
  surface(context, box, palette);
  if (image === null) return;
  const radius = Math.min(10, box.width / 4, box.height / 4);
  context.save();
  roundedRect(context, box, radius);
  context.clip();
  context.drawImage(image, box.x, box.y, box.width, box.height);
  context.restore();
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  roundedRect(context, box, radius);
  context.stroke();
}
