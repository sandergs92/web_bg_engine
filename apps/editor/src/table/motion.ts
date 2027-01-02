import type { Point } from "@web-bg/engine";
import { toWorld } from "./camera.js";
import type { Box } from "./layout.js";
import type { Scene, SceneItem, ScenePieceItem, SceneZoneItem } from "./types.js";

export type PieceItem = ScenePieceItem;

export interface MotionItem {
  id: string;
  from: Box;
  to: Box;
  delay: number;
  turn: boolean;
  item: PieceItem;
  fromItem?: PieceItem;
  toItem?: PieceItem;
  fade?: "in" | "out";
  overlay?: boolean;
}

export interface Motion {
  start: number;
  items: readonly MotionItem[];
  end: number;
}

export interface MovingPiece {
  item: PieceItem;
  box: Box;
  turn: number;
}

interface Draft {
  id: string;
  from: Box;
  to: Box;
  turn: boolean;
  item: PieceItem;
  fromItem: PieceItem;
  toItem: PieceItem;
  overlay: boolean;
  fade: "in" | "out" | null;
}

const TRAVEL_MS = 260;
const FADE_MS = 160;
const STAGGER_MS = 40;
const MAX_TOTAL_MS = 600;
const MOVED_PX = 4;

function pieces(scene: Scene): PieceItem[] {
  return scene.items.filter((item): item is PieceItem => item.kind === "piece");
}

function zones(scene: Scene): Map<string, SceneZoneItem> {
  return new Map(
    scene.items.flatMap((item) => (item.kind === "zone" ? [[item.zoneId, item] as const] : [])),
  );
}

function hiddenPiece(item: PieceItem): boolean {
  return item.piece.componentId === null || item.piece.back !== null;
}

function visiblePiece(item: PieceItem): boolean {
  return !hiddenPiece(item) || item.piece.choosable === true;
}

function position(scene: Scene, item: PieceItem): Point {
  const center = {
    x: item.box.x + item.box.width / 2,
    y: item.box.y + item.box.height / 2,
  };
  if (item.tray) return center;
  return toWorld(scene.camera, center);
}

function moved(before: Scene, after: Scene, from: PieceItem, to: PieceItem): boolean {
  const a = position(before, from);
  const b = position(after, to);
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  if (from.tray || to.tray) return distance > MOVED_PX;
  const scale = after.camera.scale;
  return Number.isFinite(scale) && scale > 0 ? distance * scale > MOVED_PX : distance > MOVED_PX;
}

function sameBack(from: PieceItem, to: PieceItem): boolean {
  return JSON.stringify(from.piece.back) === JSON.stringify(to.piece.back);
}

function commonDraft(
  before: Scene,
  after: Scene,
  from: PieceItem,
  to: PieceItem,
  beforeZones: ReadonlyMap<string, SceneZoneItem>,
  afterZones: ReadonlyMap<string, SceneZoneItem>,
): Draft | null {
  const zoneChanged = from.piece.zoneId !== to.piece.zoneId;
  if (!zoneChanged && !moved(before, after, from, to)) return null;
  const bothHidden =
    hiddenPiece(from) &&
    hiddenPiece(to) &&
    beforeZones.get(from.piece.zoneId)?.hidden === true &&
    afterZones.get(to.piece.zoneId)?.hidden === true;
  if (bothHidden) return null;
  return {
    id: to.id,
    from: from.box,
    to: to.box,
    turn: from.piece.face !== to.piece.face || !sameBack(from, to),
    item: to,
    fromItem: from,
    toItem: to,
    overlay: zoneChanged,
    fade: null,
  };
}

function lostHiddenZone(
  beforeZones: ReadonlyMap<string, SceneZoneItem>,
  afterZones: ReadonlyMap<string, SceneZoneItem>,
): SceneZoneItem | null {
  const lost = [...beforeZones.values()].filter((zone) => {
    if (!zone.hidden) return false;
    return (afterZones.get(zone.zoneId)?.count ?? 0) < zone.count;
  });
  return lost.length === 1 ? (lost[0] ?? null) : null;
}

