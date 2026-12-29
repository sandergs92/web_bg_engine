import { initializeEditorGame } from "./game.js";
import type { EntityId, Project, Seat, Visibility, ZoneDefinition, ZoneType } from "@web-bg/engine";

const zoneTypes: readonly ZoneType[] = ["stack", "pool", "grid", "row", "track", "hand"];
const visibilities: readonly Visibility[] = ["public", "owner-only", "hidden-from-all"];

function nextId(prefix: string, ids: readonly string[]): string {
  const used = new Set(ids);
  let n = 1;
  while (used.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

/** Return the smallest positive zone definition ID not already in use. */
export function nextZoneId(project: Project): string {
  return nextId("zone", project.zoneDefinitions.map((zone) => zone.id));
}

/** Return the smallest positive adjacency ID not already used by a zone. */
export function nextAdjacencyId(zone: ZoneDefinition): string {
  return nextId("adjacency", zone.adjacency.map((adjacency) => adjacency.id));
}

function finite(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value); }

function optionalId(value: string | null, label: string): void {
  if (value !== null && (typeof value !== "string" || value.trim().length === 0)) { throw new Error(`${label} must be null or a nonempty string.`); }
}

function validateShape(zone: ZoneDefinition): void {
  const shape = zone.shape;
  if (shape === null || typeof shape !== "object") { throw new Error(`Zone "${zone.id}" must have a shape.`); }
  if (shape.kind === "rectangle") {
    if (!finite(shape.x) || !finite(shape.y)) { throw new RangeError(`Rectangle zone "${zone.id}" x/y must be finite numbers.`); }
    if (!finite(shape.width) || shape.width <= 0 || !finite(shape.height) || shape.height <= 0) { throw new RangeError(`Rectangle zone "${zone.id}" width/height must be positive finite numbers.`); }
    return;
  }
  if (shape.kind === "polygon") {
    if (!Array.isArray(shape.points) || shape.points.length < 3) { throw new RangeError(`Polygon zone "${zone.id}" must have at least three points.`); }
    if (shape.points.some((point) =>
      point === null || typeof point !== "object" || !finite(point.x) || !finite(point.y))) {
      throw new RangeError(`Polygon zone "${zone.id}" points must have finite numeric x/y.`);
    }
    return;
  }
  throw new RangeError(`Zone "${zone.id}" has an unknown shape kind.`);
}

export function validateDefinition(zone: ZoneDefinition): void {
  if (zone === null || typeof zone !== "object") {
    throw new Error("Zone definition must be an object.");
  }
  if (typeof zone.name !== "string" || zone.name.trim().length === 0) {
    throw new Error(`Zone "${zone.id}" name must be a nonempty string.`);
  }
  if (!zoneTypes.includes(zone.type)) {
    throw new RangeError(`Zone "${zone.id}" has an unknown type.`);
  }
  if (!visibilities.includes(zone.visibility)) {
    throw new RangeError(`Zone "${zone.id}" has an unknown visibility.`);
  }
  if (typeof zone.perSeat !== "boolean") {
    throw new Error(`Zone "${zone.id}" perSeat must be boolean.`);
  }
  optionalId(zone.roleGranted, `Zone "${zone.id}" roleGranted`);
  optionalId(zone.owner, `Zone "${zone.id}" owner`);
  const host = zone.host;
  if (host === null || typeof host !== "object") { throw new Error(`Zone "${zone.id}" must have a host.`); }
  if (host.kind !== "table" && host.kind !== "board" && host.kind !== "component") {
    throw new RangeError(`Zone "${zone.id}" has an unknown host kind.`);
  }
  if (host.kind !== "table" &&
      (typeof host.componentId !== "string" || host.componentId.trim().length === 0)) {
    throw new Error(`Zone "${zone.id}" host componentId must be a nonempty string.`);
  }
  validateShape(zone);
}

/** Replace one zone definition and verify every layout with the engine. */
export function updateZoneDefinition(
  project: Project,
  zoneId: EntityId,
  zone: ZoneDefinition,
  seats: readonly Seat[],
): Project {
  const matches = project.zoneDefinitions.filter((item) => item.id === zoneId);
  if (matches.length !== 1) {
    throw new Error(`Zone "${zoneId}" must match exactly one definition.`);
  }
  if (zone === null || typeof zone !== "object" || zone.id !== zoneId) {
    throw new Error("Zone definition ID is immutable.");
  }
  validateDefinition(zone);

  // Clone before initialization so a rejected edit cannot mutate either input.
  const next = structuredClone(project) as Project;
  const index = next.zoneDefinitions.findIndex((item) => item.id === zoneId);
  next.zoneDefinitions[index] = structuredClone(zone);
  for (const layout of next.layouts) {
    initializeEditorGame(next, layout.id, structuredClone(seats) as Seat[], 0);
  }
  return next;
}
