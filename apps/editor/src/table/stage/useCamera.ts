import { useCallback, useEffect, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from "react";
import type { Size } from "@web-bg/engine";
import { panBy, zoomAt } from "../camera.js";
import type { Camera, Insets } from "../camera.js";
import type { Scene } from "../types.js";
import { canvasPoint } from "./utils.js";

interface CameraRefs {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  sceneRef: RefObject<Scene | null>;
  sizeRef: RefObject<Size>;
  insetsRef: RefObject<Insets>;
}

interface CameraOptions extends CameraRefs {
  initialCamera?: Camera | null;
  onCameraChange?: ((camera: Camera | null) => void) | undefined;
}

/** Wheel, pan and keyboard camera controls shared by the canvas and its dock. */
export function useCamera({
  canvasRef,
  sceneRef,
  sizeRef,
  insetsRef,
  initialCamera = null,
  onCameraChange,
}: CameraOptions) {
  const [camera, setCameraState] = useState<Camera | null>(initialCamera);
  const setCamera = useCallback(
    (next: Camera | null): void => {
      setCameraState(next);
      onCameraChange?.(next);
    },
    [onCameraChange],
  );

  const zoomCentre = useCallback(
    (factor: number): void => {
      const current = sceneRef.current;
      if (current === null) return;
      const size = sizeRef.current;
      const insets = insetsRef.current;
      const point = {
        x: insets.left + (size.width - insets.left - insets.right) / 2,
        y: insets.top + (size.height - insets.top - insets.bottom) / 2,
      };
      setCamera(zoomAt(current.camera, factor, point, current.fit));
    },
    [insetsRef, sceneRef, sizeRef, setCamera],
  );

  const panByPoints = useCallback(
    (dx: number, dy: number): void => {
      const current = sceneRef.current;
      if (current !== null) setCamera(panBy(current.camera, dx, dy));
    },
    [sceneRef, setCamera],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const wheel = (event: WheelEvent): void => {
      event.preventDefault();
      if (event.deltaY === 0) return;
      const current = sceneRef.current;
      if (current === null) return;
      const point = canvasPoint(canvas, event.clientX, event.clientY);
      const factor = Math.exp(-event.deltaY * 0.001);
      setCamera(zoomAt(current.camera, factor, point, current.fit));
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  }, [canvasRef, sceneRef, setCamera]);

  const handleCameraKey = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>): boolean => {
      if (event.key === "0") {
        event.preventDefault();
        setCamera(null);
        return true;
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomCentre(1.2);
        return true;
      }
      if (event.key === "-") {
        event.preventDefault();
        zoomCentre(1 / 1.2);
        return true;
      }
      return false;
    },
    [zoomCentre, setCamera],
  );

  return { camera, setCamera, zoomCentre, panByPoints, handleCameraKey };
}
