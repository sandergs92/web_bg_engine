import type { Point } from "@web-bg/engine";
import { fitCamera, toScreen } from "./camera.js";
import type { Camera, Insets } from "./camera.js";
import { inside } from "./geometry.js";
import type { Box, ZoneLayout } from "./layout.js";
import { makeAnnotations, resolveAnnotations } from "./labels.js";
import { makeMarks } from "./marks.js";
import { makePins, placePinsDetailed } from "./pins.js";
import { makeSheetItems } from "./sheets.js";
import type { PinObstacle } from "./pins.js";
import { makeTray } from "./tray.js";
import { tokens } from "../theme/tokens.js";
import type { BuildSceneInput, Scene, SceneItem, ScreenZone } from "./types.js";

export type { BuildSceneInput, Scene, SceneItem } from "./types.js";

const TRAY_FIT_GAP = 16;

function screenPoint(camera: Camera, point: Point): Point {
  return { x: point.x * camera.scale + camera.x, y: point.y * camera.scale + camera.y };
}

function screenZone(zone: ZoneLayout, camera: Camera): ScreenZone {
  return {
    layout: zone,
    box: toScreen(camera, zone.box),
    polygon: zone.polygon.map((point) => screenPoint(camera, point)),
    cells: zone.cells.map((cell) => ({
      cell: cell.cell,
      box: toScreen(camera, cell.box),
      ...(cell.polygon === undefined
        ? {}
        : { polygon: cell.polygon.map((point) => screenPoint(camera, point)) }),
      ...(cell.bands === undefined
        ? {}
        : {
            bands: cell.bands.map((band) => ({
              ...band,
              polygon: band.polygon.map((point) => screenPoint(camera, point)),
            })),
          }),
      ...(cell.count === undefined ? {} : { count: cell.count }),
    })),
    pieces: zone.pieces.map((piece) => ({
      layout: piece,
      box: toScreen(camera, piece.box),
      tray: false,
    })),
    tray: false,
  };
}

function zoneItems(zone: ScreenZone): SceneItem[] {
  const id = zone.layout.zoneId;
  const result: SceneItem[] = [
    {
      kind: "zone",
      id: `zone:${id}`,
      zoneId: id,
      polygon: zone.polygon,
      box: zone.box,
      tray: zone.tray,
      hidden: zone.layout.hidden,
      count: zone.layout.count,
      helper: zone.layout.definition.shownInPlay === false,
      ...(zone.layout.definition.grid?.cells === "hex" ? { hexGrid: true as const } : {}),
      ...(zone.layout.player === undefined
        ? {}
        : { player: zone.layout.player, label: zone.layout.label }),
      ...(zone.layout.ghost === undefined ? {} : { ghost: zone.layout.ghost }),
    },
  ];
  for (const cell of zone.cells) {
    result.push({
      kind: "cell",
      id: `cell:${id}:${cell.cell.row}:${cell.cell.column}`,
      zoneId: id,
      cell: cell.cell,
      box: cell.box,
      ...(cell.polygon === undefined ? {} : { polygon: cell.polygon }),
      ...(cell.bands === undefined ? {} : { bands: cell.bands }),
      ...(cell.count === undefined ? {} : { count: cell.count }),
      ...(zone.layout.label === undefined ? {} : { label: zone.layout.label }),
    });
  }
  for (const piece of zone.pieces) {
    result.push({
      kind: "piece",
      id: `piece:${piece.layout.key}`,
      piece: piece.layout,
      box: piece.box,
      tray: zone.tray,
      ...(piece.layout.pileTop === false ? { motionOnly: true } : {}),
    });
  }
  for (const cell of zone.cells) {
    if ((cell.count ?? 0) <= 1) continue;
    const top = zone.pieces
      .filter(
        (piece) =>
          piece.layout.cell?.row === cell.cell.row &&
          piece.layout.cell.column === cell.cell.column,
      )
      .at(-1);
    if (top === undefined || top.layout.pile !== undefined) continue;
    const width = Math.min(
      tokens.tableStage.cellCountWidth,
      top.box.width,
    );
    const height = Math.min(
      tokens.tableStage.cellCountHeight,
      top.box.height,
    );
    const gap = Number.parseFloat(tokens.spacing.s1);
    result.push({
      kind: "count",
      id: `cell-count:${id}:${cell.cell.row}:${cell.cell.column}`,
      zoneId: id,
      text: String(cell.count),
      box: {
        x: top.box.x + top.box.width - width - gap,
        y: top.box.y + gap,
        width,
        height,
      },
      cell: cell.cell,
    });
  }
  return result;
}

