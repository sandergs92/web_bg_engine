import { initializeEditorGame } from "../../game.js";
import type {
  EntityId,
  Point,
  Project,
  Seat,
  ZoneAdjacency,
  ZoneDefinition,
  ZoneInstance,
  ZoneShape,
  ZoneType,
} from "@web-bg/engine";

import { EditError } from "../edit.js";
import { newId, replaceById, requireOne, wholeNumber } from "./common.js";
import { moveOnTable } from "./table.js";
import type { Place } from "./table.js";
import { assertGridPieces, omitEmptyMissing } from "./gridRules.js";
import { bounds } from "../../table/geometry.js";
import type { Box } from "../../table/geometry.js";
import { layoutTable } from "../../table/layout.js";

function finitePoint(point: { x: number; y: number }): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function validateShape(shape: ZoneShape): void {
  if (shape.kind === "rectangle") {
    if (![shape.x, shape.y].every(Number.isFinite)) {
      throw new EditError("That number is outside the allowed range.");
    }
    if (
      !Number.isFinite(shape.width) ||
      !Number.isFinite(shape.height) ||
      shape.width <= 0 ||
      shape.height <= 0
    ) {
      throw new EditError("That zone is too small.");
    }
    return;
  }
  if (!Array.isArray(shape.points) || shape.points.length < 3) {
    throw new EditError("A free shape needs at least three points.");
  }
  if (!shape.points.every(finitePoint)) {
    throw new EditError("That number is outside the allowed range.");
  }
  const xs = shape.points.map((point) => point.x);
  const ys = shape.points.map((point) => point.y);
  if (Math.max(...xs) === Math.min(...xs) || Math.max(...ys) === Math.min(...ys)) {
    throw new EditError("That zone is too small.");
  }
}

function copyShape(shape: ZoneShape): ZoneShape {
  validateShape(shape);
  return structuredClone(shape);
}

function layoutZone(zone: ZoneDefinition): ZoneInstance {
  return {
    id: zone.id,
    definitionId: zone.id,
    seatId: null,
    componentIds: [],
  };
}

/** Add a zone definition and its empty template to every table layout. */
export function addZone(project: Project, kind: ZoneType, name: string, shape: ZoneShape): Project {
  if (name.trim().length === 0) throw new EditError("The zone name cannot be empty.");
  const id = newId(project, name);
  const zone: ZoneDefinition = {
    id,
    name,
    type: kind,
    shape: copyShape(shape),
    host: { kind: "table" },
    perSeat: kind === "hand",
    roleGranted: null,
    visibility: kind === "hand" ? "owner-only" : "public",
    owner: null,
    adjacency: [],
    ...(kind === "grid" ? { grid: { rows: 3, columns: 3 } } : {}),
  };
  return {
    ...project,
    zoneDefinitions: [...project.zoneDefinitions, zone],
    layouts: project.layouts.map((layout) => ({
      ...layout,
      zones: [...layout.zones, layoutZone(zone)],
    })),
  };
}

/** Update a zone without changing its ID or its layout memberships. */
export function updateZone(
  project: Project,
  zoneId: EntityId,
  patch: Partial<ZoneDefinition>,
): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  if (patch.id !== undefined && patch.id !== zoneId) {
    throw new EditError("A zone cannot change its internal identity.");
  }
  if (patch.name !== undefined && patch.name.trim().length === 0) {
    throw new EditError("The zone name cannot be empty.");
  }
  const updated: ZoneDefinition = { ...current, ...patch, id: current.id };
  if (updated.shape !== current.shape) updated.shape = copyShape(updated.shape);
  else validateShape(updated.shape);
  return {
    ...project,
    zoneDefinitions: replaceById(project.zoneDefinitions, zoneId, updated),
  };
}

function stripTopVisible(project: Project, zoneId: EntityId): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const next = { ...current };
  delete next.topVisible;
  return {
    ...project,
    zoneDefinitions: replaceById(project.zoneDefinitions, zoneId, next),
  };
}

/** Change visibility without leaving an invalid public top-visible zone. */
export function setZoneVisibility(
  project: Project,
  zoneId: EntityId,
  visibility: ZoneDefinition["visibility"],
): Project {
  const updated = updateZone(project, zoneId, { visibility });
  return visibility === "public" ? stripTopVisible(updated, zoneId) : updated;
}

