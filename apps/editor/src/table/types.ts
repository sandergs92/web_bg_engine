import type {
  CellAddress,
  EntityId,
  GameState,
  JsonValue,
  Point,
  PlayerView,
  SheetRow,
  SeatId,
  Size,
} from "@web-bg/engine";
import type { Camera, Insets } from "./camera.js";
import type { Box, PieceLayout, TableLayout, ZoneLayout, ZonePlayer } from "./layout.js";
import type { CellGeometry } from "./geometry.js";
import type { RoundTokenShape } from "./pieceShape.js";

export interface SceneZoneItem {
  kind: "zone";
  id: string;
  zoneId: EntityId;
  polygon: Point[];
  box: Box;
  tray: boolean;
  hidden: boolean;
  count: number;
  /** A helper is shown dashed in Design, where Play does not omit it. */
  helper?: boolean;
  pinText?: string;
  /** A hex grid is hit through its cells, not its rectangular zone frame. */
  hexGrid?: boolean;
  player?: ZonePlayer;
  label?: string;
  ghost?: { index: number };
}
export interface SceneCellItem {
  kind: "cell";
  id: string;
  zoneId: EntityId;
  cell: CellAddress;
  box: Box;
  polygon?: Point[];
  bands?: CellGeometry["bands"];
  count?: number;
  label?: string;
}
export interface DiceFrame {
  state: string | null;
  rotation: number;
  scaleX: number;
}
export type DiceFrames = ReadonlyMap<EntityId, DiceFrame>;

export interface ScenePieceItem {
  kind: "piece";
  id: string;
  piece: PieceLayout;
  box: Box;
  tray: boolean;
  opacity?: number;
  /** A non-top pile member used only to animate identity-preserving motion. */
  motionOnly?: boolean;
}
export interface SceneLabelItem {
  kind: "label";
  id: string;
  zoneId: EntityId;
  text: string;
  full: string;
  box: Box;
  helper?: boolean;
  /** Space reserved for the Design helper icon, in screen pixels. */
  iconBox?: Box;
  /** A 12 px name outside a grid cell, rather than a zone strip label. */
  cellName?: boolean;
  /** A name inside a free-shape map region, with a halo. */
  mapLabel?: boolean;
  /** Draw a region-coloured halo only where it hides a border or figure. */
  halo?: boolean;
  align?: "left" | "center";
  player?: ZonePlayer;
}
export interface SceneCountItem {
  kind: "count";
  id: string;
  zoneId: EntityId;
  text: string;
  box: Box;
  cell?: CellAddress;
}
export interface ScenePinItem {
  kind: "pin";
  id: string;
  valueId: EntityId;
  label: string;
  text: string;
  icon: string | null;
  part: number | null;
  box: Box;
}
export interface SceneMarkItem {
  kind: "mark";
  id: string;
  boxes: Box[];
  line: [Point, Point] | null;
  /** Round token shapes aligned with boxes; absent for square and card marks. */
  tokenShapes?: (RoundTokenShape | null)[];
  /** Outlines of six-sided cells without a piece, aligned with boxes. */
  polygons?: (Point[] | null)[];
}
export interface SceneSheetItem {
  kind: "sheet";
  id: string;
  sheetId: EntityId;
  box: Box;
  rows: readonly { row: SheetRow; box: Box }[];
  columns: readonly { seatId: EntityId; box: Box; colour: number }[];
  actorSeatId: EntityId | null;
}
export interface SceneSheetTextItem {
  kind: "sheetText";
  id: string;
  sheetId: EntityId;
  text: string;
  full: string;
  box: Box;
  role: "title" | "row" | "player";
  size: number;
  bold: boolean;
  semibold?: boolean;
  badge?: boolean;
  rowId?: EntityId;
  colour?: number;
}
export interface SceneSheetCellItem {
  kind: "sheetCell";
  id: string;
  sheetId: EntityId;
  rowId: EntityId;
  seatId: EntityId;
  rowLabel: string;
  text: string;
  full: string;
  box: Box;
  preview: boolean;
  value: JsonValue | null;
  size: number;
  bold: boolean;
  padding: number;
}
export type SceneItem =
  | SceneZoneItem
  | SceneCellItem
  | ScenePieceItem
  | SceneLabelItem
  | SceneCountItem
  | ScenePinItem
  | SceneMarkItem
  | SceneSheetItem
  | SceneSheetTextItem
  | SceneSheetCellItem;
