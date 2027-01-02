import type {
  CellAddress,
  ComponentDefinition,
  EntityId,
  GameState,
  JsonValue,
  Point,
} from "@web-bg/engine";
import type { TablePalette } from "../../theme/palette.js";
import { tokens } from "../../theme/tokens.js";
import type { Box } from "../layout.js";
import { pileChoiceCount, pileZoneFromSelection } from "../types.js";
import type { DiceFrame, DiceFrames, Scene, SceneItem, ScenePieceItem } from "../types.js";
import { drawBoard } from "./board.js";
import { drawCard, drawHiddenCard } from "./card.js";
import { defaultTokenAppearance } from "./defaults.js";
import { drawDie } from "./die.js";
import { drawLabel } from "./label.js";
import { drawSheet, drawSheetCell, drawSheetText } from "./sheet.js";
import { roundedPolygon, roundedRect, setFont } from "./primitives.js";
import { drawToken } from "./token.js";
import { drawCell, drawZone, polygonPath } from "./zone.js";
import { roundTokenShape } from "../pieceShape.js";
import type { RoundTokenShape } from "../pieceShape.js";
import { pileBadgeBox, pileBadgeSize, PILE_BADGE_MARGIN } from "../pileBadge.js";

export { pileBadgeBox, pileBadgeOverhang, pileBadgeSize } from "../pileBadge.js";

export interface Interaction {
  selected: string | null;
  hovered: string | null;
  focused: string | null;
  legalPieces: ReadonlySet<EntityId>;
  legalTargets: readonly { zoneId: EntityId; cell: CellAddress | null }[];
  choiceOptions?: ReadonlyMap<EntityId, { label: string; checked: boolean }>;
  quietTargets?: boolean;
  actionableSheetCells?: ReadonlySet<string>;
  sheetActionCandidates?: ReadonlySet<string>;
  sheetHighlights?: ReadonlySet<string>;
  sheetHighlightStarted?: number;
  reducedMotion?: boolean;
  resolvePiece?: (key: string) => EntityId | null;
}
export interface StageInteraction extends Interaction {
  drag?: { id: string; point: Point };
}

function sameCell(first: CellAddress | null, second: CellAddress | null): boolean {
  if (first === null || second === null) return first === second;
  return first.row === second.row && first.column === second.column;
}

