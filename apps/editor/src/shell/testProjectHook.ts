import type { Project } from "@web-bg/engine";

declare global {
  interface Window {
    /** Development-only project loader used by browser fixtures. */
    __openTestProject?: (project: Project) => Promise<void>;
  }
}

/** Install a fixture loader only in development; production never receives it. */
export function installTestProjectHook(open: (project: Project) => Promise<void>): () => void {
  if (!import.meta.env.DEV || typeof window === "undefined") return () => undefined;
  const hook = (project: Project): Promise<void> => open(project);
  window.__openTestProject = hook;
  return () => {
    if (window.__openTestProject === hook) delete window.__openTestProject;
  };
}
