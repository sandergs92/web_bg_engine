import type { EntityId, GameState } from "@web-bg/engine";
import type { TableLayout, ZoneLayout } from "../layout.js";
import type { Scene, SceneItem } from "../types.js";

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

/** Public zone annotations may be named; hidden piece identities remain redacted. */
export function sceneTooltipText(
  state: GameState,
  layout: TableLayout,
  hiddenZones: ReadonlySet<EntityId>,
  item: SceneItem,
  names: StageNames,
  scene?: Scene,
  pileZones?: ReadonlySet<EntityId>,
): string | null {
  if (item.kind === "piece") {
    if (item.piece.componentId !== null && item.piece.back === null) {
      return names.piece(item.piece.componentId) || "Piece";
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
  if (item.kind === "label") {
    return withPinText(item.full || names.zone(item.zoneId), item, scene);
  }
  if (item.kind === "zone") {
    return withPinText(names.zone(item.zoneId) || "Zone", item, scene);
  }
  if (item.kind === "cell") {
    const zone = names.zone(item.zoneId) || "Zone";
    return withPinText(
      `${zone}, row ${item.cell.row + 1}, column ${item.cell.column + 1}`,
      item,
      scene,
    );
  }
  return null;
}
