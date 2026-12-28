import { apply, viewFor } from "@web-bg/engine";
import type {
  CellAddress,
  ComponentInstance,
  EntityId,
  GameState,
  Move,
  SeatId,
} from "@web-bg/engine";

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Find the first free row-major cell from the supplied zone members. */
function firstEmptyCellFromMembers(
  members: readonly ComponentInstance[],
  zoneId: EntityId,
  excludeComponentId?: EntityId,
): CellAddress {
  const placed = members.filter(
    (component) => component.zoneId === zoneId && component.cell !== null,
  );
  const columnCount = placed.reduce(
    (width, component) => Math.max(width, component.cell!.column + 1),
    1,
  );
  if (!Number.isSafeInteger(columnCount) || columnCount < 1) {
    throw new Error(`Zone "${zoneId}" has an invalid grid width.`);
  }
  const occupied = new Set(
    placed
      .filter((component) => component.id !== excludeComponentId)
      .map((component) => `${component.cell!.row},${component.cell!.column}`),
  );
  for (let index = 0; ; index += 1) {
    const row = Math.floor(index / columnCount);
    const column = index % columnCount;
    if (!occupied.has(`${row},${column}`)) return { row, column };
  }
}

/** Find the first free row-major cell using authoritative game members. */
export function firstEmptyGameCell(
  state: GameState,
  zoneId: EntityId,
  excludeComponentId?: EntityId,
): CellAddress {
  const zones = state.zones.filter((zone) => zone.id === zoneId);
  if (zones.length !== 1) {
    throw new Error(`Zone "${zoneId}" must match exactly one record.`);
  }
  return firstEmptyCellFromMembers(
    state.components.filter(
      (component) => component.zoneId === zoneId && component.cell !== null,
    ),
    zoneId,
    excludeComponentId,
  );
}

/** Generate finite manual moves and validate them through public apply. */
export function manualLegalMoves(
  state: GameState,
  player: SeatId,
  componentId?: EntityId,
  includeHiddenSource = false,
): Move[] {
  const view = viewFor(state, player);
  const sources =
    includeHiddenSource && componentId !== undefined
      ? state.components.filter((component) => component.id === componentId)
      : view.components.filter(
          (component) => componentId === undefined || component.id === componentId,
        );
  const targetMembers = includeHiddenSource ? state.components : view.components;
  const legal: Move[] = [];

  for (const source of sources) {
    for (const zone of view.zones) {
      const definition = state.project.zoneDefinitions.find(
        (candidate) => candidate.id === zone.definitionId,
      );
      const cells: (CellAddress | null)[] = definition?.type === "grid" ? [] : [null];
      if (definition?.type === "grid") {
        const seen = new Set<string>();
        const addCell = (cell: CellAddress): void => {
          const key = `${cell.row},${cell.column}`;
          if (!seen.has(key)) {
            seen.add(key);
            cells.push({ row: cell.row, column: cell.column });
          }
        };
        for (const member of targetMembers) {
          if (member.zoneId === zone.id && member.cell !== null) addCell(member.cell);
        }
        addCell(firstEmptyCellFromMembers(targetMembers, zone.id, source.id));
      }

      for (const [cellIndex, cell] of cells.entries()) {
        const gridSuffix = definition?.type === "grid" ? `:${cellIndex}` : "";
        const candidate: Move = {
          id: `manual:${source.id}:${zone.id}${gridSuffix}`,
          type: "component.move",
          actor: player,
          payload: {
            componentId: source.id,
            toZoneId: zone.id,
            position: null,
            cell: cell === null ? null : { row: cell.row, column: cell.column },
          },
        };
        const result = apply(state, candidate);
        if (result.events[0]?.type === "move.applied") legal.push(cloneJson(candidate));
      }
    }
  }
  return legal;
}

/** Return accepted target zones once, preserving candidate order. */
export function manualLegalZones(
  state: GameState,
  player: SeatId,
  componentId: EntityId,
): EntityId[] {
  const zones: EntityId[] = [];
  for (const move of manualLegalMoves(state, player, componentId)) {
    const zoneId = move.payload.toZoneId;
    if (typeof zoneId === "string" && !zones.includes(zoneId)) zones.push(zoneId);
  }
  return zones;
}
