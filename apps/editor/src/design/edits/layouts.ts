import type { EntityId, LayoutDefinition, Project } from "@web-bg/engine";

import { EditError } from "../edit.js";
import { newId, requireOne } from "./common.js";

export type LayoutCopyMode = "copy" | "empty";

function copyLayout(project: Project, current: LayoutDefinition): Project {
  const name = `${current.name} copy`;
  const duplicate: LayoutDefinition = {
    ...structuredClone(current),
    id: newId(project, name),
    name,
  };
  return {
    ...project,
    layouts: [...project.layouts, duplicate],
  };
}

/** Add a copy of the chosen layout, or a genuinely empty layout. */
export function addLayout(
  project: Project,
  currentLayoutId: EntityId,
  mode?: LayoutCopyMode,
): Project;
export function addLayout(
  project: Project,
  mode: LayoutCopyMode,
  currentLayoutId?: EntityId,
): Project;
export function addLayout(
  project: Project,
  currentOrMode: EntityId | LayoutCopyMode,
  modeOrCurrent: LayoutCopyMode | EntityId = "copy",
): Project {
  const modeFirst = currentOrMode === "copy" || currentOrMode === "empty";
  const mode = modeFirst ? currentOrMode : (modeOrCurrent as LayoutCopyMode);
  const currentId = modeFirst
    ? typeof modeOrCurrent === "string" && modeOrCurrent !== "copy" && modeOrCurrent !== "empty"
      ? modeOrCurrent
      : project.layouts[0]?.id
    : currentOrMode;
  if (currentId === undefined) throw new EditError("There is no table layout to copy.");
  if (mode !== "copy" && mode !== "empty") throw new EditError("Choose a layout copy mode.");
  const current = requireOne(project.layouts, currentId, "table layout");
  if (mode === "copy") return copyLayout(project, current);
  const name = "Table layout";
  const empty: LayoutDefinition = {
    id: newId(project, name),
    name,
    zones: [],
    components: [],
    setupScript: [],
  };
  return { ...project, layouts: [...project.layouts, empty] };
}

export function renameLayout(project: Project, layoutId: EntityId, name: string): Project {
  if (name.trim().length === 0) throw new EditError("The table layout name cannot be empty.");
  requireOne(project.layouts, layoutId, "table layout");
  return {
    ...project,
    layouts: project.layouts.map((layout) =>
      layout.id === layoutId ? { ...layout, name } : layout,
    ),
  };
}

export function duplicateLayout(project: Project, layoutId: EntityId): Project {
  const current = requireOne(project.layouts, layoutId, "table layout");
  return copyLayout(project, current);
}

export function deleteLayout(project: Project, layoutId: EntityId): Project {
  requireOne(project.layouts, layoutId, "table layout");
  if (project.layouts.length === 1) {
    throw new EditError("A project needs at least one table layout.");
  }
  return {
    ...project,
    layouts: project.layouts.filter((layout) => layout.id !== layoutId),
  };
}
