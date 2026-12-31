import { axisCellName } from "../cellNames.js";
import { tokens } from "../theme/tokens.js";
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

export const STRIP_HEIGHT = 18;
const MIN_NAME_WIDTH = 24;
const COUNT_PADDING = 16;
const NAME_GAP = 8;
const EXPAND_GAP = 2;
/** Room between a widened name with its count and the next name. */
const STRIP_GAP = 8;
const HELPER_ICON_WIDTH = 18;
const TRAY_INSET = 12;
const CELL_NAME_SIZE = Number.parseFloat(tokens.type.caption.size);
const CELL_NAME_HEIGHT = Number.parseFloat(tokens.type.caption.lineHeight);
const CELL_NAME_GAP = Number.parseFloat(tokens.spacing.s1);
const PLAYER_BADGE_WIDTH = 20;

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

function cellNameAnnotations(
  zone: ScreenZone,
  measure: (text: string, size: number, bold: boolean) => number,
  order: number,
): Annotation[] {
  const definition = zone.layout.definition;
  const names = definition.cellNames;
  const grid = definition.grid;
  if (names === undefined || grid === undefined || zone.cells.length === 0) return [];
  const result: Annotation[] = [];
  const stride = Math.min(...zone.cells.map((cell) => cell.box.width)) < 20 ? 2 : 1;
  const add = (
    text: string,
    cell: ScreenZone["cells"][number],
    edge: "left" | "bottom",
    key: string,
  ): void => {
    const width = measure(text, CELL_NAME_SIZE, false) + 4;
    const centreX = cell.box.x + cell.box.width / 2;
    const centreY = cell.box.y + cell.box.height / 2;
    const box = edge === "left"
      ? {
          x: cell.box.x - width - CELL_NAME_GAP,
          y: centreY - CELL_NAME_HEIGHT / 2,
          width,
          height: CELL_NAME_HEIGHT,
        }
      : {
          x: centreX - width / 2,
          y: cell.box.y + cell.box.height + CELL_NAME_GAP,
          width,
          height: CELL_NAME_HEIGHT,
        };
    result.push({
      item: {
        kind: "label",
        id: `cell-name:${zone.layout.zoneId}:${key}`,
        zoneId: zone.layout.zoneId,
        text,
        full: text,
        box,
        cellName: true,
        align: edge === "bottom" ? "center" : "left",
      },
      zoneId: zone.layout.zoneId,
      area: width * CELL_NAME_HEIGHT,
      order: order + result.length,
      tray: zone.tray,
    });
  };
  for (let row = 0; row < grid.rows; row += 1) {
    if (row % stride !== 0) continue;
    const candidates = zone.cells.filter((cell) => cell.cell.row === row);
    const cell = candidates.reduce<(typeof candidates)[number] | undefined>(
      (left, candidate) =>
        left === undefined || candidate.cell.column < left.cell.column ? candidate : left,
      undefined,
    );
    if (cell === undefined) continue;
    const index = names.fromBottom === true ? grid.rows - 1 - row : row;
    add(axisCellName(names.rows, index), cell, "left", `row:${row}`);
  }
  for (let column = 0; column < grid.columns; column += 1) {
    if (column % stride !== 0) continue;
    const candidates = zone.cells.filter((cell) => cell.cell.column === column);
    const cell = candidates.reduce<(typeof candidates)[number] | undefined>(
      (left, candidate) =>
        left === undefined || candidate.cell.row > left.cell.row ? candidate : left,
      undefined,
    );
    if (cell === undefined) continue;
    add(axisCellName(names.columns, column), cell, "bottom", `column:${column}`);
  }
  return result;
}

