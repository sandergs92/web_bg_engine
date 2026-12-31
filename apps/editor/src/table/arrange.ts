import type {
  CardFace,
  CellAddress,
  ComponentInstance,
  ComponentStateLook,
  EntityId,
  Point,
  Size,
  ZoneDefinition,
} from "@web-bg/engine";
import { centroid, clamp, fit, inset, inside, required } from "./geometry.js";
import type { Box, CellGeometry } from "./geometry.js";
import { hexGridCells } from "./hex.js";
import { squareGridCells } from "./square.js";

export interface Member {
  source: ComponentInstance;
  size: Size;
  revealed: boolean;
  /** Whether the viewer sees where the piece lies, though perhaps not what it is. */
  placeKnown: boolean;
  key: string;
  cell: CellAddress | null;
  face: "front" | "back";
  back: CardFace | null;
  look: ComponentStateLook;
  stateName?: string;
  choosable: boolean;
}
export interface PiecePile {
  key: string;
  count: number;
  /** Choice keys; hidden component identities never enter the scene. */
  members: EntityId[];
}
export interface Placed {
  member: Member;
  box: Box;
  scale: number;
  pile?: PiecePile;
  pileTop?: boolean;
}
type Prepared = { member: Member; size: Size; scale: number };
type PreparedGroup = { key: string; members: Prepared[] };

function footprint(member: Member): Size {
  return member.look === "turned"
    ? { width: member.size.height, height: member.size.width }
    : member.size;
}

function pileKey(member: Member): string {
  if (!member.revealed) {
    const back = JSON.stringify(member.back) ?? "null";
    return `back:${back}:${member.size.width}x${member.size.height}`;
  }
  return `equal:${member.source.definitionId}:${member.source.state ?? ""}:${member.revealed}`;
}

function equalGroups(members: readonly Prepared[]): PreparedGroup[] {
  const groups: PreparedGroup[] = [];
  for (const member of members) {
    const key = pileKey(member.member);
    const group = groups.find((candidate) => candidate.key === key);
    if (group === undefined) groups.push({ key, members: [member] });
    else group.members.push(member);
  }
  return groups;
}

function pileFor(group: PreparedGroup): PiecePile {
  return {
    key: group.key,
    count: group.members.length,
    members: [...group.members]
      .reverse()
      .filter((piece) => piece.member.choosable)
      .map((piece) => piece.member.key),
  };
}

const PADDING = 4;
const GAP = 3;

/** Place the members of one zone inside its box. */
export function arrange(
  definition: ZoneDefinition,
  box: Box,
  polygon: Point[],
  members: readonly Member[],
  tray: boolean,
  hidden = false,
  redactHidden = false,
): { pieces: Placed[]; cells: CellGeometry[] } {
  const inner = inset(box, PADDING);
  if (definition.type === "grid" && !hidden) {
    return arrangeGrid(definition, box, inner, members, redactHidden);
  }
  const prepared = members.map((member) => ({
    member,
    ...fit(footprint(member), inner.width, inner.height),
  }));
  if (definition.type === "grid") {
    // Which cell a hidden piece is in is hidden as well, so the backs lie together.
    const { cells } = arrangeGrid(definition, box, inner, []);
    return { cells, pieces: arrangePool(inner, prepared) };
  }
  if (definition.type === "stack") {
    const shown = prepared.slice(-3),
      offset = Math.max(0, shown.length - 1);
    const scaled = shown.map((piece) => ({
      ...piece,
      ...fit(footprint(piece.member), inner.width - offset, inner.height - offset),
    }));
    const width = Math.max(0, ...scaled.map((piece, index) => index + piece.size.width)),
      height = Math.max(0, ...scaled.map((piece, index) => index + piece.size.height));
    const x = inner.x + (inner.width - width) / 2,
      y = inner.y + (inner.height - height) / 2;
    return {
      cells: [],
      pieces: scaled.map((piece, index) => ({
        member: piece.member,
        scale: piece.scale,
        box: { x: x + index, y: y + index, width: piece.size.width, height: piece.size.height },
      })),
    };
  }
  if (
    definition.stackEqual === true &&
    (definition.type === "row" ||
      definition.type === "track" ||
      definition.type === "hand" ||
      definition.type === "pool")
  ) {
    return arrangeEqual(definition, inner, prepared, polygon);
  }
  if (definition.type === "row" || definition.type === "track" || definition.type === "hand") {
    const total = prepared.reduce((sum, piece) => sum + piece.size.width, 0);
    const gap =
      !tray && prepared.length > 1 && total + GAP * (prepared.length - 1) > inner.width
        ? (inner.width - total) / (prepared.length - 1)
        : GAP;
    const used = total + GAP * Math.max(0, prepared.length - 1);
    let x = inner.x + (tray ? 0 : Math.max(0, (inner.width - used) / 2));
    return {
      cells: [],
      pieces: prepared.map((piece) => {
        const placed: Placed = {
          member: piece.member,
          scale: piece.scale,
          box: {
            x,
            y: inner.y + (inner.height - piece.size.height) / 2,
            width: piece.size.width,
            height: piece.size.height,
          },
        };
        x += piece.size.width + gap;
        return placed;
      }),
    };
  }
  if (definition.shape.kind === "polygon")
    return { cells: [], pieces: arrangePolygon(inner, polygon, prepared) };
  return { cells: [], pieces: arrangePool(inner, prepared) };
}
function arrangeEqual(
  definition: ZoneDefinition,
  inner: Box,
  members: readonly Prepared[],
  polygon: readonly Point[],
): { pieces: Placed[]; cells: CellGeometry[] } {
  const ordered = equalGroups(members);
  if (definition.type === "row" || definition.type === "track" || definition.type === "hand") {
    return { cells: [], pieces: arrangeEqualRow(inner, ordered) };
  }
  return {
    cells: [],
    pieces: arrangeEqualPool(
      inner,
      ordered,
      definition.shape.kind === "polygon" ? polygon : [],
    ),
  };
}

