import type { EntityId } from "@web-bg/engine";

export const COMPONENT_MIME = "application/x-web-bg-component";

export function writeComponentDrag(dataTransfer: DataTransfer, definitionId: EntityId): void {
  const id = definitionId.trim();
  if (id.length === 0) throw new RangeError("Component definition ID must be nonempty.");
  dataTransfer.setData(COMPONENT_MIME, id);
  dataTransfer.effectAllowed = "copy";
}

export function readComponentDrag(dataTransfer: DataTransfer): EntityId | null {
  const id = dataTransfer.getData(COMPONENT_MIME).trim();
  return id.length === 0 ? null : id;
}