export interface Scene {
  items: SceneItem[];
  camera: Camera;
  fit: Camera;
  tray: Box | null;
}
export interface BuildSceneInput {
  state: GameState;
  layout: TableLayout;
  view: PlayerView | null;
  viewer: SeatId | null;
  values: Record<string, JsonValue>;
  /** A frozen redacted view for sheet values during dice motion. */
  sheetView?: PlayerView | null;
  sheetValues?: Record<string, JsonValue>;
  /** The seat whose column is lightly marked; defaults to the viewer. */
  actor?: SeatId | null;
  size: Size;
  insets: Insets;
  camera: Camera | null;
  /** Distance from the canvas bottom to the tray; defaults to the bottom inset. */
  trayBottom?: number;
  /** Optional tray height cap for small previews. */
  trayMaxHeight?: number;
  /** Optional fit margin for small previews. */
  fitMargin?: number;
  trayLabel?: (zone: ScreenZone) => string;
  trayMaxWidth?: number;
  /** Room for controls in the lower left corner, which the fitted table must not touch. */
  keepClear?: { width: number; height: number };
  measure: (text: string, size: number, bold: boolean) => number;
}
// Starts with a character that no ID typed or made by the editor has, so no piece can be taken
// for a pile.
const PILE_SELECTION_PREFIX = "\u0000pile:";

/** Internal selection key; it is never used as a player-visible name. */
export function pileSelectionKey(zoneId: EntityId): string {
  return `${PILE_SELECTION_PREFIX}${zoneId}`;
}

export function pileZoneFromSelection(value: string | null): EntityId | null {
  if (value === null || !value.startsWith(PILE_SELECTION_PREFIX)) return null;
  return value.slice(PILE_SELECTION_PREFIX.length);
}

export function nextPilePiece(
  item: ScenePieceItem,
  options?: ReadonlyMap<EntityId, { label: string; checked: boolean }>,
  resolvePiece?: (key: string) => EntityId | null,
): EntityId | null {
  const pile = item.piece.pile;
  if (item.piece.pileTop !== true || pile === undefined || options === undefined) return null;
  const candidates = pile.members.filter((key) => options.has(resolvePiece?.(key) ?? key));
  if (candidates.length === 0) return null;
  return (
    candidates.find((key) => options.get(resolvePiece?.(key) ?? key)?.checked !== true) ??
    candidates[0]!
  );
}

export function pileChoiceCount(
  item: ScenePieceItem,
  options?: ReadonlyMap<EntityId, { label: string; checked: boolean }>,
  resolvePiece?: (key: string) => EntityId | null,
): { chosen: number; total: number; select: boolean } {
  const pile = item.piece.pile;
  if (pile === undefined) return { chosen: 0, total: 0, select: false };
  const candidates = pile.members.filter(
    (key) => options?.has(resolvePiece?.(key) ?? key) === true,
  );
  return {
    chosen: candidates.filter((key) => options?.get(resolvePiece?.(key) ?? key)?.checked === true)
      .length,
    total: pile.count,
    select: candidates.length > 0,
  };
}

export interface ScreenPiece {
  layout: PieceLayout;
  box: Box;
  tray: boolean;
}
export interface ScreenCell {
  cell: CellAddress;
  box: Box;
  polygon?: Point[];
  bands?: CellGeometry["bands"];
  count?: number;
}
export interface ScreenZone {
  layout: ZoneLayout;
  box: Box;
  polygon: Point[];
  cells: ScreenCell[];
  pieces: ScreenPiece[];
  tray: boolean;
  /** The name box chosen by placeRegion, when this is a free-shape region. */
  regionName?: Box | null;
}
