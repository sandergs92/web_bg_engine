import { useEffect, useRef, useState } from "react";
import type { Size } from "@web-bg/engine";
import type { Insets } from "../camera.js";
import { DEFAULT_SIZE } from "./utils.js";

/** Observe the canvas container without letting a resize feed back into the observer. */
export function useStageSize(insets: Insets) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>(DEFAULT_SIZE);
  const sizeRef = useRef(size);
  const insetsRef = useRef(insets);
  sizeRef.current = size;
  insetsRef.current = insets;

  useEffect(() => {
    const container = containerRef.current;
    if (container === null || typeof ResizeObserver === "undefined") return;
    const update = (width: number, height: number): void => {
      if (!Number.isFinite(width) || !Number.isFinite(height)) return;
      setSize((current) =>
        current.width === width && current.height === height ? current : { width, height },
      );
    };
    const rect = container.getBoundingClientRect();
    update(rect.width, rect.height);
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect !== undefined) update(rect.width, rect.height);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  return { containerRef, size, sizeRef, insetsRef };
}
