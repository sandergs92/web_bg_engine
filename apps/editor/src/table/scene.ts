import type { Point } from "@web-bg/engine";
import { fitCamera, toScreen } from "./camera.js";
import type { Camera, Insets } from "./camera.js";
import { inside } from "./geometry.js";
import type { Box, ZoneLayout } from "./layout.js";
import { makeAnnotations, resolveAnnotations } from "./labels.js";
import { makeMarks } from "./marks.js";
import { makePins, pinItem, placePinsDetailed, stripPinWidth } from "./pins.js";
import type { PinDraft } from "./pins.js";
import { STRIP_HEIGHT } from "./labels.js";
import { makeSheetItems } from "./sheets.js";
import type { PinObstacle } from "./pins.js";
import { makeTray } from "./tray.js";
import { tokens } from "../theme/tokens.js";
import type {
  BuildSceneInput,
  Scene,
  SceneItem,
  ScenePinItem,
  ScreenZone,
} from "./types.js";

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
        y: top.box.width < 48 ? top.box.y - height - 2 : top.box.y + gap,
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

function overlaps(first: Box, second: Box): boolean {
  return (
    first.x < second.x + second.width &&
    second.x < first.x + first.width &&
    first.y < second.y + second.height &&
    second.y < first.y + first.height
  );
}

interface StripPins {
  items: ScenePinItem[];
  boxes: readonly { zoneId: string; box: Box }[];
  widths: ReadonlyMap<string, number>;
  ids: ReadonlySet<string>;
}

/** Put pins of another player's copy in its strip, ahead of its count and name. */
function makeStripPins(
  zones: readonly ScreenZone[],
  drafts: readonly PinDraft[],
  measure: (text: string, size: number, bold: boolean) => number,
  includeZone: (zone: ScreenZone) => boolean = (zone) => zone.layout.player !== undefined,
): StripPins {
  const groups = new Map<string, { zone: ScreenZone; drafts: PinDraft[] }>();
  for (const draft of drafts) {
    const zone = draft.zone;
    if (zone === null || !includeZone(zone)) continue;
    const id = zone.layout.zoneId;
    const group = groups.get(id) ?? { zone, drafts: [] };
    group.drafts.push(draft);
    groups.set(id, group);
  }
  const items: ScenePinItem[] = [];
  const boxes: { zoneId: string; box: Box }[] = [];
  const widths = new Map<string, number>();
  const ids = new Set<string>();
  const gap = 4;
  for (const { zone, drafts: group } of groups.values()) {
    const available = Math.max(0, zone.box.width - 4);
    let mode: "full" | "compact" | "value" = "full";
    let pinWidths = group.map((draft) => stripPinWidth(draft, measure, mode));
    let total = pinWidths.reduce((sum, width) => sum + width, 0) + gap * (group.length - 1);
    for (const candidate of ["compact", "value"] as const) {
      if (total <= available) break;
      mode = candidate;
      pinWidths = group.map((draft) => stripPinWidth(draft, measure, mode));
      total = pinWidths.reduce((sum, width) => sum + width, 0) + gap * (group.length - 1);
    }
    let selected = group;
    if (total > available && zone.layout.player !== undefined) {
      const width = Math.max(0, (available - gap * (group.length - 1)) / group.length);
      pinWidths = group.map(() => width);
      total = available;
    } else if (total > available) {
      mode = "value";
      const valueWidths = group.map((draft) => stripPinWidth(draft, measure, mode));
      const chosen: PinDraft[] = [];
      const chosenWidths: number[] = [];
      let used = 0;
      for (const [index, draft] of group.entries()) {
        const width = valueWidths[index] ?? 0;
        const next = used + (chosen.length > 0 ? gap : 0) + width;
        if (next > available) continue;
        chosen.push(draft);
        chosenWidths.push(width);
        used = next;
      }
      selected = chosen;
      pinWidths = chosenWidths;
      total = used;
    }
    if (selected.length === 0) {
      widths.set(zone.layout.zoneId, 0);
      continue;
    }
    let x = zone.box.x + zone.box.width - total;
    const y = zone.box.y - STRIP_HEIGHT - 2;
    for (const [index, draft] of selected.entries()) {
      const width = pinWidths[index] ?? 0;
      const box = { x, y, width, height: STRIP_HEIGHT };
      items.push(pinItem(draft, box));
      boxes.push({ zoneId: zone.layout.zoneId, box });
      ids.add(draft.id);
      x += width + gap;
    }
    widths.set(zone.layout.zoneId, total);
  }
  return { items, boxes, widths, ids };
}

