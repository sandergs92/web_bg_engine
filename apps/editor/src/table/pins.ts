import type {
  DerivedPin,
  DerivedValueDefinition,
  GameState,
  JsonValue,
  SeatId,
} from "@web-bg/engine";
import type { Box } from "./layout.js";
import type { ScenePinItem, ScreenPiece, ScreenZone } from "./types.js";

const PIN_HEIGHT = 26;
const PIN_GAP = 4;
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
    measure(draft.text, 13, true) + label + icon + PIN_PADDING + (draft.icon === null ? 0 : 8);
  return Math.max(PIN_HEIGHT, Math.ceil(needed));
}

/** Place zone columns to the right, or below when the right edge would overflow. */
export function placePins(
  drafts: readonly PinDraft[],
  measure: (text: string, size: number, bold: boolean) => number,
): ScenePinItem[] {
  const boxes = new Map<PinDraft, Box>();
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
  for (const { zone, drafts: group } of zoneGroups.values()) {
    const last = zone.pieces[zone.pieces.length - 1];
    const startX = last === undefined ? zone.box.x + 8 : last.box.x + last.box.width + 8;
    const startY = last?.box.y ?? zone.box.y + 8;
    const columnWidth = Math.max(...group.map((draft) => width(draft, measure)));
    const below = startX + columnWidth > zone.box.x + zone.box.width;
    const x = below ? zone.box.x : startX;
    let y = below ? zone.box.y + zone.box.height + 8 : startY;
    for (const draft of group) {
      boxes.set(draft, { x, y, width: width(draft, measure), height: PIN_HEIGHT });
      y += PIN_HEIGHT + PIN_GAP;
    }
  }
  for (const { piece, drafts: group } of pieceGroups.values()) {
    let y = piece.box.y + piece.box.height + PIN_GAP;
    for (const draft of group) {
      boxes.set(draft, {
        x: piece.box.x,
        y,
        width: width(draft, measure),
        height: PIN_HEIGHT,
      });
      y += PIN_HEIGHT + PIN_GAP;
    }
  }
  return drafts.map((draft) => ({
    kind: "pin",
    id: draft.id,
    valueId: draft.valueId,
    label: draft.label,
    text: draft.text,
    icon: draft.icon,
    part: draft.part,
    box: boxes.get(draft) ?? { x: 0, y: 0, width: 0, height: 0 },
  }));
}
