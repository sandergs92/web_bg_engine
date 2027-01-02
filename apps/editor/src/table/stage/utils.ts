import type { CellAddress, EntityId, Point, Size } from "@web-bg/engine";
import { inside } from "../geometry.js";
import type { Box } from "../layout.js";
import type { Scene, SceneItem, ScenePieceItem } from "../types.js";
import { hitTest } from "../scene.js";
import { tokens } from "../../theme/tokens.js";
import { pileZoneFromSelection } from "../types.js";

export interface Press {
  pointerId: number;
  button: number;
  start: Point;
  last: Point;
  mode: "click" | "pan" | "drag";
  item: SceneItem | null;
}

export interface DragState {
  item: ScenePieceItem;
  point: Point;
}

export interface ProxyEntry {
  item: SceneItem;
  description: string;
  box: Box;
}

export interface DropTarget {
  zoneId: EntityId;
  cell: CellAddress | null;
}

export interface TargetHit {
  target: DropTarget;
  item: SceneItem;
}

export const DEFAULT_SIZE: Size = { width: 1024, height: 640 };
export const DRAG_THRESHOLD = 4;
export const TOOLTIP_DELAY = 400;
export const PREVIEW_HEIGHT = tokens.tableStage.previewHeight;
export const SMALL_CARD_WIDTH = 110;
export const TOOLTIP_GAP = 12;
export const TOOLTIP_WIDTH = Number.parseFloat(tokens.tableStage.tooltipWidth);

export function sameCell(left: CellAddress | null, right: CellAddress | null): boolean {
  if (left === null || right === null) return left === right;
  return left.row === right.row && left.column === right.column;
}

export function contains(box: Box, point: Point): boolean {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

export function canvasPoint(canvas: HTMLCanvasElement, clientX: number, clientY: number): Point {
  const rect = canvas.getBoundingClientRect();
  const width = canvas.clientWidth || rect.width;
  const height = canvas.clientHeight || rect.height;
  if (rect.width <= 0 || rect.height <= 0 || width <= 0 || height <= 0) return { x: 0, y: 0 };
  return {
    x: (clientX - rect.left) * (width / rect.width),
    y: (clientY - rect.top) * (height / rect.height),
  };
}

export function hoverItem(scene: Scene, point: Point): SceneItem | null {
  const annotation = scene.items.find(
    (item) =>
      (item.kind === "label" || item.kind === "count" || item.kind === "sheetText") &&
      contains(item.box, point),
  );
  return annotation ?? hitTest(scene, point);
}

export function targetAt(
  scene: Scene,
  point: Point,
  targets: readonly DropTarget[],
): TargetHit | null {
  for (const target of targets) {
    if (target.cell === null) continue;
    const item = scene.items.find(
      (candidate): candidate is Extract<SceneItem, { kind: "cell" }> =>
        candidate.kind === "cell" &&
        candidate.zoneId === target.zoneId &&
        sameCell(candidate.cell, target.cell) &&
        (candidate.polygon === undefined
          ? contains(candidate.box, point)
          : inside(point, candidate.polygon)),
    );
    if (item !== undefined) return { target, item };
  }
  for (const target of targets) {
    if (target.cell !== null) continue;
    const item = scene.items.find(
      (candidate): candidate is Extract<SceneItem, { kind: "zone" }> =>
        candidate.kind === "zone" &&
        candidate.zoneId === target.zoneId &&
        insideZone(scene, candidate, point),
    );
    if (item !== undefined) return { target, item };
  }
  return null;
}

/** A six-sided board fills only part of its zone; a target there is the board itself. */
function insideZone(scene: Scene, zone: Extract<SceneItem, { kind: "zone" }>, point: Point) {
  if (zone.hexGrid !== true) return inside(point, zone.polygon);
  return scene.items.some(
    (item) =>
      item.kind === "cell" &&
      item.zoneId === zone.zoneId &&
      item.polygon !== undefined &&
      inside(point, item.polygon),
  );
}

/** Hidden zone annotations are public; hidden piece identities are not. */
export function itemIsVisible(item: SceneItem): boolean {
  if (item.kind !== "piece") return true;
  return (
    (item.piece.componentId !== null && item.piece.back === null) || item.piece.choosable === true
  );
}

export function fallbackMeasure(text: string, size: number, bold: boolean): number {
  return Array.from(text).length * size * (bold ? 0.6 : 0.55);
}

export function pieceMatches(
  value: string | null,
  item: ScenePieceItem,
  resolvePiece?: (key: string) => EntityId | null,
): boolean {
  if (value === null) return false;
  const pileZone = pileZoneFromSelection(value);
  if (pileZone !== null) {
    return (
      item.piece.componentId === null && item.piece.zoneId === pileZone && item.piece.top === true
    );
  }
  if (value === item.id || value === item.piece.key) return true;
  const selectedId = resolvePiece?.(value) ?? value;
  const itemId = resolvePiece?.(item.piece.key) ?? item.piece.componentId;
  return itemId !== null && selectedId === itemId;
}

/** The title of "Look through", from the name the designer gave the zone. */
export function openPileTitle(zoneName: string, count: number, allCards = true): string {
  const lower = zoneName.toLowerCase();
  const pile = /\bpile$/.test(lower) ? lower : `${lower} pile`;
  const noun = allCards ? (count === 1 ? "card" : "cards") : count === 1 ? "piece" : "pieces";
  return `Your ${pile}, ${count} ${noun}`;
}
