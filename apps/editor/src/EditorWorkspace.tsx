export { default } from "./shell/Workspace.js";
export { nextMode } from "./shell/Workspace.js";
export type { EditorMode } from "./shell/Workspace.js";
export {
  CanvasError,
  canUndoWorkspace,
  canvasZoneIdForDefinition,
  commitComponentMove,
  commitDefinitionDrop,
  commitZoneGeometry,
  definitionIdForCanvasZone,
  selectedCanvasZoneIdForSelection,
} from "./design/OldDesign.js";
export type { PanelSelection } from "./design/OldDesign.js";
export {
  loadSampleProject,
  sampleSeatCount,
  seatCountOptions,
  snapshotEditor,
  undoEditorSnapshot,
} from "./workspaceState.js";
export type { EditorSnapshot } from "./workspaceState.js";
