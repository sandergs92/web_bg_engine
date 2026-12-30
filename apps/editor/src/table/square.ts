import { gridCells } from "@web-bg/engine";
import type { CellAddress, GridSide, Point, ZoneDefinition } from "@web-bg/engine";
import type { Box, CellGeometry, CellSideBand } from "./geometry.js";
import { clipToConvex } from "./hex.js";

function strip(box: Box, side: GridSide, width: number): Point[] {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  if (side === "top") {
    return [
      { x: box.x, y: box.y },
      { x: right, y: box.y },
      { x: right, y: box.y + width },
      { x: box.x, y: box.y + width },
    ];
  }
  if (side === "bottom") {
    return [
      { x: box.x, y: bottom - width },
      { x: right, y: bottom - width },
      { x: right, y: bottom },
      { x: box.x, y: bottom },
    ];
  }
  if (side === "left") {
    return [
      { x: box.x, y: box.y },
      { x: box.x + width, y: box.y },
      { x: box.x + width, y: bottom },
      { x: box.x, y: bottom },
    ];
  }
  return [
    { x: right - width, y: box.y },
    { x: right, y: box.y },
    { x: right, y: bottom },
    { x: right - width, y: bottom },
  ];
}

function cornerHalves(
  box: Box,
  cell: CellAddress,
  grid: ZoneDefinition["grid"],
  sides: NonNullable<ZoneDefinition["sides"]>,
): { first: Point[]; second: Point[]; firstSide: GridSide } | null {
  if (grid === undefined) return null;
  const top = cell.row === 0 && sides.top !== undefined;
  const bottom = cell.row === grid.rows - 1 && sides.bottom !== undefined;
  const left = cell.column === 0 && sides.left !== undefined;
  const right = cell.column === grid.columns - 1 && sides.right !== undefined;
  if (Number(top) + Number(bottom) + Number(left) + Number(right) !== 2) return null;
  const x = box.x;
  const y = box.y;
  const rightEdge = x + box.width;
  const bottomEdge = y + box.height;
  if (top && left) {
    return {
      first: [
        { x, y },
        { x: rightEdge, y },
        { x: rightEdge, y: bottomEdge },
      ],
      second: [
        { x, y },
        { x: rightEdge, y: bottomEdge },
        { x, y: bottomEdge },
      ],
      firstSide: "top",
    };
  }
  if (top && right) {
    return {
      first: [
        { x: rightEdge, y },
        { x, y },
        { x, y: bottomEdge },
      ],
      second: [
        { x: rightEdge, y },
        { x: rightEdge, y: bottomEdge },
        { x, y: bottomEdge },
      ],
      firstSide: "top",
    };
  }
  if (bottom && left) {
    return {
      first: [
        { x, y: bottomEdge },
        { x: rightEdge, y },
        { x: rightEdge, y: bottomEdge },
      ],
      second: [
        { x, y: bottomEdge },
        { x, y },
        { x: rightEdge, y },
      ],
      firstSide: "bottom",
    };
  }
  if (bottom && right) {
    return {
      first: [
        { x: rightEdge, y: bottomEdge },
        { x, y },
        { x, y: bottomEdge },
      ],
      second: [
        { x: rightEdge, y: bottomEdge },
        { x: rightEdge, y },
        { x, y },
      ],
      firstSide: "bottom",
    };
  }
  return null;
}

function bandsForCell(
  definition: ZoneDefinition,
  cell: CellAddress,
  box: Box,
): CellSideBand[] | undefined {
  const sides = definition.sides;
  const grid = definition.grid;
  if (sides === undefined || grid === undefined) return undefined;
  const present: GridSide[] = [];
  if (cell.row === 0 && sides.top !== undefined) present.push("top");
  if (cell.row === grid.rows - 1 && sides.bottom !== undefined) present.push("bottom");
  if (cell.column === 0 && sides.left !== undefined) present.push("left");
  if (cell.column === grid.columns - 1 && sides.right !== undefined) present.push("right");
  if (present.length === 0) return undefined;
  const width = Math.min(box.width, box.height) * 0.08;
  const halves = cornerHalves(box, cell, grid, sides);
  const result: CellSideBand[] = [];
  for (const side of present) {
    const first = halves !== null && halves.firstSide === side;
    const second = halves !== null && halves.firstSide !== side;
    const clip = first ? halves!.first : second ? halves!.second : undefined;
    const part = strip(box, side, width);
    const polygon = clip === undefined ? part : clipToConvex(part, clip);
    if (polygon.length >= 3) result.push({ side, colour: sides[side]!, polygon });
  }
  return result.length === 0 ? undefined : result;
}

/** Square cells keep their old geometry unless names need an outside gutter. */
export function squareGridCells(definition: ZoneDefinition, box: Box): CellGeometry[] {
  const grid = definition.grid;
  if (grid === undefined || box.width <= 0 || box.height <= 0) return [];
  const addresses = gridCells(definition);
  const named = definition.cellNames !== undefined;
  const cellWidth = box.width / (grid.columns + (named ? 0.7 : 0));
  const cellHeight = box.height / (grid.rows + (named ? 0.45 : 0));
  const leftGutter = named ? cellWidth * 0.7 : 0;
  const bottomGutter = named ? cellHeight * 0.45 : 0;
  const areaWidth = box.width - leftGutter;
  const areaHeight = box.height - bottomGutter;
  const originX = box.x + leftGutter + (areaWidth - cellWidth * grid.columns) / 2;
  const originY = box.y + (areaHeight - cellHeight * grid.rows) / 2;
  return addresses.map((cell) => {
    const cellBox = {
      x: originX + cell.column * cellWidth,
      y: originY + cell.row * cellHeight,
      width: cellWidth,
      height: cellHeight,
    };
    const bands = bandsForCell(definition, cell, cellBox);
    return {
      cell,
      box: cellBox,
      ...(bands === undefined ? {} : { bands }),
    };
  });
}