function pieceMatches(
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

function targetMatches(value: string | null, item: SceneItem): boolean {
  if (value === null || (item.kind !== "zone" && item.kind !== "cell")) return false;
  if (value === item.id) return true;
  if (item.kind === "zone") return value === item.zoneId;
  return value === `${item.zoneId}:${item.cell.row}:${item.cell.column}`;
}

function isLegalTarget(interaction: Interaction, item: SceneItem): boolean {
  if (item.kind !== "zone" && item.kind !== "cell") return false;
  const cell = item.kind === "cell" ? item.cell : null;
  return interaction.legalTargets.some(
    (target) => target.zoneId === item.zoneId && sameCell(target.cell, cell),
  );
}

function activePiece(item: SceneItem, interaction: Interaction): boolean {
  return (
    item.kind === "piece" &&
    (pieceMatches(interaction.selected, item, interaction.resolvePiece) ||
      pieceMatches(interaction.hovered, item, interaction.resolvePiece))
  );
}

/** Keep active pieces after their zone mates without moving annotations. */
function drawingOrder(items: readonly SceneItem[], interaction: Interaction): SceneItem[] {
  const result = [...items];
  let start = 0;
  while (start < result.length) {
    if (result[start]?.kind !== "zone") {
      start += 1;
      continue;
    }
    let end = start + 1;
    while (end < result.length && result[end]?.kind !== "zone") end += 1;
    const group = result.slice(start, end);
    const pieces = group.filter((item): item is ScenePieceItem => item.kind === "piece");
    const active = pieces.filter((item) => activePiece(item, interaction));
    const inactive = pieces.filter((item) => !activePiece(item, interaction));
    const ordered = [...inactive, ...active];
    let pieceIndex = 0;
    for (let index = 0; index < group.length; index += 1) {
      if (group[index]?.kind === "piece") {
        const piece = ordered[pieceIndex];
        if (piece !== undefined) group[index] = piece;
        pieceIndex += 1;
      }
    }
    result.splice(start, end - start, ...group);
    start = end;
  }
  return result;
}

type ZoneSceneItem = Extract<SceneItem, { kind: "zone" }>;

function borderKey(a: Point, b: Point): string {
  const point = (value: Point): string =>
    `${Math.round(value.x * 1000)}:${Math.round(value.y * 1000)}`;
  const first = point(a);
  const second = point(b);
  return first < second ? `${first}|${second}` : `${second}|${first}`;
}

/** Give each geometric border to the last zone that owns it, so it is stroked once. */
function zoneBorderEdges(zones: readonly ZoneSceneItem[]): Map<ZoneSceneItem, readonly boolean[]> {
  const owners = new Map<string, number[]>();
  zones.forEach((zone, zoneIndex) => {
    for (const [index, point] of zone.polygon.entries()) {
      const next = zone.polygon[(index + 1) % zone.polygon.length];
      if (next === undefined) continue;
      const key = borderKey(point, next);
      owners.set(key, [...(owners.get(key) ?? []), zoneIndex]);
    }
  });
  const result = new Map<ZoneSceneItem, readonly boolean[]>();
  zones.forEach((zone, zoneIndex) => {
    result.set(
      zone,
      zone.polygon.map((point, index) => {
        const next = zone.polygon[(index + 1) % zone.polygon.length];
        if (next === undefined) return false;
        const edgeOwners = owners.get(borderKey(point, next)) ?? [];
        return edgeOwners.at(-1) === zoneIndex;
      }),
    );
  });
  return result;
}

export function plainBack(
  context: CanvasRenderingContext2D,
  box: Box,
  palette: TablePalette,
): void {
  if (box.width <= 0 || box.height <= 0) return;
  const radius = Math.min(6, box.width / 4, box.height / 4);
  context.fillStyle = palette.border;
  roundedRect(context, box, radius);
  context.fill();
  const inset = Math.min(3, box.width / 4, box.height / 4);
  context.fillStyle = palette.surface2;
  roundedRect(
    context,
    {
      x: box.x + inset,
      y: box.y + inset,
      width: Math.max(0, box.width - inset * 2),
      height: Math.max(0, box.height - inset * 2),
    },
    Math.max(0, radius - inset),
  );
  context.fill();
}

function attributesFor(
  definition: ComponentDefinition,
  component: GameState["components"][number],
): Record<string, JsonValue> {
  const result: Record<string, JsonValue> = {};
  for (const attribute of definition.attributes) result[attribute.id] = attribute.defaultValue;
  for (const attribute of component.attributes) result[attribute.definitionId] = attribute.value;
  return result;
}

function drawDashedPiece(context: CanvasRenderingContext2D, box: Box, palette: TablePalette): void {
  context.save();
  context.strokeStyle = palette.text2;
  context.lineWidth = 1;
  context.setLineDash([4, 3]);
  roundedRect(context, box, 6);
  context.stroke();
  context.restore();
}

function drawVisiblePiece(
  context: CanvasRenderingContext2D,
  item: ScenePieceItem,
  state: GameState,
  palette: TablePalette,
  diceFrame?: DiceFrame,
  ignoreTurn = false,
): void {
  if (item.piece.look === "turned" && !ignoreTurn) {
    const centreX = item.box.x + item.box.width / 2;
    const centreY = item.box.y + item.box.height / 2;
    const turnedItem: ScenePieceItem = {
      ...item,
      box: {
        x: centreX - item.box.height / 2,
        y: centreY - item.box.width / 2,
        width: item.box.height,
        height: item.box.width,
      },
    };
    context.save();
    context.translate(centreX, centreY);
    context.rotate(Math.PI / 2);
    context.translate(-centreX, -centreY);
    drawVisiblePiece(context, turnedItem, state, palette, diceFrame, true);
    context.restore();
    return;
  }
  const componentId = item.piece.componentId;
  if (componentId === null) return;
  const component = state.components.find((candidate) => candidate.id === componentId);
  if (component === undefined) return;
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component.definitionId,
  );
  if (definition === undefined) return;
  const appearance = definition.appearance;
  const faded = item.piece.look === "faded" && definition.type !== "card";
  context.save();
  if (faded) context.globalAlpha *= 0.45;
  if (definition.type === "card") {
    drawCard(context, {
      definition,
      attributes: attributesFor(definition, component),
      project: state.project,
      side: item.piece.face,
      box: item.box,
      palette,
      ...(item.piece.look === "faded" ? { look: "faded" as const } : {}),
    });
  } else if (definition.type === "token") {
    const appearance = defaultTokenAppearance(
      definition,
      state.project,
      palette.seats.map((seat) => seat.fill),
    );
    if (appearance !== null) drawToken(context, { appearance, box: item.box, palette });
  } else if (appearance?.kind === "die") {
    drawDie(context, {
      definition,
      state: diceFrame === undefined ? component.state : diceFrame.state,
      box: item.box,
      palette,
    });
  } else if (definition.type === "board") {
    const board = appearance?.kind === "board" ? appearance : { kind: "board" as const, image: "" };
    drawBoard(context, { appearance: board, box: item.box, palette });
  }
  context.restore();
  if (faded) drawDashedPiece(context, item.box, palette);
}

