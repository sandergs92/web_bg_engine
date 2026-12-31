import type {
  CellAddress,
  ComponentType,
  GameEvent,
  GameState,
  JsonValue,
  PlayerView,
  SeatId,
} from "@web-bg/engine";
import { cellNameForState } from "../cellNames.js";
import { formatValue } from "../eventSentences.js";
import { shownName, zoneName } from "../playMoves.js";
import { outcomeText } from "./outcome.js";

export interface StoryLine {
  id: string;
  seat: SeatId | null;
  text: string;
  kind: "move" | "result" | "end" | "setup";
  details: string[];
  firstEvent: number;
}

export interface StoryTurn {
  turn: number;
  seat: SeatId | null;
  lines: StoryLine[];
}

interface Group {
  /** Movements that answered a prompt: told as movements, never as the player's own play. */
  answers?: ReadonlySet<number>;
  actor: SeatId | null;
  firstEvent: number;
  events: GameEvent[];
  actionName?: string | undefined;
  moveType?: string | undefined;
  answer: boolean;
  nested?: boolean;
  moveEvent?: number;
  prompt?: GameEvent | undefined;
}

interface TurnSlice {
  turn: number;
  events: GameEvent[];
  fallbackSeat: SeatId | null;
}

interface Movement {
  /** A choice made in a prompt starts a new journey. */
  chosen?: boolean;
  event: GameEvent;
  id: string | null;
  from: string;
  to: string;
  fromCell?: CellAddress | null;
  cell: CellAddress | null;
}

interface NetPiece {
  name: string | null;
  type: ComponentType | "unknown";
  firstEvent: number;
}

interface NetMovement {
  from: string | null;
  to: string | null;
  fromCell?: CellAddress | null;
  cell: CellAddress | null;
  pieces: NetPiece[];
  firstEvent: number;
}

interface DirectMovement {
  event: GameEvent;
  id: string | null;
}

const ignoredEventTypes = new Set([
  "window.opened",
  "window.closed",
  "effect.queued",
  "effect.resolved",
  "phase.requested",
  "phase.exited",
  "phase.entered",
  "standingRule.checked",
  "modifier.started",
  "modifier.ended",
  "score.changed",
  "zone.shuffled",
  "move.rejected",
  "move.cancelled",
  "move.replaced",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textField(event: GameEvent, field: string): string | undefined {
  const value = event.payload[field];
  return typeof value === "string" ? value : undefined;
}

function cellField(event: GameEvent): CellAddress | null {
  const value = event.payload.cell;
  if (!isRecord(value)) return null;
  if (typeof value.row !== "number" || typeof value.column !== "number") return null;
  return { row: value.row, column: value.column };
}

function seatName(state: GameState, seat: SeatId | null): string {
  if (seat === null) return "Player";
  return state.seats.find((candidate) => candidate.id === seat)?.displayName ?? "Player";
}

function zoneInstance(state: GameState, id: string) {
  return state.zones.find((candidate) => candidate.id === id);
}

function zoneDefinition(state: GameState, id: string) {
  const instance = zoneInstance(state, id);
  return state.project.zoneDefinitions.find((candidate) => candidate.id === instance?.definitionId);
}

function isHelperZone(state: GameState, id: string): boolean {
  return zoneDefinition(state, id)?.shownInPlay === false;
}

function zoneLabel(state: GameState, id: string): string | undefined {
  if (isHelperZone(state, id)) return undefined;
  const definition = zoneDefinition(state, id);
  const name = definition?.name ?? zoneName(state, id);
  if (name === undefined || name.length === 0) return "a place";
  const instance = zoneInstance(state, id);
  if (instance?.seatId != null) {
    const lowerName = name.charAt(0).toLowerCase() + name.slice(1);
    return `${seatName(state, instance.seatId)}'s ${lowerName}`;
  }
  return name;
}

function zonePhrase(state: GameState, id: string): string | undefined {
  return zoneLabel(state, id);
}

function placePhrase(
  state: GameState,
  id: string,
  cell: CellAddress | null | undefined,
): string | undefined {
  const phrase = zonePhrase(state, id);
  const definition = zoneDefinition(state, id);
  if (cell != null && definition?.cellNames !== undefined) {
    return cellNameForState(state, id, cell);
  }
  return phrase;
}

function componentDefinition(state: GameState, id: string) {
  const instance = state.components.find((candidate) => candidate.id === id);
  return state.project.componentDefinitions.find(
    (candidate) => candidate.id === instance?.definitionId,
  );
}

function frontVisible(state: GameState, view: PlayerView | null, id: string | null): boolean {
  if (view === null) return id !== null;
  if (id === null) return false;
  const component = state.components.find((candidate) => candidate.id === id);
  if (component === undefined || !view.components.some((candidate) => candidate.id === id)) {
    return false;
  }
  const definition = state.project.componentDefinitions.find(
    (candidate) => candidate.id === component.definitionId,
  );
  return definition?.states.find((candidate) => candidate.id === component.state)?.side !== "back";
}

function componentType(
  state: GameState,
  id: string | null,
  view: PlayerView | null,
): ComponentType | "unknown" {
  if (id !== null) {
    // A non-null ID in a redacted event is evidence that the viewer saw the
    // piece when the event was emitted, even if it is hidden now.
    return componentDefinition(state, id)?.type ?? "unknown";
  }
  if (view === null) {
    const types = new Set(state.project.componentDefinitions.map((definition) => definition.type));
    return types.size === 1 ? [...types][0]! : "unknown";
  }
  const types = new Set<ComponentType>();
  for (const component of view.components) {
    if (!frontVisible(state, view, component.id)) continue;
    const definition = state.project.componentDefinitions.find(
      (candidate) => candidate.id === component.definitionId,
    );
    if (definition !== undefined) types.add(definition.type);
  }
  return types.size === 1 ? [...types][0]! : "unknown";
}

function componentName(state: GameState, id: string | null): string | null {
  if (id === null) return null;
  const name = shownName(state, id);
  return name === undefined || name.length === 0 ? null : name;
}

const internalIdCache = new WeakMap<GameState, string[]>();

function internalIds(state: GameState): string[] {
  const cached = internalIdCache.get(state);
  if (cached !== undefined) return cached;
  const ids = new Set<string>();
  for (const component of state.components) ids.add(component.id);
  for (const definition of state.project.componentDefinitions) ids.add(definition.id);
  for (const zone of state.zones) ids.add(zone.id);
  for (const definition of state.project.zoneDefinitions) ids.add(definition.id);
  for (const seat of state.seats) ids.add(seat.id);
  for (const layout of state.project.layouts) ids.add(layout.id);
  for (const action of state.project.coreActions) ids.add(action.id);
  for (const effect of state.project.effectTemplates) ids.add(effect.id);
  for (const phase of state.project.phases) ids.add(phase.id);
  for (const derived of state.project.derivedValues) ids.add(derived.id);
  for (const attribute of state.project.attributes) ids.add(attribute.id);
  for (const attribute of state.project.seatAttributes ?? []) ids.add(attribute.id);
  for (const rule of state.project.standingRules) ids.add(rule.id);
  const result = [...ids].filter((id) => id.length > 0).sort((a, b) => b.length - a.length);
  internalIdCache.set(state, result);
  return result;
}

function safeText(state: GameState, text: string, view: PlayerView | null): string {
  let result = text;
  for (const id of internalIds(state)) {
    if (!result.includes(id)) continue;
    const component = state.components.find((candidate) => candidate.id === id);
    const definition = state.project.componentDefinitions.find(
      (candidate) => candidate.id === component?.definitionId || candidate.id === id,
    );
    const namedEntity =
      component !== undefined ||
      definition !== undefined ||
      state.seats.some((seat) => seat.id === id) ||
      state.zones.some((zone) => zone.id === id) ||
      state.project.zoneDefinitions.some((zone) => zone.id === id);
    if (/^[A-Za-z0-9_]+$/.test(id) && !namedEntity && text.trim() !== id) continue;
    let replacement = "something";
    if (component !== undefined || definition !== undefined) {
      const type = componentType(state, null, view);
      const visible =
        view === null ||
        (component !== undefined
          ? view.components.some((candidate) => candidate.id === component.id)
          : view.components.some((candidate) => candidate.definitionId === definition?.id));
      if (visible) {
        replacement = component
          ? (componentName(state, component.id) ?? "a piece")
          : (componentName(state, definition!.id) ?? "a piece");
      } else {
        replacement = type === "card" ? "a card" : "a piece";
      }
    } else if (state.seats.some((seat) => seat.id === id)) {
      replacement = seatName(state, id);
    } else if (state.zones.some((zone) => zone.id === id)) {
      const visible = view === null || view.zones.some((zone) => zone.id === id);
      replacement = visible ? (zoneLabel(state, id) ?? "a place") : "a place";
    } else if (state.project.zoneDefinitions.some((definition) => definition.id === id)) {
      const definition = state.project.zoneDefinitions.find((candidate) => candidate.id === id);
      replacement = view === null ? (definition?.name ?? "a place") : "a place";
    }
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`(?<![A-Za-z0-9_:-])${escaped}(?![A-Za-z0-9_:-])`, "g");
    result = result.replace(pattern, replacement);
  }
  return result.replace(/\b[A-Za-z0-9_-]+(?:::[A-Za-z0-9_-]+|:[A-Za-z0-9_-]+)+\b/g, "something");
}

function scalarText(
  state: GameState,
  value: JsonValue,
  view: PlayerView | null,
  key = "",
): string | undefined {
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    return undefined;
  }
  const text = formatValue(state, value, view === null ? {} : { visible: view }, key);
  if (text.length === 0 || text === "unknown") return undefined;
  if (typeof value !== "string") return text;
  const safe = safeText(state, text, view);
  return safe.length > 0 ? safe : undefined;
}

