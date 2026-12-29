import type {
  ComponentInstance,
  CardFace,
  CellAddress,
  ComponentDefinition,
  EntityId,
  GameState,
  Point,
  PlayerView,
  SeatId,
  SheetDefinition,
  ZoneDefinition,
  ZoneInstance,
} from "@web-bg/engine";
import { automaticBackFace } from "./draw/defaults.js";
import { arrange } from "./arrange.js";
import type { Member, Placed } from "./arrange.js";
import { bounds, fit, polygonFor, required, sameRectangle } from "./geometry.js";
import type { Box } from "./geometry.js";

export type { Box } from "./geometry.js";

export interface PieceLayout {
  key: string;
  componentId: EntityId | null;
  zoneId: EntityId;
  box: Box;
  face: "front" | "back";
  cell: CellAddress | null;
  back: CardFace | null;
  /** The last authoritative member is the top of a pile. */
  top?: boolean;
}
export interface ZoneLayout {
  zoneId: EntityId;
  definition: ZoneDefinition;
  box: Box;
  polygon: Point[];
  cells: { cell: CellAddress; box: Box }[];
  pieces: PieceLayout[];
  count: number;
  hidden: boolean;
  tray: boolean;
}
export interface SheetLayout {
  id: EntityId;
  name: string;
  box: Box;
  rows: SheetDefinition["rows"];
}
export interface TableLayout {
  zones: ZoneLayout[];
  sheets: SheetLayout[];
  content: Box;
}
interface ComputedZone {
  zone: ZoneInstance;
  definition: ZoneDefinition;
  box: Box;
  polygon: Point[];
  cells: { cell: CellAddress; box: Box }[];
  pieces: Placed[];
  tray: boolean;
  hidden: boolean;
}
/** The size of a hidden piece in an empty or unknown pile: a standard card. */
const BACK_SIZE = { width: 63.5, height: 88 };
function zoneIsShown(
  zone: ZoneInstance,
  definition: ZoneDefinition,
  viewer: SeatId | null,
  copySeat: SeatId | null,
  zones: readonly ZoneInstance[],
  definitions: ReadonlyMap<EntityId, ZoneDefinition>,
  play: boolean,
): boolean {
  if (play && definition.shownInPlay === false) return false;
  if (play && definition.shownInPlay === "whenNotEmpty" && zone.componentIds.length === 0) {
    return false;
  }
  if (zone.seatId === null) return true;
  if (viewer === null) return zone.seatId === copySeat;
  if (zone.seatId === viewer) return true;
  if (definition.visibility !== "public") return false;
  const own = zones.find(
    (candidate) => candidate.definitionId === zone.definitionId && candidate.seatId === viewer,
  );
  const ownDefinition = own === undefined ? undefined : definitions.get(own.definitionId);
  return ownDefinition !== undefined && !sameRectangle(definition.shape, ownDefinition.shape);
}
function hiddenBack(
  piece: Placed,
  definitions: ReadonlyMap<EntityId, ComponentDefinition>,
  state: GameState,
): CardFace | null {
  if (piece.member.revealed) return null;
  const definition = definitions.get(piece.member.source.definitionId);
  if (definition?.type !== "card") return null;
  const appearance = definition.appearance;
  return appearance?.kind === "card" ? appearance.back : automaticBackFace(state.project);
}
function contentBox(
  zones: readonly ComputedZone[],
  sheets: readonly SheetLayout[],
  state: GameState,
  includeTable: boolean,
): Box {
  const shown = zones.filter((zone) => !zone.tray);
  if (includeTable) {
    const table = { x: 0, y: 0, width: state.project.table.width, height: state.project.table.height };
    if (shown.length === 0 && sheets.length === 0) return table;
    const boxes = [
      ...shown.map((zone) => zone.box),
      ...shown.flatMap((zone) => zone.pieces.map((piece) => piece.box)),
      ...sheets.map((sheet) => sheet.box),
    ];
    const x = Math.min(table.x, ...boxes.map((box) => box.x));
    const y = Math.min(table.y, ...boxes.map((box) => box.y));
    const right = Math.max(table.x + table.width, ...boxes.map((box) => box.x + box.width));
    const bottom = Math.max(table.y + table.height, ...boxes.map((box) => box.y + box.height));
    return { x, y, width: right - x, height: bottom - y };
  }
  if (shown.length === 0 && sheets.length === 0)
    return { x: 0, y: 0, width: state.project.table.width, height: state.project.table.height };
  const x = Math.min(...shown.map((zone) => zone.box.x), ...sheets.map((sheet) => sheet.box.x)),
    y = Math.min(...shown.map((zone) => zone.box.y - 10), ...sheets.map((sheet) => sheet.box.y)),
    right = Math.max(
      ...shown.map((zone) => zone.box.x + zone.box.width),
      ...sheets.map((sheet) => sheet.box.x + sheet.box.width),
    ),
    bottom = Math.max(
      ...shown.map((zone) => zone.box.y + zone.box.height),
      ...sheets.map((sheet) => sheet.box.y + sheet.box.height),
    );
  return { x, y, width: right - x, height: bottom - y };
}
export function layoutTable(
  state: GameState,
  options: {
    viewer: SeatId | null;
    view: PlayerView | null;
    play: boolean;
    /** Whose per-player copies Design shows; Play keeps its viewer behaviour. */
    seat?: SeatId | null;
    /** Include the whole project table in Design's fitted content. */
    includeTable?: boolean;
  },
): TableLayout {
  const zones = new Map(state.zones.map((zone) => [zone.id, zone])),
    definitions = new Map(
      state.project.zoneDefinitions.map((definition) => [definition.id, definition]),
    );
  const components = new Map(state.components.map((component) => [component.id, component])),
    componentDefinitions = new Map(
      state.project.componentDefinitions.map((definition) => [definition.id, definition]),
    );
  const isBackState = (component: ComponentInstance): boolean =>
    componentDefinitions
      .get(component.definitionId)
      ?.states.find((candidate) => candidate.id === component.state)?.side === "back";
  const viewZones = new Map((options.view?.zones ?? []).map((zone) => [zone.id, zone])),
    viewComponents = new Set((options.view?.components ?? []).map((component) => component.id));
  const isVisible = (component: ComponentInstance): boolean =>
    options.view === null || (viewZones.has(component.zoneId) && viewComponents.has(component.id));
  const firstSeat = state.seats[0]?.id ?? null;
  const copySeat = options.seat === undefined ? firstSeat : options.seat;
  const initiallyShown = new Set(
    state.zones
      .filter((zone) =>
        zoneIsShown(
          zone,
          required(
            definitions.get(zone.definitionId),
            `Missing zone definition "${zone.definitionId}".`,
          ),
          options.viewer,
          copySeat,
          state.zones,
          definitions,
          options.play,
        ),
      )
      .map((zone) => zone.id),
  );
  const shown = new Set<string>(),
    ordered: ZoneInstance[] = [],
    visiting = new Set<string>();
  function include(id: EntityId): boolean {
    if (shown.has(id)) return true;
    if (visiting.has(id)) throw new Error(`Zone host cycle at "${id}".`);
    const zone = required(zones.get(id), `Missing zone "${id}".`),
      definition = required(
        definitions.get(zone.definitionId),
        `Missing zone definition "${zone.definitionId}".`,
      );
    if (!initiallyShown.has(id)) return false;
    visiting.add(id);
    if (definition.host.kind !== "table") {
      const host = required(
        components.get(definition.host.componentId),
        `Missing host component "${definition.host.componentId}".`,
      );
      // What lies on a hidden piece would give away where and how large it is.
      if (!isVisible(host) || !include(host.zoneId)) {
        visiting.delete(id);
        return false;
      }
    }
    visiting.delete(id);
    shown.add(id);
    ordered.push(zone);
    return true;
  }
  for (const zone of state.zones) if (initiallyShown.has(zone.id)) include(zone.id);
  const tray = new Set(
    ordered
      .filter((zone) => {
        const definition = required(
          definitions.get(zone.definitionId),
          `Missing zone definition "${zone.definitionId}".`,
        );
        return (
          options.play &&
          options.viewer !== null &&
          zone.seatId === options.viewer &&
          definition.type === "hand"
        );
      })
      .map((zone) => zone.id),
  );
  const computed = new Map<EntityId, ComputedZone>(),
    computing = new Set<EntityId>();
  function compute(id: EntityId): ComputedZone {
    const existing = computed.get(id);
    if (existing !== undefined) return existing;
    if (computing.has(id)) throw new Error(`Zone host cycle at "${id}".`);
    computing.add(id);
    const zone = required(zones.get(id), `Missing zone "${id}".`),
      definition = required(
        definitions.get(zone.definitionId),
        `Missing zone definition "${zone.definitionId}".`,
      ),
      isTray = tray.has(id);
    let box: Box;
    let hostScaleApplied = 1;
    if (isTray) {
      const local = bounds(definition.shape);
      box = { x: 0, y: 0, width: local.width, height: local.height };
    } else if (definition.host.kind === "table") box = bounds(definition.shape);
    else {
      const host = required(
          components.get(definition.host.componentId),
          `Missing host component "${definition.host.componentId}".`,
        ),
        parent = compute(host.zoneId),
        hostPiece = parent.pieces.find((piece) => piece.member.source.id === host.id),
        hostSize = componentDefinitions.get(host.definitionId)?.size ?? BACK_SIZE;
      const hostBox = hostPiece?.box ?? {
          x: parent.box.x + (parent.box.width - hostSize.width) / 2,
          y: parent.box.y + (parent.box.height - hostSize.height) / 2,
          ...hostSize,
        },
        hostScale = hostPiece?.scale ?? fit(hostSize, parent.box.width, parent.box.height).scale,
        local = bounds(definition.shape);
      hostScaleApplied = hostScale;
      box = {
        x: hostBox.x + local.x * hostScale,
        y: hostBox.y + local.y * hostScale,
        width: local.width * hostScale,
        height: local.height * hostScale,
      };
    }
    const polygon = polygonFor(definition.shape, box, hostScaleApplied),
      hidden = options.view !== null && !viewZones.has(id),
      firstId = zone.componentIds[0],
      first = firstId === undefined ? undefined : components.get(firstId),
      firstSize =
        first === undefined
          ? BACK_SIZE
          : (componentDefinitions.get(first.definitionId)?.size ?? BACK_SIZE);
    const limit = definition.type === "stack" ? 3 : hidden ? 8 : zone.componentIds.length,
      ids =
        definition.type === "stack"
          ? zone.componentIds.slice(-limit)
          : zone.componentIds.slice(0, limit);
    const members: Member[] = ids.map((componentId, index) => {
      const component = required(
          components.get(componentId),
          `Missing component "${componentId}".`,
        ),
        revealed = options.view === null || (viewZones.has(id) && viewComponents.has(componentId));
      return {
        source: component,
        size: revealed
          ? (componentDefinitions.get(component.definitionId)?.size ?? BACK_SIZE)
          : firstSize,
        revealed,
        key: revealed ? componentId : `back:${id}:${index}`,
        cell: revealed ? component.cell : null,
        face: revealed && !isBackState(component) ? "front" : "back",
      };
    });
    const arranged = arrange(definition, box, polygon, members, isTray, hidden),
      result: ComputedZone = {
        zone,
        definition,
        box,
        polygon,
        cells: arranged.cells,
        pieces: arranged.pieces,
        tray: isTray,
        hidden,
      };
    computed.set(id, result);
    computing.delete(id);
    return result;
  }
  const laidOut = ordered.map((zone) => compute(zone.id));
  const sheets = (state.project.sheets ?? [])
    .filter((sheet) => !options.play || sheet.shownInPlay !== false)
    .map((sheet) => ({
      id: sheet.id,
      name: sheet.name,
      box: {
        x: sheet.shape.x,
        y: sheet.shape.y,
        width: sheet.shape.width,
        height: sheet.shape.height,
      },
      rows: sheet.rows,
    }));
  return {
    zones: laidOut.map((zone) => ({
      zoneId: zone.zone.id,
      definition: zone.definition,
      box: zone.box,
      polygon: zone.polygon,
      cells: zone.cells,
      pieces: zone.pieces.map((piece) => ({
        key: piece.member.key,
        componentId: piece.member.revealed ? piece.member.source.id : null,
        zoneId: zone.zone.id,
        box: piece.box,
        face: piece.member.face,
        cell: piece.member.revealed ? piece.member.cell : null,
        back: hiddenBack(piece, componentDefinitions, state),
        top: piece.member.source.id === zone.zone.componentIds.at(-1),
      })),
      count: zone.zone.componentIds.length,
      hidden: zone.hidden,
      tray: zone.tray,
    })),
    sheets,
    content: contentBox(laidOut, sheets, state, options.includeTable === true),
  };
}
