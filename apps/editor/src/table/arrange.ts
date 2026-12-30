import type { CellAddress, ComponentInstance, Point, Size, ZoneDefinition } from "@web-bg/engine";
import { centroid, clamp, fit, inset, inside, required } from "./geometry.js";
import type { Box, CellGeometry } from "./geometry.js";
import { hexGridCells } from "./hex.js";
import { squareGridCells } from "./square.js";

export interface Member {
  source: ComponentInstance;
  size: Size;
  revealed: boolean;
  key: string;
  cell: CellAddress | null;
  face: "front" | "back";
}
export interface Placed {
  member: Member;
  box: Box;
  scale: number;
}
type Prepared = { member: Member; size: Size; scale: number };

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
): { pieces: Placed[]; cells: CellGeometry[] } {
  const inner = inset(box, PADDING);
  if (definition.type === "grid" && !hidden) return arrangeGrid(definition, box, inner, members);
  const prepared = members.map((member) => ({
    member,
    ...fit(member.size, inner.width, inner.height),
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
      ...fit(piece.member.size, inner.width - offset, inner.height - offset),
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
  if (definition.type === "row" || definition.type === "track" || definition.type === "hand") {
    const total = prepared.reduce((sum, piece) => sum + piece.size.width, 0);
    const gap =
      !tray && prepared.length > 1 && total + GAP * (prepared.length - 1) > inner.width
        ? (inner.width - total) / (prepared.length - 1)
        : GAP;
    let x = inner.x;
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
    const groupWidth = declared === undefined ? cellWidth : geometry.box.width;
    const groupHeight = declared === undefined ? cellHeight : geometry.box.height;
    const fan = hex ? 0 : Math.max(0, group.members.length - 1) * 1.5;
    const limit = hex ? groupWidth * 0.8 : groupWidth - 2 * PADDING - fan;
    const heightLimit = hex ? groupWidth * 0.8 : groupHeight - 2 * PADDING - fan;
    const placedMembers = hex ? group.members.slice(-1) : group.members;
    const prepared = placedMembers.map((member) => ({
      member,
      ...fit(member.size, limit, heightLimit),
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
    if (hex && group.members.length > 1) geometry.count = group.members.length;
    prepared.forEach((piece, index) =>
      pieces.push({
        member: piece.member,
        scale: piece.scale,
        box: {
          x: x + index * 1.5,
          y: y + index * 1.5,
          width: piece.size.width,
          height: piece.size.height,
        },
      }),
    );
  }
  return { pieces, cells };
}