/** Set or remove the optional open-top presentation flag. */
export function setZoneTopVisible(project: Project, zoneId: EntityId, enabled: boolean): Project {
  if (enabled && requireOne(project.zoneDefinitions, zoneId, "zone").visibility === "public") {
    throw new EditError("Everybody already sees this pile.");
  }
  return enabled
    ? updateZone(project, zoneId, { topVisible: true })
    : stripTopVisible(project, zoneId);
}

function firstSeat(seats: readonly Seat[]): string {
  return seats[0]?.id ?? "s1";
}

interface HostGeometry {
  box: Box;
  scale: number;
}

function geometrySeats(project: Project, seats: readonly Seat[]): Seat[] {
  if (seats.length > 0) return [...seats];
  const ownerNumbers = project.layouts.flatMap((layout) =>
    layout.components.map((piece) => Number(piece.owner?.match(/^s(\d+)$/)?.[1] ?? 0)),
  );
  const count = Math.max(
    1,
    project.seatRange?.minimum ?? 1,
    project.seatRange?.maximum ?? 1,
    ...ownerNumbers,
  );
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: index === 0 ? "human" : "open",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}

function tableFor(project: Project, layoutId: EntityId, zoneId: EntityId, seats: readonly Seat[]) {
  const state = initializeEditorGame(project, layoutId, geometrySeats(project, seats), 0).state;
  const table = layoutTable(state, { viewer: null, view: null, play: false });
  const zone = table.zones.find((candidate) => candidate.definition.id === zoneId);
  if (zone === undefined) throw new EditError("Choose a zone that exists in this layout.");
  return { table, zone };
}

function hostGeometry(
  table: ReturnType<typeof layoutTable>,
  project: Project,
  layoutId: EntityId,
  componentId: EntityId,
): HostGeometry | null {
  const piece = table.zones
    .flatMap((zone) => zone.pieces)
    .find((candidate) => candidate.componentId === componentId);
  const instance = project.layouts
    .find((layout) => layout.id === layoutId)
    ?.components.find((candidate) => candidate.id === componentId);
  const definition = project.componentDefinitions.find(
    (candidate) => candidate.id === instance?.definitionId,
  );
  if (piece === undefined || definition === undefined) return null;
  return {
    box: piece.box,
    scale: piece.box.width === 0 ? 1 : piece.box.width / definition.size.width,
  };
}