function circleOutline(
  context: CanvasRenderingContext2D,
  box: Box,
  shape: RoundTokenShape,
  lineWidth: number,
): void {
  const size = Math.min(box.width, box.height);
  const actualRadius = shape === "ring" ? size * 0.38 : size / 2 - 2;
  const radius = Math.max(0, actualRadius + 2 + lineWidth / 2);
  context.beginPath();
  context.arc(box.x + box.width / 2, box.y + box.height / 2, radius, 0, Math.PI * 2);
}

function drawPileEdges(context: CanvasRenderingContext2D, box: Box, palette: TablePalette): void {
  context.save();
  context.fillStyle = palette.surface2;
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  const depth = Math.min(6, box.width * 0.12);
  for (const offset of [depth, depth / 2]) {
    roundedRect(context, { ...box, x: box.x + offset, y: box.y + offset }, 6);
    context.fill();
    context.stroke();
  }
  context.restore();
}

function drawPileBadge(
  context: CanvasRenderingContext2D,
  item: ScenePieceItem,
  box: Box,
  interaction: Interaction,
  palette: TablePalette,
  /** A figure in a region of a map has its number at the lower right. */
  regionFigure: boolean,
): void {
  const pile = item.piece.pile;
  const count = pile?.count ?? item.piece.pileCount ?? 0;
  if (count <= 1) return;
  const choice = pileChoiceCount(item, interaction.choiceOptions, interaction.resolvePiece);
  const text =
    pile === undefined
      ? String(count)
      : choice.select
        ? `${choice.chosen} of ${choice.total}`
        : String(choice.total);
  context.save();
  const measure = (value: string, size: number, bold: boolean): number => {
    setFont(context, size, bold ? "bold" : "regular");
    return context.measureText(value).width;
  };
  const size = pileBadgeSize(text, measure);
  const badge = pileBadgeBox(box, size.width, size.height, regionFigure, PILE_BADGE_MARGIN);
  setFont(context, size.fontSize, "bold");
  context.fillStyle = palette.surface;
  roundedRect(context, badge, size.height / 2);
  context.fill();
  context.strokeStyle = palette.border;
  context.lineWidth = 1;
  roundedRect(context, badge, size.height / 2);
  context.stroke();
  context.fillStyle = palette.text;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(
    text,
    badge.x + size.width / 2,
    badge.y + size.height / 2,
    Math.max(1, size.width - 4),
  );
  context.restore();
}