function contains(box: Box, point: Point): boolean {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

function tableCardHeight(input: BuildSceneInput): number {
  let height = 0;
  for (const zone of input.layout.zones) {
    if (zone.tray) continue;
    for (const piece of zone.pieces) {
      const definition = input.state.project.componentDefinitions.find(
        (candidate) => candidate.id === piece.componentId,
      );
      if (piece.back === null && definition?.type !== "card") continue;
      height = Math.max(height, piece.box.height);
    }
  }
  return height;
}

/** Fit the table, and once more above the corner controls when it would touch them. */
function clearFit(input: BuildSceneInput, insets: Insets): Camera {
  const cardHeight = tableCardHeight(input);
  const fit = fitCamera(
    input.layout.content,
    input.size,
    insets,
    cardHeight > 0 ? cardHeight : undefined,
    input.fitMargin,
  );
  const corner = input.keepClear;
  if (corner === undefined) return fit;
  const content = toScreen(fit, input.layout.content);
  const right = insets.left + corner.width;
  const top = input.size.height - insets.bottom - corner.height;
  if (content.x >= right || content.y + content.height <= top) return fit;
  return fitCamera(
    input.layout.content,
    input.size,
    {
      ...insets,
      bottom: insets.bottom + corner.height,
    },
    cardHeight > 0 ? cardHeight : undefined,
    input.fitMargin,
  );
}

/** Build all canvas geometry in pixels while retaining the public layout DTOs. */
export function buildScene(input: BuildSceneInput): Scene {
  const trayResult = makeTray(
    input.layout.zones.filter((zone) => zone.tray),
    input.size,
    input.trayBottom === undefined ? input.insets : { ...input.insets, bottom: input.trayBottom },
    input.trayMaxWidth,
    input.trayMaxHeight,
  );
  const fitInsets =
    trayResult.tray === null
      ? input.insets
      : {
          ...input.insets,
          bottom: input.insets.bottom + trayResult.tray.height + TRAY_FIT_GAP,
        };
  const fit = clearFit(input, fitInsets);
  const camera = input.camera ?? fit;
  const tableZones = input.layout.zones
    .filter((zone) => !zone.tray)
    .map((zone) => screenZone(zone, camera));
  const zones = [...tableZones, ...trayResult.zones];
  const annotations = resolveAnnotations(
    makeAnnotations(zones, input.measure, input.trayLabel),
    zones,
    {
      measure: input.measure,
      bounds: {
        left: input.insets.left,
        right: input.size.width - input.insets.right,
      },
    },
  );
  const trayZoneIds = new Set(trayResult.zones.map((zone) => zone.layout.zoneId));
  const items: SceneItem[] = [];
  for (const zone of tableZones) items.push(...zoneItems(zone));
  items.push(
    ...makeSheetItems({
      state: input.state,
      layout: input.layout.sheets,
      view: input.view,
      viewer: input.viewer,
      ...(input.actor === undefined ? {} : { actor: input.actor }),
      values: input.values,
      ...(input.sheetView === undefined ? {} : { sheetView: input.sheetView }),
      ...(input.sheetValues === undefined ? {} : { sheetValues: input.sheetValues }),
      camera,
      measure: input.measure,
    }),
  );
  items.push(...makeMarks(input.state, zones, input.values));
  items.push(
    ...annotations.filter((item) => !trayZoneIds.has(item.zoneId) && item.kind === "label"),
  );
  items.push(
    ...annotations.filter((item) => !trayZoneIds.has(item.zoneId) && item.kind === "count"),
  );
  const pinObstacles: PinObstacle[] = [
    ...annotations.map((item) => ({ box: item.box, zoneId: null })),
    ...zones.map((zone) => ({ box: zone.box, zoneId: zone.layout.zoneId })),
  ];
  const pinPlacement = placePinsDetailed(
    makePins(input.state, zones, input.values),
    input.measure,
    pinObstacles,
  );
  items.push(...pinPlacement.items);
  for (const zone of trayResult.zones) {
    items.push(...zoneItems(zone));
    items.push(
      ...annotations.filter((item) => item.zoneId === zone.layout.zoneId && item.kind === "label"),
    );
    items.push(
      ...annotations.filter((item) => item.zoneId === zone.layout.zoneId && item.kind === "count"),
    );
  }
  const omittedText = new Map<string, string>();
  for (const [zoneId, drafts] of pinPlacement.omitted) {
    omittedText.set(
      zoneId,
      drafts
        .map((draft) => (draft.label.length > 0 ? `${draft.label}: ${draft.text}` : draft.text))
        .join(", "),
    );
  }
  const withPinText = items.map((item) => {
    const pinText = item.kind === "zone" ? omittedText.get(item.zoneId) : undefined;
    return pinText === undefined ? item : { ...item, pinText };
  });
  return { items: withPinText, camera, fit, tray: trayResult.tray };
}

/** Hit pieces first, then cells, then zone polygons; annotations are not interactive. */
export function hitTest(scene: Scene, point: Point): SceneItem | null {
  const pieces = scene.items.filter(
    (item): item is Extract<SceneItem, { kind: "piece" }> =>
      item.kind === "piece" && item.motionOnly !== true,
  );
  const trayPieces = pieces.filter((item) => item.tray).reverse();
  const tablePieces = pieces.filter((item) => !item.tray).reverse();
  for (const piece of [...trayPieces, ...tablePieces]) {
    if (contains(piece.box, point)) return piece;
  }
  const sheetCells = scene.items.filter((item) => item.kind === "sheetCell").reverse();
  for (const cell of sheetCells) if (contains(cell.box, point)) return cell;
  const cells = scene.items.filter((item) => item.kind === "cell").reverse();
  for (const cell of cells) {
    const hit =
      cell.polygon === undefined ? contains(cell.box, point) : inside(point, cell.polygon);
    if (hit) return cell;
  }
  const zones = scene.items.filter((item) => item.kind === "zone").reverse();
  for (const zone of zones) {
    if (zone.hexGrid !== true && inside(point, zone.polygon)) return zone;
  }
  const sheets = scene.items.filter((item) => item.kind === "sheet").reverse();
  for (const sheet of sheets) if (contains(sheet.box, point)) return sheet;
  return null;
}
