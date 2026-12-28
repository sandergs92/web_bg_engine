import { useCallback, useEffect, useRef, useState } from "react";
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
  resetKey?: string;
}

/** Wheel, pan and keyboard camera controls shared by the canvas and its dock. */
export function useCamera({
  canvasRef,
  sceneRef,
  sizeRef,
  insetsRef,
  initialCamera = null,
  onCameraChange,
  resetKey,
}: CameraOptions) {
  const [camera, setCameraState] = useState<Camera | null>(initialCamera);
  const [userAdjusted, setUserAdjusted] = useState(initialCamera !== null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const userAdjustedRef = useRef(userAdjusted);
  userAdjustedRef.current = userAdjusted;
  const lastSizeRef = useRef({ ...sizeRef.current });
  const setCamera = useCallback(
    (next: Camera | null, userInitiated = false): void => {
      setCameraState(next);
      if (userInitiated) setUserAdjusted(next !== null);
      onCameraChange?.(next);
    },
    [onCameraChange],
  );
  const fit = useCallback(() => setCamera(null, true), [setCamera]);
  const resetKeyRef = useRef(resetKey);

  useEffect(() => {
    const size = sizeRef.current;
    const previous = lastSizeRef.current;
    const changed = size.width !== previous.width || size.height !== previous.height;
    lastSizeRef.current = { ...size };
    if (changed && !userAdjustedRef.current && cameraRef.current !== null) {
      setCameraState(null);
      onCameraChange?.(null);
    }
  });

  useEffect(() => {
    if (resetKey === undefined || resetKeyRef.current === resetKey) return;
    resetKeyRef.current = resetKey;
    setCameraState(null);
    setUserAdjusted(false);
    onCameraChange?.(null);
  }, [resetKey, onCameraChange]);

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
      setCamera(zoomAt(current.camera, factor, point, current.fit), true);
    },
    [insetsRef, sceneRef, sizeRef, setCamera],
  );

  const panByPoints = useCallback(
    (dx: number, dy: number): void => {
      const current = sceneRef.current;
      if (current !== null) setCamera(panBy(current.camera, dx, dy), true);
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
      setCamera(zoomAt(current.camera, factor, point, current.fit), true);
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  }, [canvasRef, sceneRef, setCamera]);

  const handleCameraKey = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>): boolean => {
      if (event.key === "0") {
        event.preventDefault();
        fit();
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
    [fit, zoomCentre],
  );

  return { camera, setCamera, zoomCentre, panByPoints, handleCameraKey, fit, userAdjusted };
}