function drawPiece(
  context: CanvasRenderingContext2D,
  item: ScenePieceItem,
  state: GameState,
  interaction: Interaction,
  palette: TablePalette,
  opacity = 1,
  diceFrames?: DiceFrames,
): void {
  if (item.box.width <= 0 || item.box.height <= 0 || item.opacity === 0) return;
  const componentId = item.piece.componentId;
  const resolvedId = componentId ?? interaction.resolvePiece?.(item.piece.key) ?? null;
  const hidden = componentId === null || item.piece.back !== null;
  const legal =
    resolvedId !== null &&
    (!hidden || item.piece.choosable === true) &&
    interaction.legalPieces.has(resolvedId);
  const selected = pieceMatches(interaction.selected, item, interaction.resolvePiece);
  const choice = resolvedId === null ? undefined : interaction.choiceOptions?.get(resolvedId);
  const diceFrame = resolvedId === null ? undefined : diceFrames?.get(resolvedId);
  const chosen = choice?.checked === true;
  const hovered = pieceMatches(interaction.hovered, item, interaction.resolvePiece);
  const lift = selected || chosen ? 10 : hovered ? 4 : 0;
  const dim = item.tray && interaction.legalPieces.size > 0 && !legal;
  const liftedBox = { ...item.box, y: item.box.y - lift };
  if (lift > 0) {
    context.save();
    context.shadowColor = palette.border;
    context.shadowBlur = 8;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = 4;
    context.fillStyle = palette.surface;
    roundedRect(context, liftedBox, 6);
    context.fill();
    context.restore();
  }
  if (
    item.piece.openTop === true ||
    (item.piece.pileTop === true && item.piece.pile !== undefined)
  ) {
    drawPileEdges(context, liftedBox, palette);
  }
  context.save();
  context.globalAlpha = (dim ? 0.6 : 1) * opacity * (item.opacity ?? 1);
  if (lift > 0) context.translate(0, -lift);
  if (hidden) {
    if (item.piece.back !== null) {
      drawHiddenCard(context, item.piece.back, item.box, palette, state.project);
    } else {
      plainBack(context, item.box, palette);
    }
  } else if (diceFrame !== undefined) {
    context.save();
    const centreX = item.box.x + item.box.width / 2;
    const centreY = item.box.y + item.box.height / 2;
    context.translate(centreX, centreY);
    context.rotate(diceFrame.rotation);
    context.scale(diceFrame.scaleX, 1);
    context.translate(-centreX, -centreY);
    drawVisiblePiece(context, item, state, palette, diceFrame);
    context.restore();
  } else {
    drawVisiblePiece(context, item, state, palette);
  }
  context.restore();
  if (selected || chosen || (legal && !chosen)) {
    const lineWidth = selected || chosen ? 3 : 2;
    const shape = roundTokenShape(state, resolvedId);
    context.save();
    context.strokeStyle = selected || chosen ? palette.accent : palette.legal;
    context.lineWidth = lineWidth;
    if (shape === null) roundedRect(context, liftedBox, 6);
    else circleOutline(context, liftedBox, shape, lineWidth);
    context.stroke();
    context.restore();
  }
  if (chosen) drawChoiceCheck(context, liftedBox, palette);
  if (pieceMatches(interaction.focused, item, interaction.resolvePiece)) {
    drawFocus(context, liftedBox, palette);
  }
  if (item.piece.openTop === true || item.piece.pileTop === true) {
    const component =
      item.piece.componentId === null
        ? undefined
        : state.components.find((candidate) => candidate.id === item.piece.componentId);
    const definition =
      component === undefined
        ? undefined
        : state.project.componentDefinitions.find(
            (candidate) => candidate.id === component.definitionId,
          );
    const card =
      definition?.type === "card" || (component === undefined && item.piece.back !== null);
    const regionFigure = item.piece.mapPile === true && !card;
    drawPileBadge(context, item, liftedBox, interaction, palette, regionFigure);
  }
}