function pinLabelFallback(
  zones: ScreenZone[],
  annotations: ReturnType<typeof resolveAnnotations>,
  omitted: ReadonlyMap<string, readonly PinDraft[]>,
  measure: (text: string, size: number, bold: boolean) => number,
  stripPins: readonly ScenePinItem[],
): { items: SceneItem[]; adjustments: Map<string, Box> } {
  const items: SceneItem[] = [];
  const adjustments = new Map<string, Box>();
  for (const [zoneId, drafts] of omitted) {
    const zone = zones.find((candidate) => candidate.layout.zoneId === zoneId);
    const label = annotations.find(
      (item) => item.kind === "label" && item.zoneId === zoneId,
    );
    if (zone === undefined || label?.kind !== "label") continue;
    let right = zone.box.x + zone.box.width - 4;
    let leftmost = right;
    let placed = false;
    for (const draft of drafts) {
      const text = draft.label.length > 0
        ? `${draft.text} ${draft.label.toLowerCase()}`
        : draft.text;
      const draftWidth = Math.ceil(measure(text, 13, false) + 4);
      const box = {
        x: right - draftWidth,
        y: zone.box.y - STRIP_HEIGHT - 2,
        width: draftWidth,
        height: STRIP_HEIGHT,
      };
      const collision =
        annotations.some(
          (other) => other.id !== label.id && overlaps(box, other.box),
        ) ||
        stripPins.some((pin) => overlaps(box, pin.box)) ||
        zones.some(
          (other) =>
            other.layout.zoneId !== zoneId &&
            other.pieces.some((piece) => overlaps(box, piece.box)),
        );
      if (collision || box.x < zone.box.x) continue;
      items.push({
        kind: "label",
        id: `pin-label:${zoneId}:${draft.valueId}`,
        zoneId,
        text,
        full: text,
        box,
      });
      leftmost = box.x;
      right = box.x - 4;
      placed = true;
      break;
    }
    if (placed) {
      const width = leftmost - zone.box.x - 4;
      const adjusted = { ...label.box, width };
      if (width >= 24 && !stripPins.some((pin) => overlaps(adjusted, pin.box))) {
        adjustments.set(label.id, adjusted);
      }
    }
  }
  return { items, adjustments };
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
  const pinDrafts = makePins(input.state, zones, input.values);
  const stripZoneIds = new Set<string>();
  const includeStripZone = (zone: ScreenZone): boolean =>
    zone.layout.player !== undefined || stripZoneIds.has(zone.layout.zoneId);
  let stripPins = makeStripPins(zones, pinDrafts, input.measure, includeStripZone);
  let annotations = resolveAnnotations(
    makeAnnotations(zones, input.measure, input.trayLabel, stripPins.widths),
    zones,
    {
      measure: input.measure,
      bounds: {
        left: input.insets.left,
        right: input.size.width - input.insets.right,
      },
      stripWidths: stripPins.widths,
      stripPins: stripPins.boxes,
    },
  );
  const placePins = (): ReturnType<typeof placePinsDetailed> => {
    const obstacles: PinObstacle[] = [
      ...annotations.map((item) => ({ box: item.box, zoneId: null })),
      ...stripPins.boxes.map((item) => ({ box: item.box, zoneId: null })),
      ...zones.map((zone) => ({ box: zone.box, zoneId: zone.layout.zoneId })),
    ];
    return placePinsDetailed(
      pinDrafts.filter((draft) => !stripPins.ids.has(draft.id)),
      input.measure,
      obstacles,
    );
  };
  let pinPlacement = placePins();
  // If an own-zone pin cannot fit inside, give that zone the same strip treatment.
  for (let pass = 0; pass < 4; pass += 1) {
    const omittedZoneIds = new Set<string>();
    for (const [zoneId, drafts] of pinPlacement.omitted) {
      const zone = zones.find((candidate) => candidate.layout.zoneId === zoneId);
      if (
        zone?.layout.player === undefined &&
        drafts.some((draft) => draft.zone !== null && !stripPins.ids.has(draft.id))
      ) {
        omittedZoneIds.add(zoneId);
      }
    }
    for (const item of pinPlacement.items) {
      const draft = pinDrafts.find((candidate) => candidate.id === item.id);
      const zone = draft?.zone;
      if (
        draft === undefined ||
        zone == null ||
        zone.layout.player !== undefined ||
        stripPins.ids.has(draft.id)
      ) {
        continue;
      }
      const box = item.box;
      const inside =
        box.x >= zone.box.x &&
        box.y >= zone.box.y &&
        box.x + box.width <= zone.box.x + zone.box.width &&
        box.y + box.height <= zone.box.y + zone.box.height;
      if (!inside) omittedZoneIds.add(zone.layout.zoneId);
    }
    if (omittedZoneIds.size === 0) break;
    for (const zoneId of omittedZoneIds) stripZoneIds.add(zoneId);
    stripPins = makeStripPins(zones, pinDrafts, input.measure, includeStripZone);
    annotations = resolveAnnotations(
      makeAnnotations(zones, input.measure, input.trayLabel, stripPins.widths),
      zones,
      {
        measure: input.measure,
        bounds: {
          left: input.insets.left,
          right: input.size.width - input.insets.right,
        },
        stripWidths: stripPins.widths,
        stripPins: stripPins.boxes,
      },
    );
    pinPlacement = placePins();
  }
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
  for (const zoneId of stripZoneIds) {
    const drafts = pinDrafts.filter((draft) => draft.zone?.layout.zoneId === zoneId);
    omittedText.set(
      zoneId,
      drafts
        .map((draft) => (draft.label.length > 0 ? `${draft.label}: ${draft.text}` : draft.text))
        .join(", "),
    );
  }
  for (const [zoneId, drafts] of pinPlacement.omitted) {
    const text = drafts
      .map((draft) => (draft.label.length > 0 ? `${draft.label}: ${draft.text}` : draft.text))
      .join(", ");
    const previous = omittedText.get(zoneId);
    omittedText.set(zoneId, previous === undefined || previous.length === 0 ? text : `${previous}, ${text}`);
  }
  const withPinText = items.map((item) => {
    const pinText = item.kind === "zone" ? omittedText.get(item.zoneId) : undefined;
    return pinText === undefined ? item : { ...item, pinText };
  });
  const fallback = pinLabelFallback(
    zones,
    annotations,
    pinPlacement.omitted,
    input.measure,
    stripPins.items,
  );
  const withPinLabels: SceneItem[] = [];
  for (const item of withPinText) {
    if (item.kind !== "label") {
      withPinLabels.push(item);
      continue;
    }
    const box = fallback.adjustments.get(item.id);
    withPinLabels.push(box === undefined ? item : { ...item, box });
  }
  return {
    items: [...withPinLabels, ...fallback.items, ...stripPins.items],
    camera,
    fit,
    tray: trayResult.tray,
  };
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
