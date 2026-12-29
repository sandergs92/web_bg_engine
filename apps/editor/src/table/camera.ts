import type { Point, Size } from "@web-bg/engine";
import type { Box } from "./layout.js";

export interface Camera {
  scale: number;
  x: number;
  y: number;
}
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const MARGIN = 24;
const MAX_CARD_HEIGHT_PX = 240;

export function fitCamera(
  content: Box,
  size: Size,
  insets: Insets,
  cardHeight?: number,
  margin = MARGIN,
): Camera {
  const availableWidth = size.width - insets.left - insets.right - 2 * margin;
  const availableHeight = size.height - insets.top - insets.bottom - 2 * margin;
  const widthScale = content.width > 0 ? availableWidth / content.width : Number.POSITIVE_INFINITY;
  const heightScale =
    content.height > 0 ? availableHeight / content.height : Number.POSITIVE_INFINITY;
  let scale = content.width === 0 && content.height === 0 ? 1 : Math.min(widthScale, heightScale);
  if (!Number.isFinite(scale) || scale <= 0) {
    const fallbackWidth =
      size.width > 0 && content.width > 0 ? size.width / content.width : Number.POSITIVE_INFINITY;
    const fallbackHeight =
      size.height > 0 && content.height > 0
        ? size.height / content.height
        : Number.POSITIVE_INFINITY;
    scale = Math.min(fallbackWidth, fallbackHeight);
  }
  if (cardHeight !== undefined && cardHeight > 0) {
    scale = Math.min(scale, MAX_CARD_HEIGHT_PX / cardHeight);
  }
  if (!Number.isFinite(scale) || scale <= 0) scale = Number.MIN_VALUE;
  const centerX = insets.left + (size.width - insets.left - insets.right) / 2;
  const centerY = insets.top + (size.height - insets.top - insets.bottom) / 2;
  return {
    scale,
    x: centerX - (content.x + content.width / 2) * scale,
    y: centerY - (content.y + content.height / 2) * scale,
  };
}

export function zoomAt(camera: Camera, factor: number, point: Point, fit: Camera): Camera {
  if (!Number.isFinite(factor)) throw new RangeError("Zoom factor must be finite.");
  const world = toWorld(camera, point);
  const minimum = Math.max(Number.MIN_VALUE, fit.scale * 0.25);
  const scale = Math.max(
    Number.MIN_VALUE,
    clamp(camera.scale * factor, minimum, Math.max(minimum, fit.scale * 4)),
  );
  return { scale, x: point.x - world.x * scale, y: point.y - world.y * scale };
}

export function panBy(camera: Camera, dx: number, dy: number): Camera {
  return { ...camera, x: camera.x + dx, y: camera.y + dy };
}

export function toScreen(camera: Camera, box: Box): Box {
  return {
    x: box.x * camera.scale + camera.x,
    y: box.y * camera.scale + camera.y,
    width: box.width * camera.scale,
    height: box.height * camera.scale,
  };
}

export function toWorld(camera: Camera, point: Point): Point {
  return { x: (point.x - camera.x) / camera.scale, y: (point.y - camera.y) / camera.scale };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