function gainedHiddenZone(
  beforeZones: ReadonlyMap<string, SceneZoneItem>,
  afterZones: ReadonlyMap<string, SceneZoneItem>,
): SceneZoneItem | null {
  const gained = [...afterZones.values()].filter((zone) => {
    if (!zone.hidden) return false;
    return zone.count > (beforeZones.get(zone.zoneId)?.count ?? 0);
  });
  return gained.length === 1 ? (gained[0] ?? null) : null;
}

function topPiece(scene: Scene, zone: SceneZoneItem): PieceItem | undefined {
  const result = pieces(scene).filter((item) => item.piece.zoneId === zone.zoneId);
  return result[result.length - 1];
}

function fallbackBackBox(scene: Scene, zone: SceneZoneItem): Box {
  const width = Math.min(zone.box.width, 63.5 * scene.camera.scale);
  const height = Math.min(zone.box.height, 88 * scene.camera.scale);
  return {
    x: zone.box.x + (zone.box.width - width) / 2,
    y: zone.box.y + (zone.box.height - height) / 2,
    width,
    height,
  };
}

function backItem(scene: Scene, zone: SceneZoneItem, top?: PieceItem): PieceItem {
  if (top !== undefined) {
    return {
      ...top,
      id: `motion-back:${zone.zoneId}`,
      box: top.box,
      piece: {
        ...top.piece,
        key: `back:${zone.zoneId}:motion`,
        componentId: null,
        zoneId: zone.zoneId,
        face: "back",
        cell: null,
      },
    };
  }
  return {
    kind: "piece",
    id: `motion-back:${zone.zoneId}`,
    box: fallbackBackBox(scene, zone),
    tray: zone.tray,
    piece: {
      key: `back:${zone.zoneId}:motion`,
      componentId: null,
      zoneId: zone.zoneId,
      box: fallbackBackBox(scene, zone),
      face: "back",
      cell: null,
      back: null,
    },
  };
}

function appearingDraft(
  before: Scene,
  after: Scene,
  item: PieceItem,
  beforeZones: ReadonlyMap<string, SceneZoneItem>,
  afterZones: ReadonlyMap<string, SceneZoneItem>,
): Draft {
  const origin = lostHiddenZone(beforeZones, afterZones);
  if (origin !== null) {
    const fromItem = backItem(before, origin, topPiece(before, origin));
    return {
      id: item.id,
      from: fromItem.box,
      to: item.box,
      turn: true,
      item,
      fromItem,
      toItem: item,
      overlay: true,
      fade: null,
    };
  }
  return {
    id: item.id,
    from: item.box,
    to: item.box,
    turn: false,
    item,
    fromItem: item,
    toItem: item,
    overlay: true,
    fade: "in",
  };
}

function disappearingDraft(
  before: Scene,
  after: Scene,
  item: PieceItem,
  beforeZones: ReadonlyMap<string, SceneZoneItem>,
  afterZones: ReadonlyMap<string, SceneZoneItem>,
): Draft {
  const openTopZone = afterZones.get(item.piece.zoneId);
  if (item.piece.openTop === true && openTopZone !== undefined) {
    const back = backItem(after, openTopZone, topPiece(after, openTopZone));
    return {
      id: back.id,
      from: item.box,
      to: back.box,
      turn: true,
      item: back,
      fromItem: { ...back, box: item.box },
      toItem: back,
      overlay: true,
      fade: "out",
    };
  }
  const destination = gainedHiddenZone(beforeZones, afterZones);
  if (destination !== null) {
    const toItem = backItem(after, destination, topPiece(after, destination));
    return {
      id: item.id,
      from: item.box,
      to: toItem.box,
      turn: true,
      item,
      fromItem: item,
      toItem,
      overlay: true,
      fade: null,
    };
  }
  return {
    id: item.id,
    from: item.box,
    to: item.box,
    turn: false,
    item,
    fromItem: item,
    toItem: item,
    overlay: true,
    fade: "out",
  };
}

