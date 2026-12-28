export type CanvasHandle =
  "top-left" | "top" | "top-right" | "right" | "bottom-right" | "bottom" | "bottom-left" | "left";

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface ScreenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScreenSize {
  width: number;
  height: number;
}

export interface ScreenGuides {
  vertical: readonly number[];
  horizontal: readonly number[];
}

export type OverlayPhase = "start" | "draft" | "commit" | "cancel" | "key";

export type OverlayMove = (delta: ScreenPoint, phase: OverlayPhase, shift?: boolean) => void;
export type OverlayResize = (
  handle: CanvasHandle,
  delta: ScreenPoint,
  phase: OverlayPhase,
  shift?: boolean,
) => void;
export type OverlayPointMove = (
  index: number,
  delta: ScreenPoint,
  phase: OverlayPhase,
  shift?: boolean,
) => void;