function attributeDefinition(state: GameState, id: string | undefined) {
  if (id === undefined) return undefined;
  const attributes = [
    ...state.seats.flatMap((seat) => seat.attributes),
    ...(state.project.seatAttributes ?? []),
    ...state.project.attributes,
    ...state.attributes,
  ];
  return attributes.find(
    (attribute) =>
      attribute.id === id || ("definitionId" in attribute && attribute.definitionId === id),
  );
}

function derivedDefinition(state: GameState, id: string | undefined) {
  if (id === undefined) return undefined;
  return state.project.derivedValues.find((definition) => definition.id === id);
}

function actionName(
  state: GameState,
  id: string | undefined,
  view: PlayerView | null,
): string | undefined {
  if (id === undefined) return undefined;
  const name = state.project.coreActions.find((action) => action.id === id)?.name;
  if (name === undefined || name.length === 0 || safeText(state, name, view) !== name) {
    return undefined;
  }
  return name;
}

function friendlyMoveType(type: string | undefined): string | undefined {
  if (type === undefined) return undefined;
  if (type === "turn.yield") return "Yield";
  if (type === "attack.done") return "Attack";
  if (type === "decision.decline") return "Skip";
  if (type === "component.move") return "Move";
  const last = type.split(".").at(-1) ?? type;
  const words = last
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .trim()
    .toLowerCase();
  return words.length === 0 ? "Move" : words[0]!.toUpperCase() + words.slice(1);
}

function isActionStart(event: GameEvent): boolean {
  return (
    event.type === "move.applied" ||
    event.type === "action.taken" ||
    event.type === "decision.answered"
  );
}

function splitTurns(events: readonly GameEvent[]): {
  setup: GameEvent[];
  turns: TurnSlice[];
} {
  const setup: GameEvent[] = [];
  const turns: TurnSlice[] = [];
  let current: GameEvent[] = [];
  let turn = 1;
  let fallbackSeat: SeatId | null = null;
  let inGame = false;
  let previous: TurnSlice | null = null;
  for (const event of events) {
    if (event.type === "phase.entered" && event.payload.kind === "turn" && !inGame) {
      setup.push(...current);
      current = [];
      inGame = true;
      continue;
    }
    if (event.type === "turn.changed") {
      if (inGame) {
        const slice: TurnSlice = { turn, events: current, fallbackSeat };
        turns.push(slice);
        previous = slice;
      } else setup.push(...current);
      const next = event.payload.turn;
      turn = typeof next === "number" ? next : turn + 1;
      current = [];
      inGame = true;
      fallbackSeat = null;
      continue;
    }
    if (
      event.type === "derived.changed" &&
      event.cause.moveId !== null &&
      previous !== null &&
      !current.some(
        (candidate) =>
          candidate.type === "move.applied" && candidate.cause.moveId === event.cause.moveId,
      ) &&
      previous.events.some(
        (candidate) =>
          candidate.type === "move.applied" && candidate.cause.moveId === event.cause.moveId,
      )
    ) {
      previous.events.push(event);
      continue;
    }
    if (!inGame && isActionStart(event)) {
      setup.push(...current);
      current = [];
      inGame = true;
      turn = 1;
    }
    current.push(event);
    if (event.actor !== null && fallbackSeat === null) fallbackSeat = event.actor;
  }
  if (inGame) turns.push({ turn, events: current, fallbackSeat });
  else setup.push(...current);
  const first = turns[0];
  if (first !== undefined) {
    const actionIndex = first.events.findIndex((event) => isActionStart(event));
    const leading = actionIndex < 0 ? first.events : first.events.slice(0, actionIndex);
    const initial = leading.filter((event) => !ignoredEventTypes.has(event.type));
    const initialSequences = new Set(initial.map((event) => event.sequence));
    setup.push(...initial);
    first.events = first.events.filter((event) => !initialSequences.has(event.sequence));
  }
  return { setup, turns };
}