function clean(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function tableShape(shape: ZoneDefinition["shape"], box: Box): ZoneDefinition["shape"] {
  if (shape.kind === "rectangle") {
    return {
      kind: "rectangle",
      x: clean(box.x),
      y: clean(box.y),
      width: clean(box.width),
      height: clean(box.height),
    };
  }
  const local = bounds(shape);
  const scaleX = local.width === 0 ? 1 : box.width / local.width;
  const scaleY = local.height === 0 ? 1 : box.height / local.height;
  return {
    kind: "polygon",
    points: shape.points.map((point) => ({
      x: clean(box.x + (point.x - local.x) * scaleX),
      y: clean(box.y + (point.y - local.y) * scaleY),
    })),
  };
}

function hostShape(shape: ZoneDefinition["shape"], host: HostGeometry): ZoneDefinition["shape"] {
  const scale = host.scale === 0 ? 1 : host.scale;
  if (shape.kind === "rectangle") {
    return {
      kind: "rectangle",
      x: clean((shape.x - host.box.x) / scale),
      y: clean((shape.y - host.box.y) / scale),
      width: clean(shape.width / scale),
      height: clean(shape.height / scale),
    };
  }
  return {
    kind: "polygon",
    points: shape.points.map((point: Point) => ({
      x: clean((point.x - host.box.x) / scale),
      y: clean((point.y - host.box.y) / scale),
    })),
  };
}

function pieceLabel(definition: Project["componentDefinitions"][number] | undefined): string {
  if (definition?.name !== undefined && definition.name !== "") return definition.name;
  const type = definition?.type ?? "piece";
  return `${type[0]!.toUpperCase()}${type.slice(1)}`;
}

/** Set a zone's host in the chosen layout. Its shape is converted there; in other
 * layouts the zone moves with its piece, which is what sitting on a piece means. */
export function setZoneHost(
  project: Project,
  layoutId: EntityId,
  seats: readonly Seat[],
  zoneId: EntityId,
  hostPiece: EntityId | null,
): Project {
  const chosenLayout = project.layouts.find((layout) => layout.id === layoutId);
  if (chosenLayout === undefined) throw new EditError("Choose a table layout.");
  const targetInstance =
    hostPiece === null
      ? undefined
      : chosenLayout.components.find((piece) => piece.id === hostPiece);
  const targetDefinitionId =
    hostPiece === null
      ? undefined
      : (targetInstance?.definitionId ??
        project.layouts
          .flatMap((layout) => layout.components)
          .find((piece) => piece.id === hostPiece)?.definitionId ??
        hostPiece);
  const targetDefinition = project.componentDefinitions.find(
    (piece) => piece.id === targetDefinitionId,
  );
  const label = pieceLabel(targetDefinition);
  if (hostPiece !== null) {
    for (const layout of project.layouts) {
      if (!layout.components.some((piece) => piece.id === hostPiece)) {
        throw new EditError(`Place the ${label} in ${layout.name} first.`);
      }
    }
  }
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const { table, zone } = tableFor(project, layoutId, zoneId, seats);
  const targetHost = hostPiece === null ? null : hostGeometry(table, project, layoutId, hostPiece);
  if (hostPiece !== null && targetHost === null) {
    throw new EditError(`Place the ${label} in ${chosenLayout.name} first.`);
  }
  const sameHost =
    (current.host.kind === "table" && hostPiece === null) ||
    (current.host.kind !== "table" && hostPiece !== null && current.host.componentId === hostPiece);
  const shape = sameHost
    ? current.shape
    : hostPiece === null
      ? tableShape(current.shape, zone.box)
      : hostShape(tableShape(current.shape, zone.box), targetHost!);
  const host: ZoneDefinition["host"] =
    hostPiece === null
      ? { kind: "table" }
      : {
          kind: targetDefinition?.type === "board" ? "board" : "component",
          componentId: hostPiece,
        };
  const next = updateZone(project, zoneId, { host, shape });
  return {
    ...next,
    layouts: next.layouts.map((layout) => {
      const zoneIds = new Set(
        layout.zones.filter((zone) => zone.definitionId === zoneId).map((zone) => zone.id),
      );
      let components = layout.components.map((piece) => ({
        ...piece,
        childZoneIds: piece.childZoneIds.filter((id) => !zoneIds.has(id)),
      }));
      if (hostPiece !== null) {
        components = components.map((piece) =>
          piece.id === hostPiece
            ? { ...piece, childZoneIds: [...new Set([...piece.childZoneIds, ...zoneIds])] }
            : piece,
        );
      }
      return { ...layout, components };
    }),
  };
}

/** Reconcile starting copies after a zone's kind or player mode changes. */
function reconcileStartingPieces(
  project: Project,
  zoneId: EntityId,
  seats: readonly Seat[],
): Project {
  const definition = requireOne(project.zoneDefinitions, zoneId, "zone");
  const first = firstSeat(seats);
  let next = project;
  for (const layout of project.layouts) {
    const zones = layout.zones.filter((zone) => zone.definitionId === zoneId);
    for (const zone of zones) {
      const members = layout.components.filter((piece) => piece.zoneId === zone.id);
      for (const member of members) {
        const current = next.layouts
          .find((candidate) => candidate.id === layout.id)
          ?.components.find((piece) => piece.id === member.id);
        if (current === undefined) continue;
        const owner = definition.perSeat ? (current.owner ?? first) : null;
        const place: Place =
          definition.type === "grid"
            ? { zoneId: zone.id, player: owner }
            : { zoneId: zone.id, cell: null, player: owner };
        try {
          next = moveOnTable(next, layout.id, member.id, place);
        } catch (cause) {
          if (cause instanceof EditError && /no free cell left/.test(cause.message)) {
            const piece = project.componentDefinitions.find(
              (candidate) => candidate.id === current.definitionId,
            );
            throw new EditError(
              `“${definition.name}” has no free cell left for “${piece?.name ?? "piece"}”.`,
            );
          }
          throw cause;
        }
      }
    }
  }
  return next;
}

/** Change a zone's kind and assign cells and owners to its starting copies. */
export function setZoneKind(
  project: Project,
  zoneId: EntityId,
  type: ZoneType,
  seats: readonly Seat[] = [],
): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const updated = updateZone(project, zoneId, {
    type,
    ...(type === "grid" ? { grid: current.grid ?? { rows: 3, columns: 3 } } : {}),
  });
  const stripped = type === "stack" ? updated : stripTopVisible(updated, zoneId);
  return reconcileStartingPieces(stripped, zoneId, seats);
}