/** Plan only public, identity-preserving movement between two redacted scenes. */
export function planMotion(before: Scene, after: Scene, now: number): Motion | null {
  const beforePieces = pieces(before);
  const afterPieces = pieces(after);
  const beforeById = new Map(beforePieces.map((item) => [item.id, item]));
  const afterById = new Map(afterPieces.map((item) => [item.id, item]));
  const beforeZones = zones(before);
  const afterZones = zones(after);
  const drafts: Draft[] = [];
  for (const item of afterPieces) {
    const previous = beforeById.get(item.id);
    if (previous !== undefined) {
      const draft = commonDraft(before, after, previous, item, beforeZones, afterZones);
      if (draft !== null) drafts.push(draft);
    } else if (visiblePiece(item)) {
      drafts.push(appearingDraft(before, after, item, beforeZones, afterZones));
    }
  }
  for (const item of beforePieces) {
    if (!afterById.has(item.id) && visiblePiece(item)) {
      drafts.push(disappearingDraft(before, after, item, beforeZones, afterZones));
    }
  }
  if (drafts.length === 0) return null;
  const step =
    drafts.length === 1
      ? 0
      : Math.min(STAGGER_MS, Math.max(0, (MAX_TOTAL_MS - TRAVEL_MS) / (drafts.length - 1)));
  const items = drafts.map((draft, index) => ({
    id: draft.id,
    from: draft.from,
    to: draft.to,
    delay: index * step,
    turn: draft.turn,
    item: draft.item,
    fromItem: draft.fromItem,
    toItem: draft.toItem,
    overlay: draft.overlay,
    ...(draft.fade === null ? {} : { fade: draft.fade }),
  }));
  const end =
    now +
    Math.max(...items.map((item) => item.delay + (item.fade === undefined ? TRAVEL_MS : FADE_MS)));
  return { start: now, items, end };
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function easeOut(value: number): number {
  return 1 - (1 - value) ** 3;
}

function interpolate(from: Box, to: Box, amount: number): Box {
  const mix = (a: number, b: number): number => a + (b - a) * amount;
  return {
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    width: mix(from.width, to.width),
    height: mix(from.height, to.height),
  };
}

function duration(draft: MotionItem): number {
  return draft.fade === undefined ? TRAVEL_MS : FADE_MS;
}

function completed(draft: MotionItem, motion: Motion, now: number): boolean {
  return now >= motion.start + draft.delay + duration(draft);
}

function renderedPiece(draft: MotionItem, motion: Motion, now: number): MovingPiece {
  const raw = clamp((now - motion.start - draft.delay) / duration(draft));
  const amount = easeOut(raw);
  const fromItem = draft.fromItem ?? draft.item;
  const toItem = draft.toItem ?? draft.item;
  let source = toItem;
  let box = interpolate(draft.from, draft.to, amount);
  let opacity = 1;
  if (draft.fade === "in") {
    source = toItem;
    box = { ...draft.to };
    opacity = amount;
  } else if (draft.fade === "out") {
    source = fromItem;
    box = { ...draft.from };
    opacity = 1 - amount;
  } else {
    if (draft.turn && raw < 0.5) source = fromItem;
    if (draft.turn) {
      const centerX = box.x + box.width / 2;
      const width = box.width * Math.abs(2 * raw - 1);
      box = { ...box, x: centerX - width / 2, width };
    }
  }
  const item: PieceItem = { ...source, box };
  const alpha = opacity * (source.opacity ?? 1);
  if (alpha !== 1 || source.opacity !== undefined) item.opacity = alpha;
  return { item, box, turn: raw };
}

/** Return the drawable scene; overlay pieces are omitted here and returned separately. */
export function sceneAt(
  after: Scene,
  motion: Motion,
  now: number,
  reducedMotion = false,
): { scene: Scene; moving: readonly MovingPiece[] } {
  if (reducedMotion || now >= motion.end) return { scene: after, moving: [] };
  const drafts = new Map(motion.items.map((item) => [item.id, item]));
  const rendered = new Map(
    motion.items.map((item) => [item.id, renderedPiece(item, motion, now)] as const),
  );
  const items = after.items.flatMap((item): SceneItem[] => {
    if (item.kind !== "piece") return [item];
    const draft = drafts.get(item.id);
    if (draft === undefined) return [item];
    if (draft.overlay !== false && !completed(draft, motion, now)) return [];
    const piece = rendered.get(item.id);
    return piece === undefined ? [item] : [{ ...piece.item, box: piece.box }];
  });
  const moving = motion.items.flatMap((draft) => {
    if (draft.overlay === false || completed(draft, motion, now)) return [];
    const piece = rendered.get(draft.id);
    return piece === undefined ? [] : [piece];
  });
  return { scene: { ...after, items }, moving };
}