function promptMap(events: readonly GameEvent[]): Map<string, GameEvent> {
  const result = new Map<string, GameEvent>();
  for (const event of events) {
    if (event.type !== "decision.prompted") continue;
    const id = textField(event, "decisionId");
    if (id !== undefined) result.set(id, event);
  }
  return result;
}

function isOuterMove(event: GameEvent): boolean {
  return (
    event.type === "move.applied" &&
    event.cause.moveId !== null &&
    event.cause.parentSequence === null
  );
}

function groupsForTurn(
  state: GameState,
  slice: TurnSlice,
  prompts: ReadonlyMap<string, GameEvent>,
  view: PlayerView | null,
): Group[] {
  const groups: Group[] = [];
  let outer: Group | null = null;
  let answer: Group | null = null;
  let loose: Group | null = null;
  const ensureLoose = (): Group => {
    if (loose === null) {
      loose = {
        actor: null,
        firstEvent: slice.events[0]?.sequence ?? 0,
        events: [],
        answer: false,
      };
      groups.push(loose);
    }
    return loose;
  };
  for (const event of slice.events) {
    if (event.type === "decision.prompted") {
      answer = null;
      continue;
    }
    if (isOuterMove(event)) {
      outer = {
        actor: event.actor,
        firstEvent: event.sequence,
        events: [event],
        moveType: textField(event, "moveType"),
        answer: false,
      };
      const rule = event.cause.rule;
      if (rule?.kind === "coreAction") outer.actionName = actionName(state, rule.id, view);
      answer = null;
      loose = null;
      groups.push(outer);
      continue;
    }
    if (event.type === "action.taken") {
      let current: Group | null = outer;
      if (current === null || current.events[0]?.cause.moveId !== event.cause.moveId) {
        current = {
          actor: event.actor,
          firstEvent: event.sequence,
          events: [],
          answer: false,
        };
        outer = current;
        groups.push(current);
      }
      current.actionName = actionName(state, textField(event, "actionId"), view);
      current.events.push(event);
      answer = null;
      continue;
    }
    if (event.type === "decision.answered") {
      const decisionId = textField(event, "decisionId") ?? "";
      const seat = textField(event, "seatId") ?? event.actor;
      const newAnswer: Group = {
        actor: seat,
        firstEvent: event.sequence,
        events: [event],
        moveType: textField(event, "moveType"),
        answer: true,
        nested: outer !== null,
        moveEvent: outer?.firstEvent ?? event.sequence,
        prompt: prompts.get(decisionId),
      };
      answer = newAnswer;
      groups.push(newAnswer);
      continue;
    }
    if (ignoredEventTypes.has(event.type) || event.type === "turn.changed") continue;
    if (event.type === "derived.changed" && outer !== null) {
      answer = null;
      outer.events.push(event);
      continue;
    }
    const target = answer ?? outer ?? ensureLoose();
    target.events.push(event);
  }
  return groups.filter((group) => group.events.length > 0);
}

function movementFromEvent(event: GameEvent, fromCell: CellAddress | null = null): Movement | null {
  if (event.type !== "component.moved") return null;
  const from = textField(event, "fromZoneId");
  const to = textField(event, "toZoneId");
  if (from === undefined || to === undefined) return null;
  const id = textField(event, "componentId") ?? null;
  return { event, id, from, to, fromCell, cell: cellField(event) };
}

function sourceCell(events: readonly GameEvent[], event: GameEvent): CellAddress | null {
  const componentId = textField(event, "componentId");
  const from = textField(event, "fromZoneId");
  if (componentId === undefined || from === undefined) return null;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const candidate = events[index]!;
    if (candidate.sequence >= event.sequence) continue;
    if (candidate.type !== "component.moved") continue;
    if (textField(candidate, "componentId") !== componentId) continue;
    // Only the last known move counts; an older one may name a cell it has left since.
    return textField(candidate, "toZoneId") === from ? cellField(candidate) : null;
  }
  return null;
}

function isAnswer(group: Group, event: GameEvent): boolean {
  if (group.answers !== undefined) return group.answers.has(event.sequence);
  return group.answer && firstMovement(group.events).includes(event.sequence);
}

function directMovements(group: Group): DirectMovement[] {
  const result: DirectMovement[] = [];
  const applied = new Set(
    group.events
      .filter((event) => event.type === "move.applied")
      .map((event) => event.cause.moveId)
      .filter((id): id is string => id !== null),
  );
  for (const event of group.events) {
    if (event.type !== "component.moved" || isAnswer(group, event)) continue;
    const direct =
      event.cause.effectId == null &&
      event.cause.moveId !== null &&
      applied.has(event.cause.moveId);
    if (direct) {
      const movement = movementFromEvent(event);
      if (movement !== null) result.push({ event, id: movement.id });
    }
  }
  return result;
}

function compressPath(
  state: GameState,
  path: readonly string[],
): {
  from: string | null;
  to: string | null;
} | null {
  if (path.length === 0) return null;
  const shown = path.filter((zone) => !isHelperZone(state, zone));
  if (shown.length === 0) return null;
  if (shown.length === 1) {
    const firstHelper = isHelperZone(state, path[0]!);
    const lastHelper = isHelperZone(state, path[path.length - 1]!);
    if (firstHelper && lastHelper) return null;
    if (firstHelper) return { from: null, to: shown[0]! };
    if (lastHelper) return { from: shown[0]!, to: null };
    return null;
  }
  return { from: shown[0]!, to: shown[shown.length - 1]! };
}

function routeText(state: GameState, movement: NetMovement): string {
  const from =
    movement.from === null ? undefined : placePhrase(state, movement.from, movement.fromCell);
  const to = movement.to === null ? undefined : placePhrase(state, movement.to, movement.cell);
  if (from !== undefined && to !== undefined) return ` from ${from} to ${to}`;
  if (from !== undefined) return ` from ${from}`;
  if (to !== undefined) return ` to ${to}`;
  return "";
}

