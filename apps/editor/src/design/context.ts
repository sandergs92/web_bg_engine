import { createContext, useContext } from "react";
import type { Project, Seat } from "@web-bg/engine";
import type { Viewport } from "../tableGeometry.js";
import type { Scheme } from "../theme/tokens.js";
import type { WorkspaceState } from "../workspaceState.js";
import type { Edit } from "./edit.js";
import type { Selection } from "./selection.js";

export interface DesignContextValue {
  project: Project;
  state: WorkspaceState;
  layoutId: string;
  seats: readonly Seat[];
  selection: Selection;
  select: (selection: Selection, shift?: boolean) => void;
  surface: string;
  openSurface: (kind: string) => void;
  duplicate: (selection?: Selection) => void;
  requestDelete: (selection?: Selection) => void;
  edit: (edit: Edit, key?: string) => string | null;
  endEdit: () => void;
  error: string | null;
  scheme: Scheme;
  camera: Viewport | undefined;
  onCameraChange: ((viewport: Viewport) => void) | undefined;
}

export const DesignContext = createContext<DesignContextValue | null>(null);

export function useDesign(): DesignContextValue {
  const value = useContext(DesignContext);
  if (value === null) throw new Error("useDesign must be used inside DesignScreen.");
  return value;
}
