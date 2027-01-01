import type {
  DerivedPin,
  DerivedValueDefinition,
  EntityId,
  GameState,
  JsonValue,
  SeatId,
} from "@web-bg/engine";
import type { Box } from "./layout.js";
import type { ScenePinItem, ScreenPiece, ScreenZone } from "./types.js";

const PIN_HEIGHT = 26;
const PIN_GAP = 4;
const MIN_EDGE = 3;
const COMPACT_PIN_GAP = 2;
const BELOW_GAP = 8;
const PIN_PADDING = 16;
const ICON_WIDTH = 18;
const LABEL_VALUE_GAP = 6;

export interface DerivedEntry {
  definition: DerivedValueDefinition;
  value: JsonValue;
  seatId: SeatId | null;
  key: string;
}
export interface PinDraft {
  id: string;
  valueId: string;
  label: string;
  text: string;
  icon: string | null;
  part: number | null;
  zone: ScreenZone | null;
  piece: ScreenPiece | null;
}

export function derivedEntries(
  state: GameState,
  values: Record<string, JsonValue>,
): DerivedEntry[] {
  const result: DerivedEntry[] = [];
  for (const definition of state.project.derivedValues) {
    if (definition.perSeat === true) {
      for (const seat of state.seats) {
        const key = `${definition.id}::${seat.id}`;
        if (Object.hasOwn(values, key)) {
          result.push({ definition, value: values[key] ?? null, seatId: seat.id, key });
        }
      }
    } else if (Object.hasOwn(values, definition.id)) {
      result.push({
        definition,
        value: values[definition.id] ?? null,
        seatId: null,
        key: definition.id,
      });
    }
  }
  return result;
}

export function scalarText(value: JsonValue): string | null {
  if (value === null) return null;
  if (typeof value === "number" || typeof value === "string") return String(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  return null;
}

function numberValue(value: JsonValue): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const result = Number(value);
    return Number.isFinite(result) ? result : null;
  }
  return null;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function pinText(
  entry: DerivedEntry,
  pin: DerivedPin,
  values: Record<string, JsonValue>,
): { text: string; part: number | null } | null {
  const text = scalarText(entry.value);
  if (text === null) return null;
  if (pin.outOf === undefined) return { text, part: null };
  const key = entry.seatId === null ? pin.outOf : `${pin.outOf}::${entry.seatId}`;
  if (!Object.hasOwn(values, key)) return null;
  const other = values[key] ?? null;
  const otherText = scalarText(other);
  const currentNumber = numberValue(entry.value);
  const otherNumber = numberValue(other);
  if (otherText === null || currentNumber === null || otherNumber === null) return null;
  const part = otherNumber === 0 ? 0 : clamp(currentNumber / otherNumber);
  return { text: `${text} / ${otherText}`, part };
}

function matchingZones(
  state: GameState,
  zones: readonly ScreenZone[],
  zoneId: string,
  seatId: SeatId | null,
): ScreenZone[] {
  const candidates = zones.filter((zone) => zone.layout.definition.id === zoneId);
  if (seatId === null) return candidates;
  return candidates.filter((zone) => {
    const instance = state.zones.find((candidate) => candidate.id === zone.layout.zoneId);
    return instance?.seatId === seatId;
  });
}

/** Resolve values and targets into pins, retaining their authored order. */
export function makePins(
  state: GameState,
  zones: readonly ScreenZone[],
  values: Record<string, JsonValue>,
): PinDraft[] {
  const result: PinDraft[] = [];
  const components = new Map(state.components.map((component) => [component.id, component]));
  for (const entry of derivedEntries(state, values)) {
    for (let pinIndex = 0; pinIndex < (entry.definition.pins?.length ?? 0); pinIndex += 1) {
      const pin = entry.definition.pins?.[pinIndex];
      if (pin === undefined) continue;
      const resolved = pinText(entry, pin, values);
      if (resolved === null) continue;
      const common = {
        valueId: entry.definition.id,
        label: pin.label,
        text: resolved.text,
        icon: pin.icon ?? null,
        part: resolved.part,
      };
      if (pin.target.kind === "zone") {
        for (const zone of matchingZones(state, zones, pin.target.zoneId, entry.seatId)) {
          result.push({
            ...common,
            id: `pin:${entry.definition.id}:${pinIndex}:${zone.layout.zoneId}`,
            zone,
            piece: null,
          });
        }
      } else if (entry.seatId === null) {
        for (const zone of zones) {
          for (const piece of zone.pieces) {
            const componentId = piece.layout.componentId;
            if (componentId === null) continue;
            const component = components.get(componentId);
            if (component?.definitionId !== pin.target.componentDefinitionId) continue;
            result.push({
              ...common,
              id: `pin:${entry.definition.id}:${pinIndex}:${componentId}`,
              zone: null,
              piece,
            });
          }
        }
      }
    }
  }
  return result;
}

