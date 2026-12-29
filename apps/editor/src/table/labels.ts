import type { Box } from "./layout.js";
import type { SceneCountItem, SceneLabelItem, ScreenZone } from "./types.js";

export type AnnotationItem = SceneLabelItem | SceneCountItem;
export interface Annotation {
  item: AnnotationItem;
  zoneId: string;
  area: number;
  order: number;
  tray: boolean;
}

const STRIP_HEIGHT = 18;
const MIN_NAME_WIDTH = 24;
const COUNT_PADDING = 16;
const NAME_GAP = 8;
const EXPAND_GAP = 2;
const HELPER_ICON_WIDTH = 18;
const TRAY_INSET = 12;

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function ellipsis(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (measure(`${text.slice(0, middle)}…`) <= width) low = middle;
    else high = middle - 1;
  }
  return `${text.slice(0, low)}…`;
}

function showCount(zone: ScreenZone): boolean {
  const type = zone.layout.definition.type;
  return (
    type === "stack" ||
    zone.layout.hidden ||
    ((type === "pool" || type === "row") && zone.layout.count > 5)
  );
}

/** Make the two annotation frames for every zone before resolving collisions. */
export function makeAnnotations(
  zones: readonly ScreenZone[],
  measure: (text: string, size: number, bold: boolean) => number,
  trayLabel?: (zone: ScreenZone) => string,
): Annotation[] {
  const result: Annotation[] = [];
  let order = 0;
  for (const zone of zones) {
    const id = zone.layout.zoneId;
    const full =
      zone.tray && trayLabel !== undefined ? trayLabel(zone) : zone.layout.definition.name;
    const withCount = showCount(zone);
    const countText = String(zone.layout.count);
    const countWidth = withCount ? Math.max(24, measure(countText, 13, false) + COUNT_PADDING) : 0;
    const inset = zone.tray ? TRAY_INSET : 0;
    const helper = zone.layout.definition.shownInPlay === false;
    const helperWidth = helper ? HELPER_ICON_WIDTH : 0;
    const nameWidth = Math.max(
      0,
      zone.box.width - 2 * inset - (withCount ? countWidth + NAME_GAP : 0) - helperWidth,
    );
    // The names of table zones keep a little distance from the zone below them.
    const y = zone.tray ? zone.box.y + 6 : zone.box.y - STRIP_HEIGHT - 2;
    const hosted = zone.layout.definition.host.kind !== "table";
    if ((!hosted || zone.box.width >= 60 || helper) && (nameWidth >= MIN_NAME_WIDTH || helper)) {
      const item: SceneLabelItem = {
        kind: "label",
        id: `label:${id}`,
        zoneId: id,
        text: ellipsis(full, nameWidth, (text) => measure(text, 13, false)),
        full,
        box: { x: zone.box.x + inset, y, width: nameWidth, height: STRIP_HEIGHT },
        ...(helper
          ? {
              helper: true,
              iconBox: {
                x: zone.box.x + inset + nameWidth + 4,
                y: y + 2,
                width: 14,
                height: 14,
              },
            }
          : {}),
      };
      result.push({
        item,
        zoneId: id,
        area: zone.box.width * zone.box.height,
        order: order++,
        tray: zone.tray,
      });
    }
    if (withCount) {
      const item: SceneCountItem = {
        kind: "count",
        id: `count:${id}`,
        zoneId: id,
        text: countText,
        box: {
          x: zone.box.x + zone.box.width - inset - countWidth,
          y,
          width: countWidth,
          height: STRIP_HEIGHT,
        },
      };
      result.push({
        item,
        zoneId: id,
        area: zone.box.width * zone.box.height,
        order: order++,
        tray: zone.tray,
      });
    }
  }
  return result;
}

interface ResolveOptions {
  measure?: (text: string, size: number, bold: boolean) => number;
  bounds?: { left: number; right: number };
}

function annotationCollision(
  box: Box,
  candidate: Annotation,
  annotations: readonly Annotation[],
): boolean {
  const padded = {
    ...box,
    x: box.x - EXPAND_GAP,
    width: box.width + EXPAND_GAP * 2,
  };
  return annotations.some(
    (other) => other.item.id !== candidate.item.id && intersects(padded, other.item.box),
  );
}

function pieceCollision(box: Box, candidate: Annotation, zones: readonly ScreenZone[]): boolean {
  return zones.some(
    (zone) =>
      zone.layout.zoneId !== candidate.zoneId &&
      zone.pieces.some((piece) => intersects(box, piece.box)),
  );
}

function zoneCollision(box: Box, candidate: Annotation, zones: readonly ScreenZone[]): boolean {
  return zones.some((zone) => zone.layout.zoneId !== candidate.zoneId && intersects(box, zone.box));
}

function expandLabel(
  candidate: Annotation,
  annotations: readonly Annotation[],
  zones: readonly ScreenZone[],
  options: ResolveOptions,
): Annotation {
  const item = candidate.item;
  if (item.kind !== "label" || item.text === item.full || options.measure === undefined) {
    return candidate;
  }
  const width = options.measure(item.full, 13, false);
  if (width <= item.box.width) return candidate;
  const original = item.box;
  const bases = [
    original.x,
    original.x + original.width - width,
    original.x + (original.width - width) / 2,
    original.x + original.width + width,
  ];
  const tried = new Set<number>();
  const maxOffset = width + original.width;
  for (const base of bases) {
    for (let offset = 0; offset <= maxOffset; offset += 1) {
      const positions = offset === 0 ? [base] : [base + offset, base - offset];
      for (const x of positions) {
        if (tried.has(x)) continue;
        tried.add(x);
        if (
          options.bounds !== undefined &&
          (x < options.bounds.left || x + width > options.bounds.right)
        ) {
          continue;
        }
        const box = { ...original, x, width };
        if (
          annotationCollision(box, candidate, annotations) ||
          pieceCollision(box, candidate, zones) ||
          zoneCollision(box, candidate, zones)
        ) {
          continue;
        }
        return { ...candidate, item: { ...item, text: item.full, box } };
      }
    }
  }
  return candidate;
}

/** Keep larger zones' annotations and remove frames that collide with earlier ones. */
export function resolveAnnotations(
  annotations: readonly Annotation[],
  zones: readonly ScreenZone[],
  options: ResolveOptions = {},
): AnnotationItem[] {
  const priority = [...annotations].sort((a, b) => b.area - a.area || a.order - b.order);
  const kept: Annotation[] = [];
  for (const original of priority) {
    const candidate = expandLabel(original, annotations, zones, options);
    const box = candidate.item.box;
    const annotationCollision = kept.some((other) => intersects(box, other.item.box));
    const pieceCollision = zones.some(
      (zone) =>
        zone.layout.zoneId !== candidate.zoneId &&
        zone.pieces.some((piece) => intersects(box, piece.box)),
    );
    if (!annotationCollision && !pieceCollision) kept.push(candidate);
  }
  return kept.sort((a, b) => a.order - b.order).map((annotation) => annotation.item);
}
