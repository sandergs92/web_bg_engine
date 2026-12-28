import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { onImageLoaded } from "../draw/images.js";

interface StageDrawingOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  size: { width: number; height: number };
  render(context: CanvasRenderingContext2D, now: number): void;
  shouldAnimate?: (() => boolean) | undefined;
  revision?: number | undefined;
  /** Draw synchronously after committed renders, without waiting for another camera event. */
  immediate?: boolean;
}

function now(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

/** Canvas sizing and animation-frame scheduling, shared by static and moving scenes. */
export function useStageDrawing({
  canvasRef,
  size,
  render,
  shouldAnimate,
  revision = 0,
  immediate = false,
}: StageDrawingOptions) {
  const [imageRevision, setImageRevision] = useState(0);
  const frameRef = useRef<number | null>(null);
  const drawRef = useRef<() => void>(() => undefined);
  const renderRef = useRef(render);
  const animateRef = useRef(shouldAnimate);
  const sizeRef = useRef(size);
  renderRef.current = render;
  animateRef.current = shouldAnimate;
  sizeRef.current = size;

  const requestDraw = useCallback(() => {
    if (frameRef.current !== null) return;
    if (typeof requestAnimationFrame === "undefined") {
      drawRef.current();
      return;
    }
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      drawRef.current();
    });
  }, []);

  drawRef.current = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const currentSize = sizeRef.current;
    if (canvas == null || context == null || currentSize.width <= 0 || currentSize.height <= 0) {
      return;
    }
    const density = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(currentSize.width * density);
    const pixelHeight = Math.round(currentSize.height * density);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(density, 0, 0, density, 0, 0);
    renderRef.current(context, now());
    if (animateRef.current?.() === true && typeof requestAnimationFrame !== "undefined") {
      requestDraw();
    }
  };

  useEffect(() => {
    if (immediate) drawRef.current();
    else requestDraw();
    return () => {
      if (frameRef.current !== null && typeof cancelAnimationFrame !== "undefined") {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [requestDraw, render, imageRevision, revision, immediate, size]);
  useEffect(
    () =>
      onImageLoaded(() => {
        setImageRevision((revision) => revision + 1);
        requestDraw();
      }),
    [requestDraw],
  );

  return { imageRevision };
}