function width(
  draft: PinDraft,
  measure: (text: string, size: number, bold: boolean) => number,
): number {
  const icon = draft.icon === null ? 0 : ICON_WIDTH;
  const label = draft.label.length === 0 ? 0 : measure(draft.label, 13, false) + LABEL_VALUE_GAP;
  const needed =
    measure(draft.text, 13, true) + label + icon + PIN_PADDING + (draft.icon === null ? 0 : 4);
  return Math.max(PIN_HEIGHT, Math.ceil(needed));
}

export interface PinObstacle {
  box: Box;
  /** Null marks an annotation; a zone ID marks another zone surface. */
  zoneId: EntityId | null;
}

export interface PinPlacement {
  items: ScenePinItem[];
  omitted: ReadonlyMap<string, readonly PinDraft[]>;
}

interface GroupResult {
  boxes: Map<PinDraft, Box>;
  added: Box[];
  omitted: PinDraft[];
}

function intersects(first: Box, second: Box): boolean {
  return (
    first.x < second.x + second.width &&
    second.x < first.x + first.width &&
    first.y < second.y + second.height &&
    second.y < first.y + first.height
  );
}

function ownZone(draft: PinDraft): EntityId | null {
  return draft.zone?.layout.zoneId ?? draft.piece?.layout.zoneId ?? null;
}

function collides(
  draft: PinDraft,
  box: Box,
  obstacles: readonly PinObstacle[],
  placed: readonly Box[],
): boolean {
  if (placed.some((other) => intersects(box, other))) return true;
  const own = ownZone(draft);
  return obstacles.some((obstacle) => {
    if (!intersects(box, obstacle.box)) return false;
    return obstacle.zoneId === null || obstacle.zoneId !== own;
  });
}

function inside(zone: ScreenZone, box: Box): boolean {
  return (
    box.x >= zone.box.x &&
    box.y >= zone.box.y &&
    box.x + box.width <= zone.box.x + zone.box.width &&
    box.y + box.height <= zone.box.y + zone.box.height
  );
}

export function pinItem(draft: PinDraft, box: Box, mode: PinMode = "full"): ScenePinItem {
  return {
    kind: "pin",
    id: draft.id,
    valueId: draft.valueId,
    label: mode === "full" ? draft.label : "",
    text: draft.text,
    icon: mode === "value" ? null : draft.icon,
    part: draft.part,
    box,
  };
}

/** What a pin shows as room gets scarce: all, icon and value, or the value alone. */
export type PinMode = "full" | "compact" | "value";

/** Width of a pin when it shares a zone's label strip. */
export function stripPinWidth(
  draft: PinDraft,
  measure: (text: string, size: number, bold: boolean) => number,
  mode: PinMode = "full",
): number {
  const icon = mode === "value" || draft.icon === null ? 0 : ICON_WIDTH;
  const label =
    mode === "full" && draft.label.length > 0
      ? measure(draft.label, 13, false) + LABEL_VALUE_GAP
      : 0;
  const padding = mode === "full" ? PIN_PADDING : 8;
  const needed =
    measure(draft.text, 13, true) +
    label +
    icon +
    padding +
    (icon === 0 ? 0 : 4);
  return Math.max(mode === "value" ? 20 : 24, Math.ceil(needed));
}

function insidePass(
  zone: ScreenZone,
  group: readonly PinDraft[],
  measure: (text: string, size: number, bold: boolean) => number,
  obstacles: readonly PinObstacle[],
  inherited: readonly Box[],
  gap: number,
): GroupResult {
  const last = zone.pieces[zone.pieces.length - 1];
  const startX = last === undefined ? zone.box.x + 8 : last.box.x + last.box.width + 8;
  const step = PIN_HEIGHT + gap;
  const columnHeight = group.length * step - gap;
  const spare = zone.box.y + zone.box.height - columnHeight - MIN_EDGE;
  // A column that fits only when it starts a little higher does so.
  const wanted = last?.box.y ?? zone.box.y + 8;
  const startY = spare >= zone.box.y + MIN_EDGE ? Math.min(wanted, spare) : wanted;
  const boxes = new Map<PinDraft, Box>();
  const added: Box[] = [];
  const placed = [...inherited];
  const omitted: PinDraft[] = [];
  let firstRows = 0;
  let secondRows = 0;
  let firstRight = startX;
  let secondColumnX: number | null = null;
  const place = (draft: PinDraft, box: Box): boolean => {
    if (!inside(zone, box) || collides(draft, box, obstacles, placed)) return false;
    boxes.set(draft, box);
    added.push(box);
    placed.push(box);
    return true;
  };
  for (const draft of group) {
    const draftWidth = width(draft, measure);
    const first = {
      x: startX,
      y: startY + firstRows * step,
      width: draftWidth,
      height: PIN_HEIGHT,
    };
    if (place(draft, first)) {
      firstRows += 1;
      firstRight = Math.max(firstRight, first.x + first.width);
      continue;
    }
    const secondX: number =
      secondColumnX ?? (firstRows > 0 ? firstRight + gap : startX + draftWidth + gap);
    const second = {
      x: secondX,
      y: startY + secondRows * step,
      width: draftWidth,
      height: PIN_HEIGHT,
    };
    if (place(draft, second)) {
      secondColumnX = secondX;
      secondRows += 1;
      continue;
    }
    omitted.push(draft);
  }
  return { boxes, added, omitted };
}