/** From one cell to another of the same board. */
function crossesBoard(movement: NetMovement): boolean {
  const { from, to, fromCell, cell } = movement;
  if (from === null || from !== to || fromCell == null || cell === null) return false;
  return fromCell.row !== cell.row || fromCell.column !== cell.column;
}

function arrowText(state: GameState, movement: NetMovement): string {
  if (crossesBoard(movement)) {
    const start = cellNameForState(state, movement.from!, movement.fromCell!);
    return `${start} → ${cellNameForState(state, movement.to!, movement.cell!)}`;
  }
  const from =
    movement.from === null
      ? ""
      : (placePhrase(state, movement.from, movement.fromCell) ?? "a place");
  const to =
    movement.to === null ? "" : (placePhrase(state, movement.to, movement.cell) ?? "a place");
  if (from.length === 0 && to.length === 0) return "→";
  if (from.length === 0) return `→ ${to}`;
  if (to.length === 0) return `${from} →`;
  return `${from} → ${to}`;
}

function namesSentence(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "a piece";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function typeWord(type: ComponentType | "unknown", count: number): string {
  if (type === "card") return count === 1 ? "card" : "cards";
  if (type === "token") return count === 1 ? "token" : "tokens";
  if (type === "die") return count === 1 ? "die" : "dice";
  return count === 1 ? "piece" : "pieces";
}

function movementSentence(state: GameState, movement: NetMovement): string {
  const pieces = movement.pieces;
  const count = pieces.length;
  const named = pieces.every((piece) => piece.name !== null);
  let subject: string;
  if (count <= 3 && named) {
    subject = namesSentence(pieces.map((piece) => piece.name!));
  } else {
    const types = new Set(pieces.map((piece) => piece.type));
    const type = types.size === 1 ? pieces[0]!.type : "unknown";
    subject = `${count} ${typeWord(type, count)}`;
  }
  return `${subject}: ${arrowText(state, movement)}`;
}

function groupMovements(state: GameState, movements: readonly NetMovement[]): NetMovement[] {
  const groups = new Map<string, NetMovement>();
  for (const movement of movements) {
    // The text as part of the key keeps pieces apart that go to different named cells.
    const key = JSON.stringify([movement.from, movement.to, arrowText(state, movement)]);
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, { ...movement, pieces: [...movement.pieces] });
      continue;
    }
    existing.pieces.push(...movement.pieces);
    existing.firstEvent = Math.min(existing.firstEvent, movement.firstEvent);
  }
  return [...groups.values()];
}

interface FlowPiece {
  id: string | null;
  name: string | null;
  type: ComponentType | "unknown";
  origin: string | null;
  zone: string;
  fromCell: CellAddress | null;
  cell: CellAddress | null;
  firstEvent: number;
  active: boolean;
}

function shownZoneHidden(state: GameState, view: PlayerView | null, zoneId: string): boolean {
  if (isHelperZone(state, zoneId) || view === null) return false;
  return !view.zones.some((zone) => zone.id === zoneId);
}

function netMovements(
  state: GameState,
  movements: readonly Movement[],
  view: PlayerView | null,
): NetMovement[] {
  const completed: NetMovement[] = [];
  const activeNamed = new Map<string, FlowPiece>();
  const queues = new Map<string, FlowPiece[]>();
  const pieces = new Set<FlowPiece>();

  const removeFromQueues = (piece: FlowPiece): void => {
    for (const [zone, queue] of queues) {
      queues.set(
        zone,
        queue.filter((candidate) => candidate !== piece),
      );
    }
  };

  const makePiece = (
    id: string | null,
    from: string,
    sequence: number,
    fromCell: CellAddress | null,
  ): FlowPiece => {
    const piece: FlowPiece = {
      id,
      name: componentName(state, id),
      type: componentType(state, id, view),
      origin: isHelperZone(state, from) ? null : from,
      zone: from,
      fromCell,
      cell: fromCell,
      firstEvent: sequence,
      active: true,
    };
    pieces.add(piece);
    return piece;
  };

  const finish = (piece: FlowPiece): void => {
    if (!piece.active) return;
    piece.active = false;
    removeFromQueues(piece);
    const from = piece.origin;
    const to = isHelperZone(state, piece.zone) ? null : piece.zone;
    if (to === null) return;
    const net: NetMovement = {
      from,
      to,
      fromCell: piece.fromCell,
      cell: piece.cell,
      pieces: [
        {
          name: piece.name,
          type: piece.type,
          firstEvent: piece.firstEvent,
        },
      ],
      firstEvent: piece.firstEvent,
    };
    if (from === to && from !== null && !crossesBoard(net)) return;
    completed.push(net);
  };

  const enqueue = (piece: FlowPiece, zone: string): void => {
    removeFromQueues(piece);
    const queue = queues.get(zone) ?? [];
    queue.push(piece);
    queues.set(zone, queue);
  };

  const take = (zone: string, piece: FlowPiece): FlowPiece | null => {
    const queue = queues.get(zone) ?? [];
    let index = -1;
    if (piece.id !== null) {
      index = queue.findIndex((candidate) => candidate.id === piece.id);
    } else if (queue.length > 0) {
      index = 0;
    }
    if (index < 0) return null;
    return queue.splice(index, 1)[0] ?? null;
  };

  const process = (initial: FlowPiece, movement: Movement): void => {
    const event = movement.event;
    let piece = initial;
    // A named piece knows where it came from; only nameless ones take from the queue.
    const followed = piece.id !== null && piece.active && piece.firstEvent !== event.sequence;
    if (piece.zone !== movement.from || !piece.active || movement.chosen === true) {
      finish(piece);
      const replacement = makePiece(
        piece.id,
        movement.from,
        event.sequence,
        movement.fromCell ?? null,
      );
      replacement.name = piece.name;
      replacement.type = piece.type;
      piece = replacement;
      if (piece.id !== null) activeNamed.set(piece.id, piece);
    }
    if (followed && piece === initial) {
      removeFromQueues(piece);
    } else if (
      isHelperZone(state, movement.from) ||
      (piece.id === null && !shownZoneHidden(state, view, movement.from))
    ) {
      const taken = take(movement.from, piece);
      if (taken !== null) {
        piece.origin = taken.origin;
        piece.fromCell = taken.fromCell;
        piece.cell = taken.cell;
        if (piece.id === null) {
          piece.name = null;
          if (piece.type === "unknown") piece.type = taken.type;
        }
        piece.firstEvent = Math.min(piece.firstEvent, taken.firstEvent);
      } else if (isHelperZone(state, movement.from)) {
        piece.origin = null;
      }
    }
    piece.zone = movement.to;
    piece.cell = movement.cell;
    if (shownZoneHidden(state, view, movement.to)) {
      removeFromQueues(piece);
      finish(piece);
      return;
    }
    enqueue(piece, movement.to);
  };

  const ordered = [...movements].sort((a, b) => a.event.sequence - b.event.sequence);
  for (const movement of ordered) {
    let piece = movement.id === null ? undefined : activeNamed.get(movement.id);
    if (piece === undefined) {
      piece = makePiece(
        movement.id,
        movement.from,
        movement.event.sequence,
        movement.fromCell ?? null,
      );
      if (movement.id !== null) activeNamed.set(movement.id, piece);
    }
    process(piece, movement);
  }
  for (const piece of pieces) finish(piece);
  return groupMovements(state, completed).sort((a, b) => a.firstEvent - b.firstEvent);
}

