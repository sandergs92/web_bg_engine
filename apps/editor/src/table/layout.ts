import type {
  ComponentInstance,
  CardFace,
  CellAddress,
  ComponentDefinition,
  ComponentStateLook,
  EntityId,
  GameState,
  Point,
  PlayerView,
  OtherPlace,
  SeatId,
  SheetDefinition,
  ZoneDefinition,
  ZoneInstance,
} from "@web-bg/engine";
import { automaticBackFace, defaultBackFace } from "./draw/defaults.js";
import { backPieceKey, resolvePieceKey } from "./pieceKeys.js";
import { arrange, arrangeCopy } from "./arrange.js";
import type { Member, PiecePile, Placed } from "./arrange.js";
import { bounds, fit, polygonFor, required, sameRectangle } from "./geometry.js";
import type { Box, CellGeometry } from "./geometry.js";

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
  /** A public face-up top of a stack whose lower pieces stay hidden. */
  openTop?: boolean;
  /** Public pile size without adding lower pieces to the scene. */
  pileCount?: number;
  /** A numbered pile in a free-shape map region. */
  mapPile?: boolean;
  /** A single figure in a free-shape map region. */
  mapSingle?: boolean;
  pile?: PiecePile;
  pileTop?: boolean;
  look?: Exclude<ComponentStateLook, "normal">;
  stateName?: string;
  choosable?: boolean;
}
export interface ZonePlayer {
  seatId: SeatId;
  name: string;
  badge: string;
  seatIndex: number;
}
export interface ZoneGhost {
  index: number;
}
export interface ZoneLayout {
  zoneId: EntityId;
  definition: ZoneDefinition;
  box: Box;
  polygon: Point[];
  cells: CellGeometry[];
  pieces: PieceLayout[];
  count: number;
  hidden: boolean;
  tray: boolean;
  /** A copy of another player's zone, labelled with that player. */
  player?: ZonePlayer;
  label?: string;
  ghost?: ZoneGhost;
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

export function visiblePieceIds(state: GameState, layout: TableLayout): Set<EntityId> {
  const result = new Set<EntityId>();
  for (const zone of layout.zones) {
    if (zone.hidden) continue;
    for (const piece of zone.pieces) {
      if (piece.choosable === false) continue;
      for (const key of [piece.key, ...(piece.pile?.members ?? [])]) {
        const id = resolvePieceKey(state, key);
        if (id !== null) result.add(id);
      }
      if (piece.componentId !== null) result.add(piece.componentId);
    }
  }
  return result;
}
interface ComputedZone {
  zone: ZoneInstance;
  definition: ZoneDefinition;
  box: Box;
  polygon: Point[];
  cells: CellGeometry[];
  pieces: Placed[];
  tray: boolean;
  hidden: boolean;
  player?: ZonePlayer;
  label?: string;
  ghost?: ZoneGhost;
}
interface ComputeOverride {
  place: OtherPlace;
  player: ZonePlayer;
  label: string;
  ghost?: ZoneGhost;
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
function publicBack(face: CardFace, state: GameState): CardFace {
  const resolved = defaultBackFace(face, state.project);
  return {
    layoutId: "",
    title: resolved.title,
    text: "",
    image: resolved.image,
    icons: [],
    fields: {},
    ...(resolved.style === undefined ? {} : { style: resolved.style }),
  };
}
export function isBackState(
  component: ComponentInstance,
  definitions: ReadonlyMap<EntityId, ComponentDefinition>,
): boolean {
  return (
    definitions
      .get(component.definitionId)
      ?.states.find((candidate) => candidate.id === component.state)?.side === "back"
  );
}

export function hiddenBack(
  component: ComponentInstance,
  revealed: boolean,
  definitions: ReadonlyMap<EntityId, ComponentDefinition>,
  state: GameState,
): CardFace | null {
  if (revealed) return null;
  const definition = definitions.get(component.definitionId);
  if (definition?.type !== "card") return null;
  const appearance = definition.appearance;
  const back = appearance?.kind === "card" ? appearance.back : automaticBackFace(state.project);
  return publicBack(back, state);
}
function contentBox(
  zones: readonly ComputedZone[],
  sheets: readonly SheetLayout[],
  state: GameState,
  includeTable: boolean,
): Box {
  const shown = zones.filter((zone) => !zone.tray);
  if (includeTable) {
    const table = {
      x: 0,
      y: 0,
      width: state.project.table.width,
      height: state.project.table.height,
    };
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
function transformCopy(zone: ComputedZone, override: ComputeOverride): ComputedZone {
  const { place } = override;
  if (
    zone.definition.type === "row" ||
    zone.definition.type === "pool" ||
    zone.definition.type === "hand"
  ) {
    const ownScale = Math.min(1, ...zone.pieces.map((piece) => piece.scale));
    return {
      ...zone,
      box: { ...place },
      polygon: [
        { x: place.x, y: place.y },
        { x: place.x + place.width, y: place.y },
        { x: place.x + place.width, y: place.y + place.height },
        { x: place.x, y: place.y + place.height },
      ],
      cells: [],
      pieces: arrangeCopy(
        zone.definition,
        place,
        zone.pieces.map((piece) => piece.member),
        ownScale,
      ),
      player: override.player,
      label: override.label,
      ...(override.ghost === undefined ? {} : { ghost: override.ghost }),
    };
  }
  const scale =
    zone.box.width > 0 && zone.box.height > 0
      ? Math.min(place.width / zone.box.width, place.height / zone.box.height)
      : 1;
  const box = {
    x: place.x + (place.width - zone.box.width * scale) / 2,
    y: place.y + (place.height - zone.box.height * scale) / 2,
    width: zone.box.width * scale,
    height: zone.box.height * scale,
  };
  const point = (value: Point): Point => ({
    x: box.x + (value.x - zone.box.x) * scale,
    y: box.y + (value.y - zone.box.y) * scale,
  });
  const boxAt = (value: Box): Box => ({
    x: box.x + (value.x - zone.box.x) * scale,
    y: box.y + (value.y - zone.box.y) * scale,
    width: value.width * scale,
    height: value.height * scale,
  });
  return {
    ...zone,
    box,
    polygon: zone.polygon.map(point),
    cells: zone.cells.map((cell) => ({
      ...cell,
      box: boxAt(cell.box),
      ...(cell.polygon === undefined ? {} : { polygon: cell.polygon.map(point) }),
      ...(cell.bands === undefined
        ? {}
        : {
            bands: cell.bands.map((band) => ({
              ...band,
              polygon: band.polygon.map(point),
            })),
          }),
    })),
    pieces: zone.pieces.map((piece) => ({
      ...piece,
      box: boxAt(piece.box),
      scale: piece.scale * scale,
    })),
    player: override.player,
    label: override.label,
    ...(override.ghost === undefined ? {} : { ghost: override.ghost }),
  };
}

function ghostLabel(index: number): string {
  return (
    ["Next player", "Player after that", "Third player after"][index] ?? `Player ${index + 1} after`
  );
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
  const viewZones = new Map((options.view?.zones ?? []).map((zone) => [zone.id, zone])),
    viewComponents = new Set((options.view?.components ?? []).map((component) => component.id));
  const isVisible = (component: ComponentInstance): boolean =>
    options.view === null ||
    (viewZones.has(component.zoneId) &&
      viewComponents.has(component.id) &&
      !isBackState(component, componentDefinitions));
  function laidOutIds(
    zone: ZoneInstance,
    definition: ZoneDefinition,
  ): { ids: EntityId[]; offset: number } {
    const hidden = options.view !== null && !viewZones.has(zone.id);
    const limit = definition.type === "stack" ? 3 : hidden ? 8 : zone.componentIds.length;
    const offset =
      definition.topVisible === true
        ? Math.max(0, zone.componentIds.length - 1)
        : definition.type === "stack"
          ? Math.max(0, zone.componentIds.length - limit)
          : 0;
    const ids =
      definition.topVisible === true && options.view !== null
        ? zone.componentIds.slice(-1)
        : definition.type === "stack"
          ? zone.componentIds.slice(-limit)
          : zone.componentIds.slice(0, limit);
    return { ids, offset };
  }
  function hostIsLaidOut(host: ComponentInstance): boolean {
    const hostZone = zones.get(host.zoneId);
    const hostDefinition =
      hostZone === undefined ? undefined : definitions.get(hostZone.definitionId);
    return (
      hostZone !== undefined &&
      hostDefinition !== undefined &&
      isVisible(host) &&
      laidOutIds(hostZone, hostDefinition).ids.includes(host.id)
    );
  }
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
      // What lies on a hidden or covered piece would give away its place and size.
      if (!hostIsLaidOut(host) || !include(host.zoneId)) {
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
  function compute(id: EntityId, override?: ComputeOverride, redactHidden = false): ComputedZone {
    const existing = override === undefined && !redactHidden ? computed.get(id) : undefined;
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
      hasBackState = zone.componentIds.some((componentId) => {
        const component = components.get(componentId);
        return component !== undefined && isBackState(component, componentDefinitions);
      }),
      redact =
        options.view !== null &&
        (redactHidden || definition.otherPlaces !== undefined || hasBackState),
      firstId = zone.componentIds[0],
      first = firstId === undefined ? undefined : components.get(firstId),
      firstSize =
        first === undefined
          ? BACK_SIZE
          : (componentDefinitions.get(first.definitionId)?.size ?? BACK_SIZE);
    const { ids, offset } = laidOutIds(zone, definition);
    const members: Member[] = ids.map((componentId, index) => {
      const component = required(
          components.get(componentId),
          `Missing component "${componentId}".`,
        ),
        viewVisible =
          options.view === null || (viewZones.has(id) && viewComponents.has(componentId)),
        revealed =
          viewVisible &&
          !(options.view !== null && isBackState(component, componentDefinitions)),
        definition = componentDefinitions.get(component.definitionId),
        stateDefinition = definition?.states.find((candidate) => candidate.id === component.state);
      return {
        source: component,
        size: revealed || redact ? (definition?.size ?? BACK_SIZE) : firstSize,
        revealed,
        placeKnown: viewVisible,
        key: revealed ? componentId : backPieceKey(id, offset + index),
        cell: viewVisible ? component.cell : null,
        face:
          revealed && !isBackState(component, componentDefinitions) ? "front" : "back",
        back: hiddenBack(component, revealed, componentDefinitions, state),
        look: revealed ? (stateDefinition?.look ?? "normal") : "normal",
        choosable: viewVisible,
        ...(revealed && stateDefinition !== undefined ? { stateName: stateDefinition.name } : {}),
      };
    });
    const arranged = arrange(definition, box, polygon, members, isTray, hidden, redact),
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
    if (override === undefined && !redactHidden) computed.set(id, result);
    computing.delete(id);
    return override === undefined ? result : transformCopy(result, override);
  }
  const otherCopies: ComputedZone[] = [];
  const designGhosts = options.play === false && options.viewer === null;
  if ((options.play && options.viewer !== null) || designGhosts) {
    const orderViewer = options.viewer ?? copySeat;
    const viewerIndex = state.seats.findIndex((seat) => seat.id === orderViewer);
    const start = viewerIndex < 0 ? 0 : viewerIndex;
    const otherSeats = [...state.seats.slice(start + 1), ...state.seats.slice(0, start)];
    const seatNames = options.view?.seats ?? state.seats;
    for (const definition of state.project.zoneDefinitions) {
      const places = definition.otherPlaces;
      if (places === undefined) continue;
      const placeLimit = Math.max(0, (state.project.seatRange?.maximum ?? state.seats.length) - 1);
      for (const [index, seat] of otherSeats
        .slice(0, Math.min(places.length, placeLimit))
        .entries()) {
        const place = places[index];
        if (place === undefined) continue;
        const zone = state.zones.find(
          (candidate) => candidate.definitionId === definition.id && candidate.seatId === seat.id,
        );
        if (zone === undefined) continue;
        if (
          definition.shownInPlay === false ||
          (definition.shownInPlay === "whenNotEmpty" && zone.componentIds.length === 0)
        ) {
          continue;
        }
        if (options.view !== null && !viewZones.has(zone.id)) continue;
        if (definition.host.kind !== "table") {
          const host = components.get(definition.host.componentId);
          if (host === undefined || !hostIsLaidOut(host) || !include(host.zoneId)) continue;
        }
        const seatIndex = state.seats.findIndex((candidate) => candidate.id === seat.id);
        const seatData = seatNames.find((candidate) => candidate.id === seat.id);
        if (seatIndex < 0 || seatData === undefined) continue;
        const player: ZonePlayer = {
          seatId: seat.id,
          name: seatData.displayName,
          badge: String(seatIndex + 1),
          seatIndex,
        };
        otherCopies.push(
          compute(
            zone.id,
            {
              place,
              player,
              label: designGhosts
                ? ghostLabel(index)
                : `${seatData.displayName}'s ${definition.name}`,
              ...(designGhosts ? { ghost: { index } } : {}),
            },
            true,
          ),
        );
      }
    }
  }
  const laidOut = [...ordered.map((zone) => compute(zone.id)), ...otherCopies];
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
        cell: piece.member.placeKnown ? piece.member.cell : null,
        back: piece.member.back,
        top: piece.member.source.id === zone.zone.componentIds.at(-1),
        ...(zone.definition.topVisible === true &&
        piece.member.source.id === zone.zone.componentIds.at(-1)
          ? { openTop: true, pileCount: zone.zone.componentIds.length }
          : {}),
        ...(zone.definition.shape.kind === "polygon" && zone.definition.type === "pool"
          ? piece.pile === undefined
            ? { mapSingle: true }
            : { mapPile: true }
          : {}),
        ...(piece.pile === undefined ? {} : { pile: piece.pile, pileTop: piece.pileTop }),
        ...(piece.member.look === "normal" ? {} : { look: piece.member.look }),
        ...(piece.member.stateName === undefined ? {} : { stateName: piece.member.stateName }),
        choosable: piece.member.choosable,
      })),
      count: zone.zone.componentIds.length,
      hidden: zone.hidden,
      tray: zone.tray,
      ...(zone.player === undefined ? {} : { player: zone.player, label: zone.label }),
      ...(zone.ghost === undefined ? {} : { ghost: zone.ghost }),
    })),
    sheets,
    content: contentBox(laidOut, sheets, state, options.includeTable === true),
  };
}