function placeZoneGroup(
  zone: ScreenZone,
  group: readonly PinDraft[],
  measure: (text: string, size: number, bold: boolean) => number,
  obstacles: readonly PinObstacle[],
  inherited: readonly Box[],
): GroupResult {
  const regular = insidePass(zone, group, measure, obstacles, inherited, PIN_GAP);
  if (regular.omitted.length === 0) return regular;
  const compact = insidePass(zone, group, measure, obstacles, inherited, COMPACT_PIN_GAP);
  if (compact.omitted.length === 0) return compact;
  const boxes = new Map(compact.boxes);
  const added = [...compact.added];
  const omitted: PinDraft[] = [];
  let belowRows = 0;
  for (const draft of compact.omitted) {
    const box = {
      x: zone.box.x,
      y: zone.box.y + zone.box.height + BELOW_GAP + belowRows * (PIN_HEIGHT + COMPACT_PIN_GAP),
      width: width(draft, measure),
      height: PIN_HEIGHT,
    };
    if (collides(draft, box, obstacles, [...inherited, ...added])) {
      omitted.push(draft);
      continue;
    }
    boxes.set(draft, box);
    added.push(box);
    belowRows += 1;
  }
  return { boxes, added, omitted };
}

function piecePass(
  piece: ScreenPiece,
  group: readonly PinDraft[],
  measure: (text: string, size: number, bold: boolean) => number,
  obstacles: readonly PinObstacle[],
  inherited: readonly Box[],
  gap: number,
): GroupResult {
  const boxes = new Map<PinDraft, Box>();
  const added: Box[] = [];
  const placed = [...inherited];
  const omitted: PinDraft[] = [];
  let y = piece.box.y + piece.box.height + gap;
  for (const draft of group) {
    const box = { x: piece.box.x, y, width: width(draft, measure), height: PIN_HEIGHT };
    if (collides(draft, box, obstacles, placed)) {
      omitted.push(draft);
    } else {
      boxes.set(draft, box);
      added.push(box);
      placed.push(box);
    }
    y += PIN_HEIGHT + gap;
  }
  return { boxes, added, omitted };
}

function placePieceGroup(
  piece: ScreenPiece,
  group: readonly PinDraft[],
  measure: (text: string, size: number, bold: boolean) => number,
  obstacles: readonly PinObstacle[],
  inherited: readonly Box[],
): GroupResult {
  const regular = piecePass(piece, group, measure, obstacles, inherited, PIN_GAP);
  if (regular.omitted.length === 0) return regular;
  return piecePass(piece, group, measure, obstacles, inherited, COMPACT_PIN_GAP);
}

/** Place pins without covering annotations or other zones; retain omissions for tooltips. */
export function placePinsDetailed(
  drafts: readonly PinDraft[],
  measure: (text: string, size: number, bold: boolean) => number,
  obstacles: readonly PinObstacle[] = [],
): PinPlacement {
  const boxes = new Map<PinDraft, Box>();
  const placed: Box[] = [];
  const omitted = new Map<string, PinDraft[]>();
  const zoneGroups = new Map<string, { zone: ScreenZone; drafts: PinDraft[] }>();
  const pieceGroups = new Map<string, { piece: ScreenPiece; drafts: PinDraft[] }>();
  for (const draft of drafts) {
    if (draft.zone !== null) {
      const key = draft.zone.layout.zoneId;
      const group = zoneGroups.get(key) ?? { zone: draft.zone, drafts: [] };
      group.drafts.push(draft);
      zoneGroups.set(key, group);
    } else if (draft.piece !== null) {
      const key = draft.piece.layout.key;
      const group = pieceGroups.get(key) ?? { piece: draft.piece, drafts: [] };
      group.drafts.push(draft);
      pieceGroups.set(key, group);
    }
  }
  const collect = (result: GroupResult): void => {
    for (const [draft, box] of result.boxes) boxes.set(draft, box);
    placed.push(...result.added);
    for (const draft of result.omitted) {
      const zoneId = ownZone(draft);
      if (zoneId === null) continue;
      const group = omitted.get(zoneId) ?? [];
      group.push(draft);
      omitted.set(zoneId, group);
    }
  };
  for (const { zone, drafts: group } of zoneGroups.values()) {
    collect(placeZoneGroup(zone, group, measure, obstacles, placed));
  }
  for (const { piece, drafts: group } of pieceGroups.values()) {
    collect(placePieceGroup(piece, group, measure, obstacles, placed));
  }
  const items = drafts.flatMap((draft) => {
    const box = boxes.get(draft);
    return box === undefined ? [] : [pinItem(draft, box)];
  });
  return { items, omitted };
}

export function placePins(
  drafts: readonly PinDraft[],
  measure: (text: string, size: number, bold: boolean) => number,
  obstacles: readonly PinObstacle[] = [],
): ScenePinItem[] {
  return placePinsDetailed(drafts, measure, obstacles).items;
}