function articleFor(name: string, type: ComponentType | "unknown"): string {
  if (/^(a|an|the)\s/i.test(name)) return name;
  return type === "card" ? `the ${name}` : name;
}

function moveEvent(group: Group): number {
  return group.moveEvent ?? group.firstEvent;
}

/** A player's own move and where the piece went on from there, up to a pile that hides it. */
function directChain(
  state: GameState,
  direct: DirectMovement,
  movements: readonly Movement[],
  view: PlayerView | null,
): Movement[] {
  const chain: Movement[] = [];
  for (const movement of movements) {
    const sequence = movement.event.sequence;
    if (sequence < direct.event.sequence) continue;
    if (direct.id === null ? sequence !== direct.event.sequence : movement.id !== direct.id) {
      continue;
    }
    if (movement.chosen === true) break;
    chain.push(movement);
    if (direct.id === null || shownZoneHidden(state, view, movement.to)) break;
  }
  return chain;
}

/** A piece put on a board, or moved from one of its cells to another. */
function boardText(
  state: GameState,
  player: string,
  name: string,
  first: Movement,
  last: Movement,
  cell: CellAddress | null,
): string {
  const end = last.cell ?? cell;
  if (end === null)
    return `${player} placed ${name} on ${zonePhrase(state, last.to) ?? "a place"}.`;
  const target = cellNameForState(state, last.to, end);
  if (first.from !== last.to || first.fromCell == null) {
    return `${player} placed ${name} on ${target}.`;
  }
  const start = cellNameForState(state, first.from, first.fromCell);
  if (start === target) return `${player} moved ${name} back to ${target}.`;
  return `${player} moved ${name} from ${start} to ${target}.`;
}

function directLine(
  state: GameState,
  group: Group,
  direct: DirectMovement,
  chain: readonly Movement[],
  view: PlayerView | null,
  start: boolean,
): StoryLine | null {
  const event = direct.event;
  const id = direct.id;
  const first = chain[0] ?? movementFromEvent(event);
  const last = chain[chain.length - 1] ?? first;
  if (first == null || last == null) return null;
  const name = componentName(state, id) ?? "a piece";
  const type = componentType(state, id, view);
  const player = seatName(state, group.actor);
  const originDefinition = zoneDefinition(state, first.from);
  const targetDefinition = zoneDefinition(state, last.to);
  let text: string;
  if (originDefinition?.type === "hand") {
    text = `${player} played ${articleFor(name, type)}.`;
  } else if (targetDefinition?.type === "grid") {
    const cell = cellField(event);
    text = boardText(state, player, name, first, last, cell);
  } else {
    const path = [first.from, ...chain.map((movement) => movement.to)];
    const endpoints = compressPath(state, path);
    const route =
      endpoints === null
        ? ""
        : routeText(state, {
            from: endpoints.from,
            to: endpoints.to,
            cell: null,
            pieces: [],
            firstEvent: 0,
          });
    text =
      route.length > 0
        ? `${player} moved ${name}${route}.`
        : `${player}: ${group.actionName ?? "Move"}.`;
  }
  return {
    id:
      start && !group.nested
        ? `move-${moveEvent(group)}-start-${event.sequence}`
        : `move-${moveEvent(group)}-detail-${event.sequence}`,
    seat: group.actor,
    text,
    kind: "move",
    details: group.actionName === undefined ? [] : [group.actionName],
    firstEvent: group.firstEvent,
  };
}

interface ValueItem {
  identity: string;
  name: string;
  text: string;
  seat: SeatId | null;
  firstEvent: number;
}

interface LatestValue {
  event: GameEvent;
  firstEvent: number;
  previous: JsonValue | undefined;
  hasPrevious: boolean;
  seat: SeatId | null;
  id: string;
  value: JsonValue;
}

function sameValue(first: JsonValue | undefined, second: JsonValue): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

interface AttributeEntry {
  seat: SeatId;
  id: string;
  value: JsonValue;
}

function seatOf(value: unknown): SeatId | null {
  if (!isRecord(value) || value.kind !== "seat" || typeof value.seatId !== "string") {
    return null;
  }
  return value.seatId;
}

function attributeEntries(event: GameEvent): AttributeEntry[] {
  if (event.type === "attribute.changed") {
    const seat = seatOf(event.payload.holder);
    const id = textField(event, "attributeId") ?? textField(event, "definitionId");
    const value = event.payload.value;
    return seat === null || id === undefined || value === undefined ? [] : [{ seat, id, value }];
  }
  if (event.type !== "attribute.transferred") return [];
  const definitionId = textField(event, "definitionId");
  const from = seatOf(event.payload.fromHolder);
  const to = seatOf(event.payload.toHolder);
  const fromId = textField(event, "fromAttributeId") ?? definitionId;
  const toId = textField(event, "toAttributeId") ?? definitionId;
  const fromValue = event.payload.fromValue;
  const toValue = event.payload.toValue;
  const result: AttributeEntry[] = [];
  if (from !== null && fromId !== undefined && fromValue !== undefined) {
    result.push({ seat: from, id: fromId, value: fromValue });
  }
  if (to !== null && toId !== undefined && toValue !== undefined) {
    result.push({ seat: to, id: toId, value: toValue });
  }
  return result;
}