/** Change whether a zone has one copy per player and reconcile its starting copies. */
export function setPerPlayer(
  project: Project,
  zoneId: EntityId,
  perSeat: boolean,
  seats: readonly Seat[] = [],
): Project {
  const updated = updateZone(project, zoneId, { perSeat });
  return reconcileStartingPieces(updated, zoneId, seats);
}

export function setZoneGrid(
  project: Project,
  zoneId: EntityId,
  grid: { rows: number; columns: number } | null,
  seats: readonly Seat[] = [],
  layoutId?: EntityId,
): Project {
  // Size changes refuse stranded pieces; they never reconcile or move them.
  void seats;
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  if (grid !== null) {
    wholeNumber(grid.rows, "The grid row count must be a positive whole number.", 1);
    wholeNumber(grid.columns, "The grid column count must be a positive whole number.", 1);
  }
  if (grid === null) {
    const updated = { ...current };
    delete updated.grid;
    return {
      ...project,
      zoneDefinitions: replaceById(project.zoneDefinitions, zoneId, updated),
    };
  }
  const missing = current.grid?.missing?.filter(
    (cell) => cell.row < grid.rows && cell.column < grid.columns,
  );
  const nextGrid = {
    ...current.grid,
    rows: grid.rows,
    columns: grid.columns,
    ...(missing === undefined ? {} : { missing }),
  };
  const stored = omitEmptyMissing(nextGrid);
  assertGridPieces(project, zoneId, stored, layoutId);
  return updateZone(project, zoneId, { grid: stored });
}

export function setZoneShape(project: Project, zoneId: EntityId, shape: ZoneShape): Project {
  return updateZone(project, zoneId, { shape: copyShape(shape) });
}

/** Duplicate a zone as an empty zone in every layout. */
export function duplicateZone(project: Project, zoneId: EntityId): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const id = newId(project, `${current.name} copy`);
  const duplicate: ZoneDefinition = {
    ...structuredClone(current),
    id,
    name: `${current.name} copy`,
    adjacency: current.adjacency.map((adjacency) => ({
      ...adjacency,
      zoneId: id,
      targetZoneId: adjacency.targetZoneId === zoneId ? id : adjacency.targetZoneId,
    })),
  };
  return {
    ...project,
    zoneDefinitions: [...project.zoneDefinitions, duplicate],
    layouts: project.layouts.map((layout) => ({
      ...layout,
      zones: [
        ...layout.zones,
        {
          id,
          definitionId: id,
          seatId: null,
          componentIds: [],
        },
      ],
    })),
  };
}

/** Delete a zone and remove its starting pieces from every layout. */
export function deleteZone(project: Project, zoneId: EntityId): Project {
  requireOne(project.zoneDefinitions, zoneId, "zone");
  const removedZoneIds = new Set<string>([zoneId]);
  for (const layout of project.layouts) {
    for (const zone of layout.zones) {
      if (zone.definitionId === zoneId || zone.id === zoneId) removedZoneIds.add(zone.id);
    }
  }
  const layouts = project.layouts.map((layout) => {
    const removedComponentIds = new Set<string>();
    for (const component of layout.components) {
      if (removedZoneIds.has(component.zoneId)) removedComponentIds.add(component.id);
    }
    for (const zone of layout.zones) {
      if (!removedZoneIds.has(zone.id)) continue;
      for (const id of zone.componentIds) removedComponentIds.add(id);
    }
    return {
      ...layout,
      zones: layout.zones
        .filter((zone) => !removedZoneIds.has(zone.id))
        .map((zone) => ({
          ...zone,
          componentIds: zone.componentIds.filter((id) => !removedComponentIds.has(id)),
        })),
      components: layout.components
        .filter((component) => !removedComponentIds.has(component.id))
        .map((component) => ({
          ...component,
          childZoneIds: component.childZoneIds.filter((id) => !removedZoneIds.has(id)),
        })),
    };
  });
  return {
    ...project,
    zoneDefinitions: project.zoneDefinitions
      .filter((zone) => zone.id !== zoneId)
      .map((zone) => ({
        ...zone,
        adjacency: zone.adjacency.filter(
          (adjacency) =>
            !removedZoneIds.has(adjacency.zoneId) && !removedZoneIds.has(adjacency.targetZoneId),
        ),
      })),
    layouts,
  };
}

