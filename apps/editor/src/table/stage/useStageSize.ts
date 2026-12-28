import { useCallback, useEffect, useRef, useState } from "react";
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

  const update = useCallback((width: number, height: number): void => {
    if (!Number.isFinite(width) || !Number.isFinite(height)) return;
    setSize((current) =>
      current.width === width && current.height === height ? current : { width, height },
    );
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null || typeof ResizeObserver === "undefined") return;
    const rect = container.getBoundingClientRect();
    update(rect.width, rect.height);
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect !== undefined) update(rect.width, rect.height);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [update]);

  // Panel and surface changes can alter the containing block without a resize
  // notification reaching the observer. Measure after every committed render too.
  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    const rect = container.getBoundingClientRect();
    update(rect.width, rect.height);
  });

  return { containerRef, size, sizeRef, insetsRef };
}