function attributeValues(
  state: GameState,
  group: Group,
  allEvents: readonly GameEvent[],
  view: PlayerView | null,
): ValueItem[] {
  const sequences = new Set(group.events.map((event) => event.sequence));
  const lastSequence = Math.max(0, ...group.events.map((event) => event.sequence));
  const latest = new Map<string, LatestValue>();
  const previous = new Map<string, JsonValue>();
  for (const event of allEvents) {
    if (event.sequence > lastSequence) break;
    if (event.type !== "attribute.changed" && event.type !== "attribute.transferred") continue;
    for (const entry of attributeEntries(event)) {
      const definition = attributeDefinition(state, entry.id);
      if (definition !== undefined && "audience" in definition && definition.audience === "helper") {
        continue;
      }
      const key = `${entry.seat}:${definition?.id ?? entry.id}`;
      if (sequences.has(event.sequence)) {
        const old = latest.get(key);
        latest.set(key, {
          event,
          firstEvent: old?.firstEvent ?? event.sequence,
          previous: old === undefined ? previous.get(key) : old.previous,
          hasPrevious: old === undefined ? previous.has(key) : old.hasPrevious,
          seat: entry.seat,
          id: entry.id,
          value: entry.value,
        });
      }
      previous.set(key, entry.value);
    }
  }
  const result: ValueItem[] = [];
  for (const entry of latest.values()) {
    const definition = attributeDefinition(state, entry.id);
    if (entry.hasPrevious && sameValue(entry.previous, entry.value)) continue;
    const valueText = scalarText(state, entry.value, view, entry.id);
    if (valueText === undefined) continue;
    const name = definition?.name ?? "Value";
    result.push({
      identity: `attribute:${definition?.id ?? entry.id}`,
      name,
      text: `${name} ${valueText}`,
      seat: entry.seat,
      firstEvent: entry.firstEvent,
    });
  }
  return result;
}

function derivedBaseline(state: GameState, view: PlayerView | null): Map<string, JsonValue> {
  const result = new Map<string, JsonValue>();
  if (view === null) return result;
  for (const [key, value] of Object.entries(view.derivedValues ?? {})) {
    result.set(key, value);
  }
  return result;
}

function derivedKey(id: string, seat: string | null): string {
  return `${id}::${seat ?? ""}`;
}

function derivedValues(
  state: GameState,
  group: Group,
  allEvents: readonly GameEvent[],
  view: PlayerView | null,
): ValueItem[] {
  const sequences = new Set(group.events.map((event) => event.sequence));
  const lastSequence = Math.max(0, ...group.events.map((event) => event.sequence));
  const latest = new Map<string, LatestValue>();
  const previous = new Map<string, JsonValue>();
  for (const event of allEvents) {
    if (event.sequence > lastSequence) break;
    if (event.type !== "derived.changed") continue;
    const id = textField(event, "derivedValueId");
    if (id === undefined) continue;
    const seat = textField(event, "seatId") ?? null;
    const key = derivedKey(id, seat);
    const value = event.payload.value;
    if (value === undefined) continue;
    if (sequences.has(event.sequence)) {
      const old = latest.get(key);
      latest.set(key, {
        event,
        firstEvent: old?.firstEvent ?? event.sequence,
        previous: old === undefined ? previous.get(key) : old.previous,
        hasPrevious: old === undefined ? previous.has(key) : old.hasPrevious,
        seat,
        id,
        value,
      });
    }
    previous.set(key, value);
  }
  const baseline = derivedBaseline(state, view);
  const result: ValueItem[] = [];
  for (const entry of latest.values()) {
    const event = entry.event;
    const id = textField(event, "derivedValueId")!;
    const definition = derivedDefinition(state, id);
    if (definition === undefined || definition.audience === "helper") continue;
    const value = event.payload.value;
    if (value === undefined || (entry.hasPrevious && sameValue(entry.previous, value))) continue;
    const valueText = scalarText(state, value, view, id);
    if (valueText === undefined) continue;
    const seat = textField(event, "seatId") ?? null;
    const outOf = definition.pins?.find((pin) => pin.outOf !== undefined)?.outOf;
    let suffix = "";
    if (outOf !== undefined) {
      const key = derivedKey(outOf, seat);
      let outOfValue = baseline.get(key);
      for (const candidate of allEvents) {
        if (candidate.sequence > event.sequence) break;
        if (candidate.type !== "derived.changed") continue;
        if (textField(candidate, "derivedValueId") !== outOf) continue;
        if ((textField(candidate, "seatId") ?? null) !== seat) continue;
        outOfValue = candidate.payload.value;
      }
      const outOfText =
        outOfValue === undefined ? undefined : scalarText(state, outOfValue, view, outOf);
      if (outOfText !== undefined) suffix = ` of ${outOfText}`;
    }
    result.push({
      identity: `derived:${id}`,
      name: definition.name,
      text: `${definition.name} ${valueText}${suffix}`,
      seat,
      firstEvent: entry.firstEvent,
    });
  }
  return result;
}

function valueLines(
  state: GameState,
  group: Group,
  allEvents: readonly GameEvent[],
  view: PlayerView | null,
): StoryLine[] {
  const byIdentity = new Map<string, ValueItem>();
  const candidates = [
    ...attributeValues(state, group, allEvents, view),
    ...derivedValues(state, group, allEvents, view),
  ];
  for (const value of candidates) {
    const key = `${value.seat ?? ""}:${value.identity}`;
    const old = byIdentity.get(key);
    if (old === undefined || value.firstEvent >= old.firstEvent) byIdentity.set(key, value);
  }
  const byAlias = new Map<string, ValueItem>();
  for (const value of byIdentity.values()) {
    const key = `${value.seat ?? ""}:${value.name}:${value.text}`;
    const old = byAlias.get(key);
    if (old === undefined || value.firstEvent >= old.firstEvent) byAlias.set(key, value);
  }
  const values = [...byAlias.values()].sort((a, b) => a.firstEvent - b.firstEvent);
  if (values.length === 0) return [];
  const seats = new Set(values.map((value) => value.seat));
  const lineSeat = seats.size === 1 ? values[0]!.seat : group.actor;
  let text: string;
  if (seats.size <= 1) {
    text = values.map((value) => value.text).join(" · ");
  } else {
    const bySeat = new Map<SeatId | null, ValueItem[]>();
    for (const value of values) {
      const items = bySeat.get(value.seat) ?? [];
      items.push(value);
      bySeat.set(value.seat, items);
    }
    text = [...bySeat.entries()]
      .map(([seat, items]) => {
        const prefix = seat === null ? "" : `${seatName(state, seat)}: `;
        return `${prefix}${items.map((value) => value.text).join(" · ")}`;
      })
      .join(" · ");
  }
  return [
    {
      id: `move-${moveEvent(group)}-detail-values`,
      seat: lineSeat,
      text,
      kind: "result",
      details: [],
      firstEvent: values[0]!.firstEvent,
    },
  ];
}

