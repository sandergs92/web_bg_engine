import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { Scene } from "../types.js";

declare global {
  interface Window {
    __tableScene?: () => Scene;
    __tableDrawnScene?: () => Scene;
  }
}

/** Publish final input geometry and the redacted drawn scene to the browser harness. */
export function useStagePublisher(
  sceneRef: RefObject<Scene | null>,
  drawnSceneRef: RefObject<Scene>,
) {
  const publisherRef = useRef<(() => Scene) | null>(null);
  const drawnPublisherRef = useRef<(() => Scene) | null>(null);
  const publishScene = useCallback(() => {
    if (!import.meta.env.DEV || typeof window === "undefined") return;
    const publish = (): Scene => {
      const current = sceneRef.current;
      if (current === null) throw new Error("The table scene is not ready.");
      return current;
    };
    const publishDrawn = (): Scene => drawnSceneRef.current;
    publisherRef.current = publish;
    drawnPublisherRef.current = publishDrawn;
    window.__tableScene = publish;
    window.__tableDrawnScene = publishDrawn;
  }, [sceneRef, drawnSceneRef]);
  useEffect(() => {
    publishScene();
    return () => {
      if (typeof window === "undefined") return;
      if (window.__tableScene === publisherRef.current) delete window.__tableScene;
      if (window.__tableDrawnScene === drawnPublisherRef.current) {
        delete window.__tableDrawnScene;
      }
    };
  }, [publishScene]);
  return useCallback(() => publishScene(), [publishScene]);
}
