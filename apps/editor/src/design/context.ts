import { createContext, useContext } from "react";
import type { CardSide, EntityId, Project, Seat, SeatId } from "@web-bg/engine";
import type { Camera } from "../table/camera.js";
import type { Scheme } from "../theme/tokens.js";
import type { WorkspaceState } from "../workspaceState.js";
import type { Edit } from "./edit.js";
import type { Selection } from "./selection.js";
import type { TableTool } from "./table/tools.js";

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
  tableSeat: SeatId;
  onTableSeatChange: (seat: SeatId) => void;
  tableTool: TableTool;
  onTableToolChange: (tool: TableTool) => void;
  cellEditZoneId: EntityId | null;
  onCellEditZoneChange: (zoneId: EntityId | null) => void;
  cardSide: CardSide;
  onCardSideChange: (side: CardSide) => void;
  hoveredRegion: Extract<Selection, { kind: "region" }> | null;
  onRegionHoverChange: (region: Extract<Selection, { kind: "region" }> | null) => void;
  focusInspector: () => void;
  camera: Camera | null | undefined;
  cameraResetKey: string;
  onCameraChange: ((camera: Camera | null) => void) | undefined;
}

export const DesignContext = createContext<DesignContextValue | null>(null);

export function useDesign(): DesignContextValue {
  const value = useContext(DesignContext);
  if (value === null) throw new Error("useDesign must be used inside DesignScreen.");
  return value;
}