function promptText(state: GameState, prompt: string, view: PlayerView | null): string {
  const withoutValues = prompt
    .replace(/[^.!?]*\{[^{}]+\}[^.!?]*[.!?]/g, "")
    .replace(/\{[^{}]+\}/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return safeText(state, withoutValues.length > 0 ? withoutValues : "Choose an option", view);
}

function passLine(group: Group, state: GameState, view: PlayerView | null): StoryLine | null {
  const answered = group.events.find(
    (event) => event.type === "decision.answered" && event.payload.declined === true,
  );
  const prompt = group.prompt;
  if (answered === undefined || prompt === undefined || prompt.payload.required !== false) {
    return null;
  }
  const seat = textField(answered, "seatId") ?? group.actor;
  const raw = textField(prompt, "prompt") ?? "Choose an option";
  const text = promptText(state, raw, view).replace(/\s+$/, "");
  const ending = /[.!?]$/.test(text) ? "" : ".";
  return {
    id: group.nested
      ? `move-${moveEvent(group)}-detail-pass-${answered.sequence}`
      : `move-${moveEvent(group)}-start-pass-${answered.sequence}`,
    seat,
    text: `${seatName(state, seat)} passed on: ${text}${ending}`,
    kind: "result",
    details: [],
    firstEvent: answered.sequence,
  };
}

function possibleStateLabel(
  state: GameState,
  componentId: string,
  stateId: string | null,
  view: PlayerView | null,
  preferText = false,
): string | undefined {
  if (stateId === null) return "blank";
  const definition = componentDefinition(state, componentId);
  if (definition === undefined) return undefined;
  if (definition.appearance?.kind === "die") {
    const face = definition.appearance.faces.find((candidate) => candidate.id === stateId);
    if (face === undefined) return undefined;
    const icon = definition.icons.find((candidate) => candidate.id === face.icon);
    const value = preferText
      ? face.text.length > 0
        ? face.text
        : (icon?.name ?? face.value)
      : (face.value ?? (face.text.length > 0 ? face.text : icon?.name));
    return value === undefined || value === null
      ? undefined
      : scalarText(state, value, view, stateId);
  }
  const componentState = definition.states.find((candidate) => candidate.id === stateId);
  return scalarText(state, componentState?.name ?? stateId, view, stateId);
}

function isBackState(state: GameState, componentId: string, stateId: string | null): boolean {
  if (stateId === null) return false;
  const definition = componentDefinition(state, componentId);
  return (
    definition?.states.some(
      (candidate) => candidate.id === stateId && candidate.side === "back",
    ) === true
  );
}

function canNameStatePiece(
  state: GameState,
  componentId: string,
  view: PlayerView | null,
): boolean {
  return view === null || view.components.some((component) => component.id === componentId);
}

function stateChangeLines(state: GameState, group: Group, view: PlayerView | null): StoryLine[] {
  const rolls = group.events.filter((event) => {
    if (event.type !== "component.rolled") return false;
    const componentId = textField(event, "componentId");
    if (componentId === undefined || !canNameStatePiece(state, componentId, view)) return false;
    const definition = componentDefinition(state, componentId);
    const card = definition?.type === "card";
    const previous = typeof event.payload.previous === "string" ? event.payload.previous : null;
    const next = typeof event.payload.state === "string" ? event.payload.state : null;
    const backBefore = card && isBackState(state, componentId, previous);
    const backAfter = card && isBackState(state, componentId, next);
    return !(card && backBefore && backAfter);
  });
  const result: StoryLine[] = [];
  if (rolls.length > 0) {
    const values = rolls.map((event) => {
      const value = event.payload.value;
      if (value !== null && value !== undefined) {
        const text = scalarText(state, value, view, "value");
        if (text !== undefined) return text;
      }
      const componentId = textField(event, "componentId");
      const stateId = textField(event, "state") ?? null;
      if (componentId === undefined) return "something";
      return possibleStateLabel(state, componentId, stateId, view) ?? "something";
    });
    const actor = group.actor ?? rolls[0]!.actor;
    result.push({
      id: `move-${moveEvent(group)}-roll`,
      seat: actor,
      text: `${seatName(state, actor) ?? "Player"} rolled ${namesSentence(values)}.`,
      kind: "move",
      details: [],
      firstEvent: rolls[0]!.sequence,
    });
  }
  for (const event of group.events) {
    if (event.type !== "component.stateChanged") continue;
    const componentId = textField(event, "componentId");
    if (componentId === undefined) continue;
    const previous = typeof event.payload.previous === "string" ? event.payload.previous : null;
    const next = typeof event.payload.state === "string" ? event.payload.state : null;
    const definition = componentDefinition(state, componentId);
    const card = definition?.type === "card";
    const backBefore = card && isBackState(state, componentId, previous);
    const backAfter = card && isBackState(state, componentId, next);
    if (card && backBefore && backAfter) continue;
    if (!canNameStatePiece(state, componentId, view)) continue;
    if (card && (backBefore || backAfter)) {
      result.push({
        id: `move-${moveEvent(group)}-state-${event.sequence}`,
        seat: event.actor ?? group.actor,
        text: backAfter ? "A card was turned face down." : "A card was turned face up.",
        kind: "result",
        details: [],
        firstEvent: event.sequence,
      });
      continue;
    }
    const from = possibleStateLabel(state, componentId, previous, view, true) ?? "blank";
    const to = possibleStateLabel(state, componentId, next, view, true) ?? "blank";
    const name = safeText(state, shownName(state, componentId) ?? "Piece", view);
    result.push({
      id: `move-${moveEvent(group)}-state-${event.sequence}`,
      seat: event.actor ?? group.actor,
      text: `${name} turned from ${from} to ${to}.`,
      kind: "result",
      details: [],
      firstEvent: event.sequence,
    });
  }
  return result;
}

function linesForGroup(
  state: GameState,
  group: Group,
  allEvents: readonly GameEvent[],
  view: PlayerView | null,
): StoryLine[] {
  const pass = passLine(group, state, view);
  if (pass !== null) return [pass];
  const movements = group.events.flatMap((event): Movement[] => {
    const from = textField(event, "fromZoneId");
    // Where a piece stood in a zone the viewer cannot see stays untold.
    const origin =
      from === undefined || shownZoneHidden(state, view, from)
        ? null
        : sourceCell(allEvents, event);
    const movement = movementFromEvent(event, origin);
    if (movement === null) return [];
    return [isAnswer(group, event) ? { ...movement, chosen: true } : movement];
  });
  const direct = directMovements(group);
  const told = new Set<number>();
  const chains = direct.map((movement) => {
    const free = movements.filter((candidate) => !told.has(candidate.event.sequence));
    const chain = directChain(state, movement, free, view);
    for (const step of chain) told.add(step.event.sequence);
    return chain;
  });
  const remaining = movements.filter((movement) => !told.has(movement.event.sequence));
  const lines: StoryLine[] = stateChangeLines(state, group, view);
  for (const [index, movement] of direct.entries()) {
    // A step that an earlier chain already told is not told again.
    if (chains[index]?.length === 0) continue;
    const line = directLine(
      state,
      group,
      movement,
      chains[index] ?? [],
      view,
      index === 0 && !group.nested,
    );
    if (line !== null) lines.push(line);
  }
  const hasStateChanges = group.events.some((event) => event.type === "component.stateChanged");
  if (direct.length === 0 && lines.length === 0 && !hasStateChanges) {
    const action = group.actionName ?? friendlyMoveType(group.moveType);
    const hasComponentMovement = movements.length > 0;
    if (
      action !== undefined &&
      (!hasComponentMovement ||
        group.events.some(
          (event) => event.type === "move.applied" && event.payload.moveType !== "component.move",
        ))
    ) {
      lines.push({
        id: group.nested
          ? `move-${moveEvent(group)}-detail-action`
          : `move-${moveEvent(group)}-start-action`,
        seat: group.actor,
        text: `${seatName(state, group.actor)}: ${action}.`,
        kind: "move",
        details: [],
        firstEvent: group.firstEvent,
      });
    }
  }
  for (const movement of netMovements(state, remaining, view)) {
    lines.push({
      id: `move-${moveEvent(group)}-detail-movement-${lines.length}`,
      seat: group.actor,
      text: movementSentence(state, movement),
      kind: "move",
      details: [],
      firstEvent: movement.firstEvent,
    });
  }
  lines.push(...valueLines(state, group, allEvents, view));
  if (
    lines.length > 0 &&
    group.actor !== null &&
    !group.nested &&
    !lines.some((line) => line.id.includes("-start"))
  ) {
    lines[0] = { ...lines[0]!, id: `move-${moveEvent(group)}-start-${lines[0]!.id}` };
  }
  return lines;
}

function turnSeat(slice: TurnSlice): SeatId | null {
  for (const event of slice.events) {
    if (
      event.type === "move.applied" ||
      event.type === "action.taken" ||
      event.type === "decision.answered" ||
      event.type === "component.moved"
    ) {
      if (event.actor !== null) return event.actor;
    }
  }
  return slice.fallbackSeat;
}

function endLine(state: GameState, event: GameEvent, view: PlayerView | null): StoryLine {
  const headline = outcomeText(state, view, event);
  const shared = state.project.scoring?.shared === true;
  const reason = safeText(state, textField(event, "reason") ?? view?.endReason ?? "", view);
  const showReason = shared && reason.length > 0 && reason.toLowerCase() !== "game over";
  const ending = /[.!?]$/.test(headline) ? "" : ".";
  const text = showReason ? `${headline}: ${reason}${ending}` : `${headline}${ending}`;
  return {
    id: `line-${event.sequence}-end`,
    seat: null,
    text,
    kind: "end",
    details: [],
    firstEvent: event.sequence,
  };
}

function setupTurn(
  state: GameState,
  events: readonly GameEvent[],
  allEvents: readonly GameEvent[],
  view: PlayerView | null,
): StoryTurn | null {
  if (events.length === 0) return null;
  const group: Group = {
    actor: null,
    firstEvent: events[0]!.sequence,
    events: [...events],
    answer: false,
  };
  const details = linesForGroup(state, group, allEvents, view)
    .filter((line) => line.kind !== "end")
    .map((line) => line.text);
  const ended = events.filter((event) => event.type === "game.ended").at(-1);
  if (ended !== undefined) details.push(endLine(state, ended, view).text);
  return {
    turn: 0,
    seat: null,
    lines: [
      {
        id: "setup",
        seat: null,
        text: "The game was set up.",
        kind: "setup",
        details,
        firstEvent: events[0]!.sequence,
      },
    ],
  };
}

/** The chosen option itself is the first movement after the answer; the rest are its effects. */
function firstMovement(events: readonly GameEvent[]): number[] {
  const first = events.find((event) => event.type === "component.moved");
  return first === undefined ? [] : [first.sequence];
}

function mergeNestedAnswers(groups: readonly Group[]): Group[] {
  const outers = new Map<number, Group>();
  for (const group of groups) {
    if (!group.nested) outers.set(moveEvent(group), group);
  }
  const merged = new Set<Group>();
  for (const group of groups) {
    if (!group.nested) continue;
    const outer = outers.get(moveEvent(group));
    if (outer === undefined || outer === group) continue;
    outer.events = [
      ...outer.events,
      ...group.events.filter(
        (event) => event.type !== "decision.answered" && event.type !== "decision.prompted",
      ),
    ].sort((a, b) => a.sequence - b.sequence);
    outer.answers = new Set([...(outer.answers ?? []), ...firstMovement(group.events)]);
    merged.add(group);
  }
  return groups.filter((group) => {
    if (!merged.has(group)) return true;
    if (group.moveType !== "component.move") return true;
    return group.events.some(
      (event) =>
        event.type === "decision.answered" &&
        event.payload.declined === true &&
        group.prompt?.payload.required === false,
    );
  });
}

/** Turn redacted events into the sentences players would say aloud. */
export function tellStory(
  state: GameState,
  events: readonly GameEvent[],
  view: PlayerView | null,
): StoryTurn[] {
  const { setup, turns } = splitTurns(events);
  const prompts = promptMap(events);
  const result: StoryTurn[] = [];
  const setupResult = setupTurn(state, setup, events, view);
  if (setupResult !== null) result.push(setupResult);
  for (const slice of turns) {
    const groups = mergeNestedAnswers(groupsForTurn(state, slice, prompts, view));
    const lines = groups.flatMap((group) => linesForGroup(state, group, events, view));
    for (const event of slice.events) {
      if (event.type === "game.ended") lines.push(endLine(state, event, view));
    }
    lines.sort((a, b) => a.firstEvent - b.firstEvent);
    if (lines.length === 0) continue;
    result.push({ turn: slice.turn, seat: turnSeat(slice), lines });
  }
  return result;
}

export default tellStory;
