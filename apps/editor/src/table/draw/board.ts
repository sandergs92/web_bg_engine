import type { ComponentAppearance } from "@web-bg/engine";
import type { TablePalette } from "../../theme/palette.js";
import type { Box } from "../layout.js";
import { roundedRect } from "./primitives.js";

export interface DrawBoardInput {
  appearance: Extract<ComponentAppearance, { kind: "board" }>;
  box: Box;
  palette: TablePalette;
}

interface ImageEntry {
  image: HTMLImageElement;
  loaded: boolean;
  callbacks: Set<() => void>;
}

const images = new Map<string, ImageEntry>();

function loadImage(url: string, onLoad: () => void): HTMLImageElement | null {
  if (typeof Image === "undefined" || url.length === 0) return null;
  const existing = images.get(url);
  if (existing !== undefined) {
    if (existing.loaded) return existing.image;
    existing.callbacks.add(onLoad);
    return null;
  }
  const image = new Image();
  const entry: ImageEntry = { image, loaded: false, callbacks: new Set([onLoad]) };
  images.set(url, entry);
  image.onload = () => {
    entry.loaded = image.naturalWidth > 0;
    const callbacks = [...entry.callbacks];
    entry.callbacks.clear();
    if (entry.loaded) for (const callback of callbacks) callback();
  };
  image.onerror = () => entry.callbacks.clear();
  image.src = url;
  if (image.complete && image.naturalWidth > 0) {
    entry.loaded = true;
    entry.callbacks.clear();
    return image;
  }
  return null;
}

function surface(context: CanvasRenderingContext2D, box: Box, palette: TablePalette): void {
  const radius = Math.min(10, box.width / 4, box.height / 4);
  context.fillStyle = palette.surface;
  roundedRect(context, box, radius);
  context.fill();
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  roundedRect(context, box, radius);
  context.stroke();
}

/** Draw a board image, retaining a plain surface until the image is available. */
export function drawBoard(context: CanvasRenderingContext2D, input: DrawBoardInput): void {
  const { appearance, box, palette } = input;
  if (box.width <= 0 || box.height <= 0) return;
  const redraw = () => drawBoard(context, input);
  const image = loadImage(appearance.image, redraw);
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