function arrangeEqualRow(
  inner: Box,
  groups: readonly PreparedGroup[],
): Placed[] {
  const desired = groups.map((group) =>
    Math.max(...group.members.map((piece) => piece.size.width)),
  );
  const total = desired.reduce((sum, width) => sum + width, 0);
  const factor =
    groups.length > 1 && total + GAP * (groups.length - 1) > inner.width
      ? Math.max(0.01, (inner.width - GAP * (groups.length - 1)) / total)
      : 1;
  const scaled = groups.map((group) => ({
    ...group,
    members: group.members.map((piece) => ({
      ...piece,
      size: { width: piece.size.width * factor, height: piece.size.height * factor },
      scale: piece.scale * factor,
    })),
  }));
  const slots = scaled.map((group) => ({
    group,
    width: Math.max(...group.members.map((piece) => piece.size.width)),
  }));
  const gap = GAP;
  const used =
    slots.reduce((sum, slot) => sum + slot.width, 0) + gap * Math.max(0, slots.length - 1);
  let x = inner.x + Math.max(0, (inner.width - used) / 2);
  const result: Placed[] = [];
  for (const { group, width } of slots) {
    const pile = group.members.length > 1 ? pileFor(group) : undefined;
    const topIndex = group.members.length - 1;
    const top = group.members[topIndex]!;
    const y = inner.y + (inner.height - top.size.height) / 2;
    group.members.forEach((piece, index) => {
      const depth = topIndex - index;
      result.push({
        member: piece.member,
        scale: piece.scale,
        box: {
          x: x + depth * 1.5,
          y: y + depth * 1.5,
          width: piece.size.width,
          height: piece.size.height,
        },
        ...(pile === undefined ? {} : { pile, pileTop: index === topIndex }),
      });
    });
    x += width + gap;
  }
  return result;
}

function arrangeEqualPool(
  inner: Box,
  groups: readonly PreparedGroup[],
  polygon: readonly Point[],
): Placed[] {
  const tops = groups.map((group) => group.members.at(-1)!);
  const placedTops =
    polygon.length > 0 ? arrangePolygon(inner, polygon, tops) : arrangePool(inner, tops);
  const result: Placed[] = [];
  placedTops.forEach((top, groupIndex) => {
    const group = groups[groupIndex];
    if (group === undefined) return;
    const pile = group.members.length > 1 ? pileFor(group) : undefined;
    const topIndex = group.members.length - 1;
    group.members.forEach((piece, index) => {
      const depth = topIndex - index;
      result.push({
        member: piece.member,
        scale: piece.scale,
        box: {
          x: top.box.x + depth * 1.5,
          y: top.box.y + depth * 1.5,
          width: piece.size.width,
          height: piece.size.height,
        },
        ...(pile === undefined ? {} : { pile, pileTop: index === topIndex }),
      });
    });
  });
  return result;
}

