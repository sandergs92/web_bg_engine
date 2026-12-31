import type { ComponentDefinition, EntityId, GameState, PlayerView } from "@web-bg/engine";
import { cellNameForState } from "../../cellNames.js";
import type { TableLayout, ZoneLayout } from "../layout.js";
import type { Scene, SceneItem } from "../types.js";
import { clauseText } from "../draw/card.js";

export interface StageNames {
  piece(id: EntityId): string;
  zone(id: EntityId): string;
}

function hiddenZoneText(state: GameState, zone: ZoneLayout, names: StageNames): string {
  const name = names.zone(zone.zoneId) || zone.definition.name || "Zone";
  const instance = state.zones.find((candidate) => candidate.id === zone.zoneId);
  const ids = instance?.componentIds ?? [];
  const allCards =
    ids.length > 0 &&
    ids.every((id) => {
      const component = state.components.find((candidate) => candidate.id === id);
      return (
        state.project.componentDefinitions.find(
          (candidate) => candidate.id === component?.definitionId,
        )?.type === "card"
      );
    });
  const noun = allCards
    ? zone.count === 1
      ? "card"
      : "cards"
    : zone.count === 1
      ? "piece"
      : "pieces";
  return `${name}, ${zone.count} ${noun}`;
}

function withPinText(text: string, item: SceneItem, scene?: Scene): string {
  if (!("zoneId" in item) || scene === undefined) return text;
  const zone = scene.items.find(
    (candidate): candidate is Extract<SceneItem, { kind: "zone" }> =>
      candidate.kind === "zone" && candidate.zoneId === item.zoneId,
  );
  return zone?.pinText === undefined ? text : `${text}; ${zone.pinText}`;
}

function dieTooltipName(
  state: GameState,
  layout: TableLayout,
  id: EntityId,
  names: StageNames,
): string {
  const component = state.components.find((candidate) => candidate.id === id);
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component?.definitionId,
  );
  const base = names.piece(id) || "Die";
  if (definition?.type !== "die" || definition.name !== undefined || base !== "Die") {
    return base;
  }
  const sameDefinition = layout.zones.flatMap((zone) =>
    zone.pieces.flatMap((piece) => {
      if (piece.componentId === null) return [];
      const visiblePiece = state.components.find((candidate) => candidate.id === piece.componentId);
      return visiblePiece?.definitionId === component?.definitionId ? [piece.componentId] : [];
    }),
  );
  const ordinal = sameDefinition.indexOf(id) + 1;
  return ordinal > 0 ? `${base} ${ordinal}` : base;
}

function dieFaceText(state: GameState, componentId: EntityId): string | null {
  const component = state.components.find((candidate) => candidate.id === componentId);
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component?.definitionId,
  );
  if (component === undefined || definition?.appearance?.kind !== "die") return null;
  const face = definition.appearance.faces.find((candidate) => candidate.id === component.state);
  if (face === undefined) return null;
  if (face.value !== null) return String(face.value);
  if (face.text.length > 0) return face.text;
  const icon = definition.icons.find((candidate) => candidate.id === face.icon);
  return icon?.name ?? null;
}

function tooltipValue(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  return null;
}

function cardTooltipText(
  definition: ComponentDefinition,
  item: Extract<SceneItem, { kind: "piece" }>,
  component: GameState["components"][number],
  project: GameState["project"],
  names: StageNames,
  id: EntityId,
): string {
  const appearance = definition.appearance;
  const face = appearance?.kind === "card"
    ? item.piece.face === "back"
      ? appearance.back
      : appearance.front
    : null;
  const ownText = face?.text ?? "";
  const text = ownText.length > 0
    ? ownText
    : item.piece.face === "front"
      ? clauseText(definition, project)
      : "";
  const parts = [names.piece(id) || "Piece"];
  if (text.length > 0) parts.push(text);
  if (item.piece.stateName !== undefined) parts.push(item.piece.stateName);
  for (const attribute of component.attributes) {
    const definitionAttribute = definition.attributes.find(
      (candidate) => candidate.id === attribute.definitionId,
    );
    if (definitionAttribute?.audience === "helper" || definitionAttribute === undefined) continue;
    const value = tooltipValue(attribute.value);
    if (value !== null) parts.push(`${definitionAttribute.name}: ${value}`);
  }
  return parts.join("\n");
}

/** Public zone annotations may be named; hidden piece identities remain redacted. */
export function sceneTooltipText(
  state: GameState,
  layout: TableLayout,
  hiddenZones: ReadonlySet<EntityId>,
  item: SceneItem,
  names: StageNames,
  scene?: Scene,
  pileZones?: ReadonlySet<EntityId>,
  view?: PlayerView | null,
): string | null {
  if (item.kind === "piece") {
    if (item.piece.componentId !== null && item.piece.back === null) {
      const id = item.piece.componentId;
      const component = view === undefined || view === null
        ? state.components.find((candidate) => candidate.id === id)
        : view.components.find((candidate) => candidate.id === id);
      if (component === undefined) return null;
      const definition = state.project.componentDefinitions.find(
        (candidate) => candidate.id === component.definitionId,
      );
      if (definition?.type === "card") {
        return cardTooltipText(definition, item, component, state.project, names, id);
      }
      if (definition?.type === "die") {
        const name = dieTooltipName(state, layout, id, names);
        const face = dieFaceText(state, id);
        return face === null ? name : `${name}: ${face}`;
      }
      return names.piece(id) || "Piece";
    }
    if (item.piece.componentId === null && item.piece.choosable === true) {
      return "Face-down card";
    }
    if (
      item.piece.componentId === null &&
      item.piece.top === true &&
      pileZones?.has(item.piece.zoneId) === true
    ) {
      const zone = layout.zones.find((candidate) => candidate.zoneId === item.piece.zoneId);
      return zone === undefined
        ? null
        : withPinText(hiddenZoneText(state, zone, names), item, scene);
    }
    return null;
  }
  if ("zoneId" in item && hiddenZones.has(item.zoneId)) {
    const zone = layout.zones.find((candidate) => candidate.zoneId === item.zoneId);
    return zone === undefined ? null : withPinText(hiddenZoneText(state, zone, names), item, scene);
  }
  if (item.kind === "sheetText" || item.kind === "sheetCell") return item.full;
  if (item.kind === "sheet") {
    return layout.sheets.find((sheet) => sheet.id === item.sheetId)?.name ?? null;
  }
  if (item.kind === "label") {
    return withPinText(item.full || names.zone(item.zoneId), item, scene);
  }
  if (item.kind === "zone") {
    return withPinText(item.label || names.zone(item.zoneId) || "Zone", item, scene);
  }
  if (item.kind === "cell") {
    const laidOut = layout.zones.find((candidate) => candidate.zoneId === item.zoneId);
    const zone = laidOut?.label || names.zone(item.zoneId) || "Zone";
    return withPinText(
      `${zone}, ${cellNameForState(state, item.zoneId, item.cell)}`,
      item,
      scene,
    );
  }
  return null;
}