function drawChoiceCheck(context: CanvasRenderingContext2D, box: Box, palette: TablePalette): void {
  context.save();
  const size = tokens.tableStage.choiceLabelHeight;
  const badge = {
    x: box.x + box.width - size / 2,
    y: box.y - size / 2,
    width: size,
    height: size,
  };
  context.fillStyle = palette.accent;
  roundedRect(context, badge, tokens.tableStage.choiceLabelRadius);
  context.fill();
  context.strokeStyle = palette.onAccent;
  context.lineWidth = 2;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(badge.x + size * 0.25, badge.y + size * 0.52);
  context.lineTo(badge.x + size * 0.43, badge.y + size * 0.7);
  context.lineTo(badge.x + size * 0.75, badge.y + size * 0.3);
  context.stroke();
  context.restore();
}

/** Draw an animated piece without selection, hover, or focus decorations. */
export function drawMovingPiece(
  context: CanvasRenderingContext2D,
  item: ScenePieceItem,
  state: GameState,
  palette: TablePalette,
  diceFrames?: DiceFrames,
): void {
  const interaction: Interaction = {
    selected: null,
    hovered: null,
    focused: null,
    legalPieces: new Set(),
    legalTargets: [],
  };
  drawPiece(context, item, state, interaction, palette, 1, diceFrames);
}

function drawFocus(
  context: CanvasRenderingContext2D,
  box: Box,
  palette: TablePalette,
  polygon?: readonly Point[],
): void {
  context.save();
  context.strokeStyle = palette.accent;
  context.lineWidth = 2;
  if (polygon !== undefined) {
    const centreX = box.x + box.width / 2;
    const centreY = box.y + box.height / 2;
    const scaleX = (box.width + 4) / Math.max(1, box.width);
    const scaleY = (box.height + 4) / Math.max(1, box.height);
    polygonPath(
      context,
      polygon.map((point) => ({
        x: centreX + (point.x - centreX) * scaleX,
        y: centreY + (point.y - centreY) * scaleY,
      })),
    );
  } else {
    roundedRect(
      context,
      { x: box.x - 2, y: box.y - 2, width: box.width + 4, height: box.height + 4 },
      8,
    );
  }
  context.stroke();
  context.restore();
}

function targetPath(context: CanvasRenderingContext2D, item: SceneItem): void {
  if (item.kind === "zone") roundedPolygon(context, item.polygon, 10);
  else if (item.kind === "cell") {
    if (item.polygon !== undefined) {
      polygonPath(context, item.polygon);
    } else {
      roundedRect(
        context,
        {
          x: item.box.x + 1,
          y: item.box.y + 1,
          width: Math.max(0, item.box.width - 2),
          height: Math.max(0, item.box.height - 2),
        },
        4,
      );
    }
  }
}