function arrangePool(inner: Box, pieces: readonly Prepared[]): Placed[] {
  if (pieces.length === 0) return [];
  const widest = Math.max(...pieces.map((piece) => piece.size.width)),
    columns = Math.max(1, Math.floor((inner.width + GAP) / (widest + GAP))),
    rowCount = Math.ceil(pieces.length / columns);
  const base = Math.floor(pieces.length / rowCount),
    extra = pieces.length % rowCount,
    rows: Prepared[][] = [];
  let cursor = 0;
  for (let row = 0; row < rowCount; row += 1) {
    const count = base + (row < extra ? 1 : 0);
    rows.push(pieces.slice(cursor, cursor + count));
    cursor += count;
  }
  const heights = rows.map((row) => Math.max(...row.map((piece) => piece.size.height))),
    rowHeight = heights.reduce((sum, height) => sum + height, 0);
  const verticalGap =
    rowCount > 1 && rowHeight + GAP * (rowCount - 1) > inner.height
      ? (inner.height - rowHeight) / (rowCount - 1)
      : GAP;
  const blockHeight = rowHeight + verticalGap * (rowCount - 1);
  let y = inner.y + Math.max(0, (inner.height - blockHeight) / 2);
  const result: Placed[] = [];
  rows.forEach((row, rowIndex) => {
    const total = row.reduce((sum, piece) => sum + piece.size.width, 0),
      gap =
        row.length > 1 && total + GAP * (row.length - 1) > inner.width
          ? (inner.width - total) / (row.length - 1)
          : GAP,
      width = total + gap * (row.length - 1);
    let x = inner.x + Math.max(0, (inner.width - width) / 2);
    const height = required(heights[rowIndex], "Missing pool row");
    row.forEach((piece) => {
      result.push({
        member: piece.member,
        scale: piece.scale,
        box: {
          x,
          y: y + (height - piece.size.height) / 2,
          width: piece.size.width,
          height: piece.size.height,
        },
      });
      x += piece.size.width + gap;
    });
    y += height + verticalGap;
  });
  return result;
}
interface CopyGroup {
  members: Prepared[];
  width: number;
  height: number;
}

function copyGroups(members: readonly Member[], equal: boolean): CopyGroup[] {
  const prepared = members.map((member) => ({
    member,
    size: footprint(member),
    scale: 1,
  }));
  const grouped = equal
    ? equalGroups(prepared)
    : prepared.map((piece) => ({ key: piece.member.key, members: [piece] }));
  return grouped.map((group) => {
    const depth = Math.max(0, group.members.length - 1) * 1.5;
    return {
      members: group.members,
      width: Math.max(0, ...group.members.map((piece) => footprint(piece.member).width)) + depth,
      height: Math.max(0, ...group.members.map((piece) => footprint(piece.member).height)) + depth,
    };
  });
}

