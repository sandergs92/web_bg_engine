import { useCallback, useEffect, useRef, useState } from "react";

import { saveWorkspace } from "../autosave.js";
import type { WorkspaceMode, WorkspaceState } from "../workspaceState.js";

export type AutosaveStatus = "saved" | "saving" | "failed";

/** Debounce browser persistence and serialize writes so stale saves cannot win. */
export function useAutosave(state: WorkspaceState | null, mode: WorkspaceMode): AutosaveStatus {
  const [status, setStatus] = useState<AutosaveStatus>("saved");
  const latest = useRef({ state, mode });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  const pending = useRef(false);

  const requestSave = useCallback((): void => {
    if (latest.current.state === null) return;
    pending.current = true;
    if (running.current) return;
    running.current = true;
    void (async (): Promise<void> => {
      while (pending.current) {
        pending.current = false;
        const current = latest.current;
        if (current.state === null) continue;
        setStatus("saving");
        try {
          await saveWorkspace(current.state, current.mode);
          if (!pending.current && latest.current.state !== null) setStatus("saved");
        } catch {
          setStatus("failed");
        }
      }
      running.current = false;
    })();
  }, []);

  useEffect(() => {
    latest.current = { state, mode };
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    if (state === null) {
      setStatus("saved");
      return;
    }
    setStatus("saving");
    timer.current = setTimeout(() => {
      timer.current = null;
      requestSave();
    }, 500);
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [state, mode, requestSave]);

  useEffect(() => {
    const hidden = (): void => {
      if (document.visibilityState !== "hidden") return;
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      requestSave();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [requestSave]);

  return status;
}
