import type { ComponentDefinition, ComponentInstance, EntityId, GameState, Point, ZoneDefinition, ZoneInstance } from "@web-bg/engine";

export interface Viewport {
  width: number;
  height: number;
  zoom?: number;
  offsetX?: number;
  offsetY?: number;
}
export interface Frame { x: number; y: number; width: number; height: number }
interface Context { scale: number; zones: EntityId[]; components: EntityId[] }

function one<T extends { id: EntityId }>(items: readonly T[], id: EntityId, label: string): T {
  const matches = items.filter((item) => item.id === id);
  if (matches.length === 0) throw new Error(`Missing ${label} "${id}".`);
  if (matches.length > 1) throw new Error(`Ambiguous ${label} "${id}".`);
  return matches[0]!;
}
function zoneAndDefinition(state: GameState, id: EntityId): { zone: ZoneInstance; definition: ZoneDefinition } {
  const zone = one(state.zones, id, "zone instance");
  return { zone, definition: one(state.project.zoneDefinitions, zone.definitionId, "zone definition") };
}
function bounds(shape: ZoneDefinition["shape"]): Frame {
  if (shape.kind === "rectangle") return { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
  if (shape.points.length === 0) throw new Error("Polygon zone must contain at least one point.");
  const xs = shape.points.map((point) => point.x), ys = shape.points.map((point) => point.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
function context(state: GameState, viewport: Viewport): Context {
  return { scale: tableScale(state, viewport), zones: [], components: [] };
}
function sizeOf(state: GameState, component: ComponentInstance): ComponentDefinition["size"] {
  return one(state.project.componentDefinitions, component.definitionId, "component definition").size;
}
function viewportZoom(viewport: Viewport): number {
  const zoom = viewport.zoom === undefined ? 1 : viewport.zoom;
  if (!Number.isFinite(zoom) || zoom <= 0) throw new RangeError("Viewport zoom must be positive and finite.");
  return zoom;
}
function viewportOffset(value: number | undefined): number {
  const offset = value === undefined ? 0 : value;
  if (!Number.isFinite(offset)) throw new RangeError("Viewport offsets must be finite numbers.");
  return offset;
}
function translateFrame(frame: Frame, viewport: Viewport): Frame {
  return {
    ...frame,
    x: frame.x + viewportOffset(viewport.offsetX),
    y: frame.y + viewportOffset(viewport.offsetY),
  };
}

function validateZoneMembers(state: GameState, zone: ZoneInstance): void {
  for (const id of zone.componentIds) {
    const component = one(state.components, id, "zone component instance");
    const globalCount = state.zones.filter((candidate) => candidate.componentIds.includes(id)).length;
    if (component.zoneId !== zone.id || zone.componentIds.filter((memberId) => memberId === id).length !== 1 || globalCount !== 1)
      throw new Error(`Zone "${zone.id}" has inconsistent membership for component "${id}".`);
  }
  for (const component of state.components)
    if (component.zoneId === zone.id && zone.componentIds.filter((id) => id === component.id).length !== 1)
      throw new Error(`Zone "${zone.id}" is missing reverse membership for component "${component.id}".`);
}

function arrange(state: GameState, component: ComponentInstance, zone: ZoneInstance, definition: ZoneDefinition, frame: Frame, scale: number): Frame {
  const gap = 2 * scale, ownSize = sizeOf(state, component);
  const own = { width: ownSize.width * scale, height: ownSize.height * scale };
  if (definition.type === "grid") {
    const cell = component.cell;
    if (cell === null) throw new Error(`Grid component "${component.id}" has no cell address.`);
    const members = zone.componentIds.map((id) => one(state.components, id, "zone component instance"));
    const sizes = members.map((member) => sizeOf(state, member));
    const cellWidth = Math.max(...sizes.map((size) => size.width)) * scale;
    const cellHeight = Math.max(...sizes.map((size) => size.height)) * scale;
    const sameCell = members.filter((member) => member.cell?.row === cell.row && member.cell?.column === cell.column);
    const offset = sameCell.findIndex((member) => member.id === component.id) * gap;
    return { x: frame.x + cell.column * cellWidth + offset, y: frame.y + cell.row * cellHeight + offset, ...own };
  }
  if (definition.type === "stack") {
    const index = zone.componentIds.indexOf(component.id);
    return { x: frame.x + index * gap, y: frame.y + index * gap, ...own };
  }
  let x = frame.x, y = frame.y, rowHeight = 0;
  for (const memberId of zone.componentIds) {
    const member = one(state.components, memberId, "zone component instance"), size = sizeOf(state, member);
    const width = size.width * scale, height = size.height * scale;
    if (definition.type === "pool" && x > frame.x && x + width > frame.x + frame.width) {
      x = frame.x; y += rowHeight + gap; rowHeight = 0;
    }
    if (memberId === component.id) return { x, y, width, height };
    x += width + gap; rowHeight = Math.max(rowHeight, height);
  }
  throw new Error(`Component "${component.id}" is missing from zone "${zone.id}".`);
}

function componentFrameInner(state: GameState, id: EntityId, ctx: Context): Frame {
  if (ctx.components.includes(id)) throw new Error(`Component host cycle detected at "${id}".`);
  const component = one(state.components, id, "component instance");
  const { zone, definition: zoneDefinition } = zoneAndDefinition(state, component.zoneId);
  one(state.project.componentDefinitions, component.definitionId, "component definition");
  ctx.components.push(id);
  try { const frame = zoneFrameInner(state, zone.id, ctx); return arrange(state, component, zone, zoneDefinition, frame, ctx.scale); }
  finally { ctx.components.pop(); }
}
function zoneFrameInner(state: GameState, id: EntityId, ctx: Context): Frame {
  if (ctx.zones.includes(id)) throw new Error(`Zone host cycle detected at zone "${id}".`);
  const { zone, definition } = zoneAndDefinition(state, id);
  validateZoneMembers(state, zone);
  const local = bounds(definition.shape);
  ctx.zones.push(id);
  try {
    if (definition.host.kind === "table")
      return { x: local.x * ctx.scale, y: local.y * ctx.scale, width: local.width * ctx.scale, height: local.height * ctx.scale };
    const host = one(state.components, definition.host.componentId, "host component instance");
    const parent = componentFrameInner(state, host.id, ctx);
    return { x: parent.x + local.x * ctx.scale, y: parent.y + local.y * ctx.scale, width: local.width * ctx.scale, height: local.height * ctx.scale };
  } finally { ctx.zones.pop(); }
}

export function tableScale(state: GameState, viewport: Viewport): number {
  const dimensions = [state.project.table.width, state.project.table.height, viewport.width, viewport.height];
  if (dimensions.some((value) => !Number.isFinite(value) || value <= 0)) throw new RangeError("Table and viewport dimensions must be positive finite numbers.");
  const zoom = viewportZoom(viewport);
  viewportOffset(viewport.offsetX);
  viewportOffset(viewport.offsetY);
  const scale = Math.min(viewport.width / state.project.table.width, viewport.height / state.project.table.height) * zoom;
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError("Computed table scale must be positive and finite.");
  return scale;
}
export function zoomViewport(viewport: Viewport, nextZoom: number, cursor: Point): Viewport {
  if (!Number.isFinite(nextZoom) || !Number.isFinite(cursor.x) || !Number.isFinite(cursor.y))
    throw new RangeError("Zoom and cursor coordinates must be finite numbers.");
  const oldZoom = viewportZoom(viewport);
  const offsetX = viewportOffset(viewport.offsetX), offsetY = viewportOffset(viewport.offsetY);
  const zoom = Math.min(4, Math.max(0.25, nextZoom));
  const worldX = (cursor.x - offsetX) / oldZoom, worldY = (cursor.y - offsetY) / oldZoom;
  const nextOffsetX = cursor.x - worldX * zoom, nextOffsetY = cursor.y - worldY * zoom;
  if (![worldX, worldY, nextOffsetX, nextOffsetY].every(Number.isFinite))
    throw new RangeError("Zoom transform must produce finite coordinates.");
  return { width: viewport.width, height: viewport.height, zoom, offsetX: nextOffsetX, offsetY: nextOffsetY };
}
export function zoneFrame(state: GameState, zoneId: EntityId, viewport: Viewport): Frame {
  return translateFrame(zoneFrameInner(state, zoneId, context(state, viewport)), viewport);
}
export function componentFrame(state: GameState, componentId: EntityId, viewport: Viewport): Frame {
  return translateFrame(componentFrameInner(state, componentId, context(state, viewport)), viewport);
}
export function zonePolygon(state: GameState, zoneId: EntityId, viewport: Viewport): Point[] {
  const frame = zoneFrame(state, zoneId, viewport), { definition } = zoneAndDefinition(state, zoneId);
  if (definition.shape.kind === "rectangle") return [
    { x: frame.x, y: frame.y }, { x: frame.x + frame.width, y: frame.y },
    { x: frame.x + frame.width, y: frame.y + frame.height }, { x: frame.x, y: frame.y + frame.height },
  ];
  const local = bounds(definition.shape), scale = tableScale(state, viewport);
  return definition.shape.points.map((point) => ({ x: frame.x + (point.x - local.x) * scale, y: frame.y + (point.y - local.y) * scale }));
}
export function pointInPolygon(point: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index]!, b = polygon[(index + 1) % polygon.length]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const cross = (point.x - a.x) * dy - (point.y - a.y) * dx;
    const tolerance = 1e-9 * Math.max(1, Math.abs((point.x - a.x) * dy), Math.abs((point.y - a.y) * dx));
    if (Math.abs(cross) <= tolerance &&
        point.x >= Math.min(a.x, b.x) && point.x <= Math.max(a.x, b.x) &&
        point.y >= Math.min(a.y, b.y) && point.y <= Math.max(a.y, b.y)) return true;
    if ((a.y > point.y) !== (b.y > point.y)) {
      const intersectionX = a.x + (point.y - a.y) * dx / dy;
      if (point.x < intersectionX) inside = !inside;
    }
  }
  return inside;
}
function pointInFrame(point: Point, frame: Frame): boolean {
  return point.x >= frame.x && point.x <= frame.x + frame.width &&
    point.y >= frame.y && point.y <= frame.y + frame.height;
}
export function hitTest(state: GameState, viewport: Viewport, point: Point): { componentId: EntityId | null; zoneId: EntityId | null } {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new RangeError("Hit-test point coordinates must be finite numbers.");
  tableScale(state, viewport);
  const zones = state.zones
    .map((zone, index) => ({ zone, index, depth: zoneDepth(state, zone.id) }))
    .sort((a, b) => b.depth - a.depth || b.index - a.index);
  for (const { zone } of zones) {
    for (let index = zone.componentIds.length - 1; index >= 0; index--) {
      const componentId = zone.componentIds[index]!;
      if (pointInFrame(point, componentFrame(state, componentId, viewport)))
        return { componentId, zoneId: zone.id };
    }
  }
  for (const { zone } of zones)
    if (pointInPolygon(point, zonePolygon(state, zone.id, viewport))) return { componentId: null, zoneId: zone.id };
  return { componentId: null, zoneId: null };
}
export function zoneDepth(state: GameState, zoneId: EntityId): number {
  const visiting: EntityId[] = [];
  function depth(id: EntityId): number {
    if (visiting.includes(id)) throw new Error(`Zone host cycle detected at zone "${id}".`);
    const { zone, definition } = zoneAndDefinition(state, id);
    validateZoneMembers(state, zone);
    if (definition.host.kind === "table") return 0;
    visiting.push(id);
    try {
      const host = one(state.components, definition.host.componentId, "host component instance");
      const hostZone = one(state.zones, host.zoneId, "zone instance for host component");
      return 1 + depth(hostZone.id);
    } finally { visiting.pop(); }
  }
  return depth(zoneId);
}