function copyWrappedLines(
  groups: readonly CopyGroup[],
  scale: number,
  width: number,
): CopyGroup[][] {
  const lines: CopyGroup[][] = [];
  let current: CopyGroup[] = [];
  let used = 0;
  for (const group of groups) {
    const groupWidth = group.width * scale;
    const gap = current.length > 0 ? GAP * scale : 0;
    if (current.length > 0 && used + gap + groupWidth > width) {
      lines.push(current);
      current = [];
      used = 0;
    }
    current.push(group);
    used += (current.length > 1 ? GAP * scale : 0) + groupWidth;
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

const COPY_STEPS = [
  1,
  4 / 5,
  2 / 3,
  1 / 2,
  2 / 5,
  1 / 3,
  1 / 4,
  1 / 5,
  1 / 6,
  1 / 8,
  1 / 10,
  1 / 12,
  1 / 15,
  1 / 20,
] as const;

function copyLinesFit(
  groups: readonly CopyGroup[],
  scale: number,
  place: Box,
): CopyGroup[][] | null {
  const lines = copyWrappedLines(groups, scale, place.width);
  const heights = lines.map((line) =>
    Math.max(0, ...line.map((group) => group.height * scale)),
  );
  const totalHeight =
    heights.reduce((sum, height) => sum + height, 0) +
    Math.max(0, lines.length - 1) * GAP * scale;
  if (totalHeight > place.height + 0.0001) return null;
  for (const line of lines) {
    const width =
      line.reduce((sum, group) => sum + group.width * scale, 0) +
      Math.max(0, line.length - 1) * GAP * scale;
    if (width > place.width + 0.0001) return null;
  }
  return lines;
}

/** Use the interface's size steps, starting with a full-height copy. */
function copyScale(
  groups: readonly CopyGroup[],
  place: Box,
  ownScale: number,
): { scale: number; lines: CopyGroup[][] } {
  const highest = Math.max(0, ...groups.map((group) => group.height));
  const full = Math.max(
    0,
    Math.min(1, ownScale, highest > 0 ? place.height / highest : 1),
  );
  const steps: number[] = [...COPY_STEPS];
  for (let denominator = 21; denominator <= 100; denominator += 1) {
    steps.push(1 / denominator);
  }
  for (const step of steps) {
    const scale = full * step;
    const lines = copyLinesFit(groups, scale, place);
    if (lines !== null) return { scale, lines };
  }
  return { scale: 0, lines: copyWrappedLines(groups, 0, place.width) };
}

/** Arrange a row, group or hand afresh inside another player's place. */
export function arrangeCopy(
  definition: ZoneDefinition,
  place: Box,
  members: readonly Member[],
  ownScale: number,
): Placed[] {
  if (members.length === 0) return [];
  const groups = copyGroups(members, definition.stackEqual === true);
  const fitted = copyScale(groups, place, ownScale);
  const scale = fitted.scale;
  const lines = fitted.lines;
  const heights = lines.map((line) =>
    Math.max(0, ...line.map((group) => group.height * scale)),
  );
  const totalHeight =
    heights.reduce((sum, height) => sum + height, 0) +
    Math.max(0, lines.length - 1) * GAP * scale;
  let y = place.y + Math.max(0, (place.height - totalHeight) / 2);
  const result: Placed[] = [];
  for (const [lineIndex, line] of lines.entries()) {
    const width =
      line.reduce((sum, group) => sum + group.width * scale, 0) +
      Math.max(0, line.length - 1) * GAP * scale;
    let x = place.x + Math.max(0, (place.width - width) / 2);
    for (const group of line) {
      const prepared: PreparedGroup = {
        key: group.members[0]?.member.key ?? "copy",
        members: group.members.map((piece) => ({
          ...piece,
          size: {
            width: footprint(piece.member).width * scale,
            height: footprint(piece.member).height * scale,
          },
          scale,
        })),
      };
      const pile = group.members.length > 1 ? pileFor(prepared) : undefined;
      const topIndex = group.members.length - 1;
      for (const [index, piece] of group.members.entries()) {
        const depth = topIndex - index;
        const size = footprint(piece.member);
        result.push({
          member: piece.member,
          scale,
          box: {
            x: x + depth * 1.5 * scale,
            y: y + depth * 1.5 * scale,
            width: size.width * scale,
            height: size.height * scale,
          },
          ...(pile === undefined ? {} : { pile, pileTop: index === topIndex }),
        });
      }
      x += group.width * scale + GAP * scale;
    }
    y += heights[lineIndex]! + GAP * scale;
  }
  return result;
}

function arrangePolygon(
  inner: Box,
  polygon: readonly Point[],
  pieces: readonly Prepared[],
): Placed[] {
  if (pieces.length === 0) return [];
  const center = centroid(polygon),
    stepX = Math.max(1, ...pieces.map((piece) => piece.size.width + GAP)),
    stepY = Math.max(1, ...pieces.map((piece) => piece.size.height + GAP));
  const minColumn = Math.floor((inner.x - center.x) / stepX) - 1,
    maxColumn = Math.ceil((inner.x + inner.width - center.x) / stepX) + 1,
    minRow = Math.floor((inner.y - center.y) / stepY) - 1,
    maxRow = Math.ceil((inner.y + inner.height - center.y) / stepY) + 1;
  const candidates: { point: Point; inside: boolean; distance: number }[] = [];
  for (let row = minRow; row <= maxRow; row += 1)
    for (let column = minColumn; column <= maxColumn; column += 1) {
      const point = { x: center.x + column * stepX, y: center.y + row * stepY };
      candidates.push({
        point,
        inside: inside(point, polygon),
        distance: (point.x - center.x) ** 2 + (point.y - center.y) ** 2,
      });
    }
  candidates.sort((a, b) => Number(b.inside) - Number(a.inside) || a.distance - b.distance);
  return pieces.map((piece, index) => {
    const point = candidates[index % Math.max(1, candidates.length)]?.point ?? center;
    const x = clamp(
        point.x - piece.size.width / 2,
        inner.x,
        inner.x + inner.width - piece.size.width,
      ),
      y = clamp(
        point.y - piece.size.height / 2,
        inner.y,
        inner.y + inner.height - piece.size.height,
      );
    return {
      member: piece.member,
      scale: piece.scale,
      box: { x, y, width: piece.size.width, height: piece.size.height },
    };
  });
}
function arrangeGrid(
  definition: ZoneDefinition,
  box: Box,
  inner: Box,
  members: readonly Member[],
  redactHidden = false,
): { pieces: Placed[]; cells: CellGeometry[] } {
  const declared = definition.grid;
  if (declared !== undefined && (declared.rows <= 0 || declared.columns <= 0))
    throw new Error(`Grid zone "${definition.id}" must have positive rows and columns.`);
  const largest = members.reduce(
    (size, member) => ({
      width: Math.max(size.width, member.size.width),
      height: Math.max(size.height, member.size.height),
    }),
    { width: 0, height: 0 },
  );
  const hex = declared?.cells === "hex";
  const cellWidth = declared === undefined ? largest.width || 1 : box.width / declared.columns,
    cellHeight = declared === undefined ? largest.height || 1 : box.height / declared.rows,
    origin = declared === undefined ? inner : box;
  let cells: CellGeometry[] = [];
  if (hex) {
    cells = hexGridCells(definition, box);
  } else if (declared !== undefined) {
    cells = squareGridCells(definition, box);
  }
  const groups = new Map<string, { cell: CellAddress; members: Member[] }>();
  for (const member of members) {
    if (redactHidden && !member.placeKnown) continue;
    const cell = member.cell ?? { row: 0, column: 0 },
      key = `${cell.row}:${cell.column}`,
      group = groups.get(key) ?? { cell, members: [] };
    group.members.push(member);
    groups.set(key, group);
  }
  const pieces: Placed[] = [];
  for (const group of groups.values()) {
    const geometry =
      cells.find(
        (candidate) =>
          candidate.cell.row === group.cell.row && candidate.cell.column === group.cell.column,
      ) ??
      (declared === undefined
        ? {
            cell: group.cell,
            box: {
              x: origin.x + group.cell.column * cellWidth,
              y: origin.y + group.cell.row * cellHeight,
              width: cellWidth,
              height: cellHeight,
            },
          }
        : undefined);
    if (geometry === undefined) continue;
    if (declared === undefined && group.members.length > 1 && !cells.includes(geometry)) {
      cells.push(geometry);
    }
    const groupWidth = declared === undefined ? cellWidth : geometry.box.width;
    const groupHeight = declared === undefined ? cellHeight : geometry.box.height;
    // The zone's order decides what lies on top, open or face down.
    const topIndex = group.members.length - 1;
    const cellPile: PiecePile | undefined =
      group.members.length > 1
        ? {
            key: `cell:${definition.id}:${group.cell.row}:${group.cell.column}`,
            count: group.members.length,
            members: [...group.members]
              .reverse()
              .filter((member) => member.choosable)
              .map((member) => member.key),
          }
        : undefined;
    const limit = hex ? groupWidth * 0.8 : groupWidth - 2 * PADDING;
    const heightLimit = hex ? groupWidth * 0.8 : groupHeight - 2 * PADDING;
    const prepared = group.members.map((member) => ({
      member,
      ...fit(footprint(member), limit, heightLimit),
    }));
    const width = Math.max(0, ...prepared.map((piece, index) => index * 1.5 + piece.size.width));
    const height = Math.max(0, ...prepared.map((piece, index) => index * 1.5 + piece.size.height));
    const x =
      declared === undefined
        ? origin.x + group.cell.column * cellWidth + (cellWidth - width) / 2
        : geometry.box.x + (geometry.box.width - width) / 2;
    const y =
      declared === undefined
        ? origin.y + group.cell.row * cellHeight + (cellHeight - height) / 2
        : geometry.box.y + (geometry.box.height - height) / 2;
    if (group.members.length > 1) geometry.count = group.members.length;
    prepared.forEach((piece, index) => {
      const depth = topIndex - index;
      pieces.push({
        member: piece.member,
        scale: piece.scale,
        box: {
          x: x + depth * 1.5,
          y: y + depth * 1.5,
          width: piece.size.width,
          height: piece.size.height,
        },
        ...(cellPile === undefined ? {} : { pile: cellPile, pileTop: index === topIndex }),
      });
    });
  }
  if (redactHidden) {
    const concealed = members.filter((member) => !member.placeKnown);
    const prepared = concealed.map((member) => ({
      member,
      ...fit(footprint(member), inner.width, inner.height),
    }));
    pieces.unshift(...arrangePool(inner, prepared));
  }
  return { pieces, cells };
}