function canonicalZoneId(project: Project, id: EntityId): EntityId {
  if (project.zoneDefinitions.some((zone) => zone.id === id)) return id;
  for (const layout of project.layouts) {
    const zone = layout.zones.find((candidate) => candidate.id === id);
    if (zone !== undefined) return zone.definitionId;
  }
  return id;
}

function nextBorderId(used: Set<string>): string {
  let suffix = 1;
  while (used.has(`border-${suffix}`)) suffix += 1;
  const id = `border-${suffix}`;
  used.add(id);
  return id;
}

function border(id: string, zoneId: EntityId, targetZoneId: EntityId): ZoneAdjacency {
  return { id, zoneId, targetZoneId, kind: "zone", derivedValueId: null };
}

/** Replace borders in both directions, retaining unrelated and derived links. */
export function setBorders(
  project: Project,
  zoneId: EntityId,
  targetZoneIds: readonly EntityId[],
): Project {
  const current = requireOne(project.zoneDefinitions, zoneId, "zone");
  const sourceId = canonicalZoneId(project, zoneId);
  const layoutZoneIds = new Set(
    project.layouts.flatMap((layout) => layout.zones.map((zone) => zone.id)),
  );
  const definitionIds = new Set(project.zoneDefinitions.map((zone) => zone.id));
  for (const target of targetZoneIds) {
    if (!definitionIds.has(target) && !layoutZoneIds.has(target)) {
      throw new EditError("Choose a zone that exists in this project.");
    }
  }
  const oldTargets = new Set(
    current.adjacency
      .filter((adjacency) => adjacency.kind === "zone")
      .map((adjacency) => canonicalZoneId(project, adjacency.targetZoneId)),
  );
  const newTargets = new Set(targetZoneIds.map((target) => canonicalZoneId(project, target)));
  const affected = new Set([...oldTargets, ...newTargets]);
  for (const zone of project.zoneDefinitions) {
    for (const link of zone.adjacency) {
      if (link.kind !== "zone") continue;
      const from = canonicalZoneId(project, link.zoneId);
      const to = canonicalZoneId(project, link.targetZoneId);
      if (from === sourceId) affected.add(to);
      if (to === sourceId) affected.add(from);
    }
  }
  const definitions = new Map<string, ZoneDefinition>();
  for (const zone of project.zoneDefinitions) {
    const adjacency = zone.adjacency.filter((link) => {
      if (link.kind !== "zone") return true;
      const from = canonicalZoneId(project, link.zoneId);
      const to = canonicalZoneId(project, link.targetZoneId);
      return !((from === sourceId && affected.has(to)) || (to === sourceId && affected.has(from)));
    });
    definitions.set(
      zone.id,
      adjacency.length === zone.adjacency.length ? zone : { ...zone, adjacency },
    );
  }
  const source = definitions.get(sourceId) ?? current;
  const usedSource = new Set(source.adjacency.map((link) => link.id));
  const outgoing = targetZoneIds.map((target) =>
    border(nextBorderId(usedSource), sourceId, target),
  );
  definitions.set(sourceId, {
    ...source,
    adjacency: [...source.adjacency.filter((link) => link.kind === "derived"), ...outgoing],
  });
  for (const targetId of newTargets) {
    if (targetId === sourceId) continue;
    const target = definitions.get(targetId);
    if (target === undefined) continue;
    const used = new Set(target.adjacency.map((link) => link.id));
    const exists = target.adjacency.some(
      (link) => link.kind === "zone" && link.zoneId === targetId && link.targetZoneId === sourceId,
    );
    if (!exists) {
      definitions.set(targetId, {
        ...target,
        adjacency: [...target.adjacency, border(nextBorderId(used), targetId, sourceId)],
      });
    }
  }
  return {
    ...project,
    zoneDefinitions: project.zoneDefinitions.map((zone) => definitions.get(zone.id) ?? zone),
  };
}
