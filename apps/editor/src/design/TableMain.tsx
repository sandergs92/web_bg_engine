import { useEffect, useState } from "react";
import type { EntityId, Point, ZoneShape } from "@web-bg/engine";

import TableCanvas from "../TableCanvas.js";
import { useDesign } from "./context.js";
import {
  CanvasError,
  commitComponentMove,
  commitDefinitionDrop,
  commitZoneGeometry,
  definitionIdForCanvasZone,
  selectedCanvasZoneIdForSelection,
} from "./OldDesign.js";

/** The existing canvas is the Table surface until the new table tools replace it. */
export function TableMain() {
  const {
    project,
    state,
    layoutId,
    seats,
    selection,
    select,
    edit,
    camera,
    onCameraChange,
    scheme,
  } = useDesign();
  const canvasState = state.canvasState;
  const [zoneOverride, setZoneOverride] = useState<EntityId>();
  const [canvasError, setCanvasError] = useState<string | null>(null);

  useEffect(() => {
    setCanvasError(null);
  }, [selection]);

  function layoutZoneId(zoneId: EntityId): EntityId {
    const concrete = canvasState.zones.find((zone) => zone.id === zoneId);
    if (concrete === undefined || concrete.seatId === null) return zoneId;
    const template = project.layouts
      .find((layout) => layout.id === layoutId)
      ?.zones.find((zone) => zone.definitionId === concrete.definitionId && zone.seatId === null);
    return template?.id ?? zoneId;
  }

  function layoutSeatId(zoneId: EntityId): EntityId | undefined {
    return canvasState.zones.find((zone) => zone.id === zoneId)?.seatId ?? undefined;
  }

  function runEdit(next: (current: typeof project) => typeof project): void {
    setCanvasError(null);
    const message = edit(next);
    if (message !== null) setCanvasError(message);
  }

  function selectCanvasComponent(instanceId: EntityId): void {
    if (!canvasState.components.some((piece) => piece.id === instanceId)) return;
    select({ kind: "placed", id: instanceId });
  }

  function selectCanvasZone(instanceId: EntityId): void {
    const zone = canvasState.zones.find((candidate) => candidate.id === instanceId);
    if (zone === undefined) return;
    setZoneOverride(instanceId);
    select({ kind: "zone", id: zone.definitionId });
  }

  function handleDrop(definitionId: EntityId, zoneId: EntityId, point: Point): void {
    void point;
    runEdit((current) =>
      commitDefinitionDrop(
        current,
        layoutId,
        definitionId,
        layoutZoneId(zoneId),
        seats,
        layoutSeatId(zoneId),
      ),
    );
  }

  function handleMove(
    componentId: EntityId,
    toZoneId: EntityId,
    point: Point,
    cell?: { row: number; column: number } | null,
  ): void {
    void point;
    void cell;
    runEdit((current) =>
      commitComponentMove(
        current,
        layoutId,
        componentId,
        layoutZoneId(toZoneId),
        seats,
        layoutSeatId(toZoneId),
      ),
    );
  }

  function handleGeometry(instanceId: EntityId, shape: ZoneShape): void {
    const definitionId = definitionIdForCanvasZone(canvasState, instanceId);
    if (definitionId === undefined) {
      setCanvasError("Choose a zone on the table.");
      return;
    }
    runEdit((current) => commitZoneGeometry(current, definitionId, shape, seats));
  }

  const selectedZoneId =
    selection.kind === "zone"
      ? selectedCanvasZoneIdForSelection(
          canvasState,
          selection.id,
          canvasState.seats[0]?.id ?? "",
          zoneOverride,
        )
      : undefined;
  const selectedComponentId = selection.kind === "placed" ? selection.id : undefined;

  return (
    <div className="design-canvas" aria-label="Design canvas">
      <CanvasError message={canvasError} />
      <TableCanvas
        state={canvasState}
        scheme={scheme}
        {...(camera === undefined ? {} : { viewport: camera })}
        {...(onCameraChange === undefined ? {} : { onViewportChange: onCameraChange })}
        onSelectComponent={selectCanvasComponent}
        onSelectZone={selectCanvasZone}
        onComponentDrop={handleDrop}
        onComponentMove={handleMove}
        onDropError={setCanvasError}
        {...(selectedZoneId === undefined ? {} : { selectedZoneId })}
        onZoneGeometryChange={handleGeometry}
        {...(selectedComponentId === undefined ? {} : { selectedComponentId })}
      />
    </div>
  );
}