/** Make the two annotation frames for every zone before resolving collisions. */
export function makeAnnotations(
  zones: readonly ScreenZone[],
  measure: (text: string, size: number, bold: boolean) => number,
  trayLabel?: (zone: ScreenZone) => string,
  stripWidths: ReadonlyMap<string, number> = new Map(),
): Annotation[] {
  const result: Annotation[] = [];
  let order = 0;
  for (const zone of zones) {
    const id = zone.layout.zoneId;
    const full =
      zone.tray && trayLabel !== undefined
        ? trayLabel(zone)
        : (zone.layout.label ?? zone.layout.definition.name);
    const stripWidth = stripWidths.get(id) ?? 0;
    const withCount = showCount(zone) && stripWidth === 0;
    const player = zone.layout.ghost === undefined ? zone.layout.player : undefined;
    const badgeWidth = player === undefined ? 0 : PLAYER_BADGE_WIDTH;
    const countText = String(zone.layout.count);
    const countWidth = withCount ? Math.max(24, measure(countText, 13, false) + COUNT_PADDING) : 0;
    const inset = zone.tray ? TRAY_INSET : 0;
    const helper = zone.layout.definition.shownInPlay === false;
    const helperWidth = helper ? HELPER_ICON_WIDTH : 0;
    const nameWidth = Math.max(
      0,
      zone.box.width -
        2 * inset -
        (withCount ? countWidth + NAME_GAP : 0) -
        helperWidth -
        (stripWidth > 0 ? stripWidth + NAME_GAP : 0),
    );
    // The names of table zones keep a little distance from the zone below them.
    const y = zone.tray ? zone.box.y + 6 : zone.box.y - STRIP_HEIGHT - 2;
    const hosted = zone.layout.definition.host.kind !== "table";
    const minimumName = stripWidth > 0 ? 12 : MIN_NAME_WIDTH;
    if ((!hosted || zone.box.width >= 60 || helper) && (nameWidth >= minimumName || helper)) {
      const item: SceneLabelItem = {
        kind: "label",
        id: `label:${id}`,
        zoneId: id,
        text: ellipsis(full, Math.max(0, nameWidth - badgeWidth), (text) =>
          measure(text, 13, false),
        ),
        full,
        box: { x: zone.box.x + inset, y, width: nameWidth, height: STRIP_HEIGHT },
        ...(player === undefined ? {} : { player }),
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
    const cellNames = cellNameAnnotations(zone, measure, order);
    result.push(...cellNames);
    order += cellNames.length;
  }
  return result;
}

interface ResolveOptions {
  measure?: (text: string, size: number, bold: boolean) => number;
  bounds?: { left: number; right: number };
  stripWidths?: ReadonlyMap<string, number>;
  stripPins?: readonly { zoneId: string; box: Box }[];
}

/**
 * Give a name that is cut off its full width, when there is room to the right of its zone. It
 * starts where it did, and the icon and the count move along behind it.
 */
function widenNames(
  annotations: readonly Annotation[],
  zones: readonly ScreenZone[],
  options: ResolveOptions,
): Annotation[] {
  const result = [...annotations];
  const { measure, bounds } = options;
  if (measure === undefined) return result;
  for (const [index, annotation] of annotations.entries()) {
    const item = annotation.item;
    if (item.kind !== "label" || item.text === item.full) continue;
    if ((options.stripWidths?.get(annotation.zoneId) ?? 0) > 0) continue;
    const width =
      Math.ceil(measure(item.full, 13, false)) + 1 +
      (item.player === undefined ? 0 : PLAYER_BADGE_WIDTH);
    const iconWidth = item.iconBox === undefined ? 0 : HELPER_ICON_WIDTH;
    const countIndex = result.findIndex(
      (other) => other.item.kind === "count" && other.zoneId === annotation.zoneId,
    );
    const count = countIndex < 0 ? undefined : result[countIndex]!;
    const countWidth = count === undefined ? 0 : NAME_GAP + count.item.box.width;
    const strip = {
      ...item.box,
      width: width + iconWidth + countWidth + STRIP_GAP,
    };
    const blocked =
      (bounds !== undefined && strip.x + strip.width > bounds.right) ||
      result.some(
        (other) => other.zoneId !== annotation.zoneId && intersects(strip, other.item.box),
      ) ||
      zones.some(
        (zone) =>
          zone.layout.zoneId !== annotation.zoneId &&
          (intersects(strip, zone.box) || zone.pieces.some((piece) => intersects(strip, piece.box))),
      );
    if (blocked) continue;
    const { iconBox } = item;
    result[index] = {
      ...annotation,
      item: {
        ...item,
        text: item.full,
        box: { ...item.box, width },
        ...(iconBox === undefined
          ? {}
          : { iconBox: { ...iconBox, x: item.box.x + width + EXPAND_GAP } }),
      },
    };
    if (count !== undefined) {
      result[countIndex] = {
        ...count,
        item: {
          ...count.item,
          box: { ...count.item.box, x: item.box.x + width + iconWidth + NAME_GAP },
        },
      };
    }
  }
  return result;
}

/** Keep larger zones' annotations and remove frames that collide with earlier ones. */
export function resolveAnnotations(
  annotations: readonly Annotation[],
  zones: readonly ScreenZone[],
  options: ResolveOptions = {},
): AnnotationItem[] {
  const priority = widenNames(annotations, zones, options).sort((a, b) => b.area - a.area || a.order - b.order);
  const kept: Annotation[] = [];
  for (const candidate of priority) {
    const box = candidate.item.box;
    const annotationCollision = kept.some((other) => intersects(box, other.item.box));
    const stripCollision = (options.stripPins ?? []).some((pin) => intersects(box, pin.box));
    const pieceCollision = zones.some(
      (zone) =>
        zone.layout.zoneId !== candidate.zoneId &&
        zone.pieces.some((piece) => intersects(box, piece.box)),
    );
    if (!annotationCollision && !stripCollision && !pieceCollision) kept.push(candidate);
  }
  return kept.sort((a, b) => a.order - b.order).map((annotation) => annotation.item);
}