function drawTarget(
  context: CanvasRenderingContext2D,
  item: SceneItem,
  hovered: boolean,
  focused: boolean,
  quiet: boolean,
  palette: TablePalette,
): void {
  if (item.kind !== "zone" && item.kind !== "cell") return;
  context.save();
  if (!quiet || hovered || focused) {
    context.globalAlpha = hovered ? 0.28 : 0.14;
    context.fillStyle = palette.legal;
    targetPath(context, item);
    context.fill();
    context.globalAlpha = 1;
    context.strokeStyle = palette.legal;
    context.lineWidth = 2;
    targetPath(context, item);
    context.stroke();
  }
  context.strokeStyle = palette.legal;
  context.lineWidth = 2;
  const centerX = item.box.x + item.box.width / 2;
  const centerY = item.box.y + item.box.height / 2;
  context.beginPath();
  context.arc(centerX, centerY, 4, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

function drawMarkLine(
  context: CanvasRenderingContext2D,
  item: Extract<SceneItem, { kind: "mark" }>,
  palette: TablePalette,
): void {
  if (item.line === null) return;
  context.save();
  context.strokeStyle = palette.legal;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(item.line[0].x, item.line[0].y);
  context.lineTo(item.line[1].x, item.line[1].y);
  context.lineWidth = 8;
  context.globalAlpha = 0.6;
  context.stroke();
  context.lineWidth = 4;
  context.globalAlpha = 1;
  context.stroke();
  context.restore();
}

function drawMarkOutlines(
  context: CanvasRenderingContext2D,
  item: Extract<SceneItem, { kind: "mark" }>,
  palette: TablePalette,
): void {
  context.save();
  context.strokeStyle = palette.legal;
  context.lineWidth = 4;
  context.lineCap = "round";
  for (const [index, box] of item.boxes.entries()) {
    const shape = item.tokenShapes?.[index] ?? null;
    const polygon = item.polygons?.[index] ?? null;
    if (shape !== null) {
      circleOutline(context, box, shape, 4);
    } else if (polygon !== null) {
      polygonPath(context, polygon);
    } else {
      roundedRect(
        context,
        {
          x: box.x + 1,
          y: box.y + 1,
          width: Math.max(0, box.width - 2),
          height: Math.max(0, box.height - 2),
        },
        4,
      );
    }
    context.stroke();
  }
  context.restore();
}

function canvasSize(
  context: CanvasRenderingContext2D,
  scene: Scene,
): { width: number; height: number } {
  const canvas: unknown = context.canvas;
  if (typeof canvas === "object" && canvas !== null) {
    const record = canvas as {
      width?: unknown;
      height?: unknown;
      clientWidth?: unknown;
      clientHeight?: unknown;
    };
    const width =
      typeof record.clientWidth === "number" && record.clientWidth > 0
        ? record.clientWidth
        : record.width;
    const height =
      typeof record.clientHeight === "number" && record.clientHeight > 0
        ? record.clientHeight
        : record.height;
    if (typeof width === "number" && typeof height === "number") {
      return { width, height };
    }
  }
  let width = 0;
  let height = 0;
  for (const item of scene.items) {
    if (!("box" in item)) continue;
    width = Math.max(width, item.box.x + item.box.width);
    height = Math.max(height, item.box.y + item.box.height);
  }
  return { width, height };
}

function hoveredSheetRow(scene: Scene, interaction: StageInteraction): string | undefined {
  for (const id of [interaction.hovered, interaction.focused]) {
    const item = scene.items.find((candidate) => candidate.id === id);
    if (item?.kind === "sheetCell") return item.rowId;
    if (item?.kind === "sheetText" && item.role === "row") return item.rowId;
  }
  return undefined;
}

function sheetChangedAlpha(interaction: StageInteraction, id: string, time: number): number {
  if (!interaction.sheetHighlights?.has(id)) return 0;
  if (interaction.sheetHighlightStarted === undefined || interaction.reducedMotion === true) {
    return 1;
  }
  const elapsed = Math.max(0, time - interaction.sheetHighlightStarted);
  return Math.max(0, Math.min(1, 1 - elapsed / tokens.play.sheetChangeFadeMs));
}

/** Draw a complete table scene in its authored order. */
export function drawScene(
  context: CanvasRenderingContext2D,
  scene: Scene,
  state: GameState,
  interaction: StageInteraction,
  palette: TablePalette,
  diceFrames?: DiceFrames,
  time = 0,
): void {
  const size = canvasSize(context, scene);
  context.save();
  context.fillStyle = palette.table;
  context.fillRect(0, 0, size.width, size.height);
  context.restore();
  // The tiles of a declared grid are its surface; a frame around them would double the lines.
  const tiled = new Set(scene.items.flatMap((item) => (item.kind === "cell" ? [item.zoneId] : [])));
  const quietTargets =
    interaction.quietTargets === true &&
    interaction.selected === null &&
    interaction.drag === undefined;
  const hoveredRow = hoveredSheetRow(scene, interaction);
  const ordered = drawingOrder(scene.items, interaction);
  const borderEdges = zoneBorderEdges(
    ordered.filter((item): item is ZoneSceneItem => item.kind === "zone"),
  );
  const hasPieces = ordered.some((item) => item.kind === "piece");
  let markLinesDrawn = false;
  for (const item of ordered) {
    if (hasPieces && !markLinesDrawn && (item.kind === "piece" || item.kind === "mark")) {
      for (const mark of ordered) {
        if (mark.kind === "mark") drawMarkLine(context, mark, palette);
      }
      markLinesDrawn = true;
    }
    if (item.kind === "zone") {
      if (item.hexGrid !== true && (!tiled.has(item.zoneId) || item.helper === true)) {
        drawZone(context, {
          polygon: item.polygon,
          box: item.box,
          tray: item.tray,
          palette,
          helper: item.helper === true,
          ghost: item.ghost !== undefined,
          ...(borderEdges.get(item) === undefined ? {} : { edges: borderEdges.get(item)! }),
        });
      }
      if (item.hexGrid !== true && isLegalTarget(interaction, item)) {
        drawTarget(
          context,
          item,
          targetMatches(interaction.hovered, item),
          targetMatches(interaction.focused, item),
          quietTargets,
          palette,
        );
      }
      if (targetMatches(interaction.focused, item)) drawFocus(context, item.box, palette);
    } else if (item.kind === "cell") {
      drawCell(context, {
        box: item.box,
        palette,
        ...(item.polygon === undefined ? {} : { polygon: item.polygon }),
        ...(item.bands === undefined ? {} : { bands: item.bands }),
      });
      if (isLegalTarget(interaction, item)) {
        drawTarget(
          context,
          item,
          targetMatches(interaction.hovered, item),
          targetMatches(interaction.focused, item),
          quietTargets,
          palette,
        );
      }
      if (targetMatches(interaction.focused, item)) {
        drawFocus(context, item.box, palette, item.polygon);
      }
    } else if (item.kind === "piece") {
      if (item.motionOnly === true) continue;
      if (interaction.drag?.id !== item.id) {
        drawPiece(context, item, state, interaction, palette, 1, diceFrames);
      }
    } else if (item.kind === "mark") {
      if (!hasPieces) drawMarkLine(context, item, palette);
      drawMarkOutlines(context, item, palette);
    } else if (item.kind === "sheet") {
      drawSheet(context, item, palette, hoveredRow);
    } else if (item.kind === "sheetText") {
      drawSheetText(context, item, palette);
    } else if (item.kind === "sheetCell") {
      drawSheetCell(context, item, palette, {
        hovered: interaction.hovered === item.id,
        focused: interaction.focused === item.id,
        actionable: interaction.actionableSheetCells?.has(item.id) === true,
        changed: interaction.sheetHighlights?.has(item.id) === true,
        changedAlpha: sheetChangedAlpha(interaction, item.id, time),
      });
    } else {
      drawLabel(context, { item, palette });
    }
  }
  const drag = interaction.drag;
  if (drag !== undefined) {
    const original = scene.items.find(
      (item): item is ScenePieceItem => item.kind === "piece" && item.id === drag.id,
    );
    if (original !== undefined) {
      const box = {
        ...original.box,
        x: drag.point.x - original.box.width / 2,
        y: drag.point.y - original.box.height / 2,
      };
      const ghostInteraction: StageInteraction = {
        selected: null,
        hovered: null,
        focused: null,
        legalPieces: new Set(),
        legalTargets: [],
      };
      drawPiece(context, { ...original, box }, state, ghostInteraction, palette, 0.85, diceFrames);
    }
  }
}

/** Make the scene layout measurer use the same interface font as drawing. */
export function measureWith(
  context: CanvasRenderingContext2D,
): (text: string, size: number, bold: boolean) => number {
  return (text: string, size: number, bold: boolean): number => {
    context.save();
    setFont(context, size, bold ? "bold" : "regular");
    const width = context.measureText(text).width;
    context.restore();
    return width;
  };
}
