import { useCallback, useEffect, useRef, useState } from "react";
import type { Project } from "@web-bg/engine";

import type { Edit } from "../edit.js";

export interface GestureSession {
  project: Project;
}

interface GestureSessionOptions<T extends GestureSession> {
  project: Project;
  edit: (change: Edit, key?: string) => string | null;
  onCancel?: (session: T) => void;
}

interface CommitOptions {
  key?: string;
  onCommit?: () => void;
}

/** Owns the project snapshot shared by pointer and keyboard canvas gestures. */
export function useGestureSession<T extends GestureSession>({
  project,
  edit,
  onCancel,
}: GestureSessionOptions<T>) {
  const sessionRef = useRef<T | null>(null);
  const [active, setActive] = useState(false);

  const begin = useCallback((session: T): T | null => {
    if (sessionRef.current !== null) return null;
    sessionRef.current = session;
    setActive(true);
    return session;
  }, []);

  const cancel = useCallback((): void => {
    const session = sessionRef.current;
    if (session === null) return;
    sessionRef.current = null;
    setActive(false);
    onCancel?.(session);
  }, [onCancel]);

  const commit = useCallback(
    (session: T, change: Edit, options: CommitOptions = {}): void => {
      if (sessionRef.current !== session) return;
      sessionRef.current = null;
      setActive(false);
      options.onCommit?.();
      edit(change, options.key);
    },
    [edit],
  );

  useEffect(() => {
    const session = sessionRef.current;
    if (session !== null && project !== session.project) cancel();
  }, [project, cancel]);

  useEffect(() => {
    if (!active) return;
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, [active, cancel]);

  return { sessionRef, active, begin, cancel, commit };
}
