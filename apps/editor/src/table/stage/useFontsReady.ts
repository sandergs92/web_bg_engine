import { useEffect, useState } from "react";

const WEIGHTS = [400, 500, 600, 700] as const;

/** Load only the bundled interface font; no font request leaves the app origin. */
export async function loadInterfaceFonts(): Promise<void> {
  if (typeof document === "undefined" || document.fonts === undefined) return;
  const loads = WEIGHTS.map((weight) => document.fonts.load(`${weight} 16px "Inter Variable"`));
  await Promise.allSettled(loads);
  await document.fonts.ready;
}

/** Rebuild text measurement and redraw after the canvas font is actually available. */
export function useFontsReady(): { ready: boolean; revision: number } {
  const [ready, setReady] = useState(() => typeof document === "undefined");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void loadInterfaceFonts().then(() => {
      if (!active) return;
      setReady(true);
      setRevision((current) => current + 1);
    });
    return () => {
      active = false;
    };
  }, []);
  return { ready, revision };
}
