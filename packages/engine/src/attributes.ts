import { NoChangeError } from "./no-change.js";
import { projectById, projectFirstById } from "./project-definitions.js";
import type {
  ApplyResult,
  Attribute,
  AttributeHolder,
  AttributeType,
  ComponentInstance,
  EntityId,
  GameEvent,
  GameState,
  JsonValue,
  Move,
  SeatId,
  Visibility,
  ZoneDefinition,
  ZoneInstance,
} from "./types.js";

/** Clone valid JSON so a transaction never retains mutable input records. */
function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertJsonValue(
  value: unknown,
  label: string,
  ancestors: unknown[],
): void {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new RangeError(`${label} must contain only finite numbers.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    if (ancestors.includes(value)) {
      throw new Error(`${label} must not contain a cyclic value.`);
    }
    ancestors.push(value);
    for (const item of value) {
      assertJsonValue(item, label, ancestors);
    }
    ancestors.pop();
    return;
  }
  if (isRecord(value)) {
    const prototype = Object.getPrototypeOf(value) as object | null;
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error(`${label} must contain only plain JSON objects.`);
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new Error(`${label} must contain only string-keyed JSON values.`);
    }
    if (ancestors.includes(value)) {
      throw new Error(`${label} must not contain a cyclic value.`);
    }
    ancestors.push(value);
    for (const key of Object.keys(value)) {
      assertJsonValue(value[key], `${label}.${key}`, ancestors);
    }
    ancestors.pop();
    return;
  }
  throw new Error(`${label} must be a plain JSON value.`);
}

/**
 * Validate a value against an attribute's declared type. This is shared with
 * layout initialization so defaults and overrides cannot create invalid JSON.
 */
export function assertValidAttributeValue(
  value: unknown,
  type: AttributeType,
  label: string,
  optional = false,
): asserts value is JsonValue {
  if (
    type !== "string" &&
    type !== "number" &&
    type !== "boolean" &&
    type !== "json"
  ) {
    throw new Error(`${label} has an unknown attribute type.`);
  }
  if (value === null && optional) return;
  if (type === "json") {
    assertJsonValue(value, label, []);
    return;
  }
  if (type === "string" && typeof value !== "string") {
    throw new Error(`${label} must be a string.`);
  }
  if (type === "boolean" && typeof value !== "boolean") {
    throw new Error(`${label} must be a boolean.`);
  }
  if (type === "number") {
    if (typeof value !== "number" || !Number.isSafeInteger(value)) {
      throw new RangeError(`${label} must be a safe integer.`);
    }
  }
}

function jsonEquals(first: JsonValue, second: JsonValue): boolean {
  if (first === null || second === null) {
    return first === second;
  }
  if (typeof first !== typeof second) {
    return false;
  }
  if (Array.isArray(first) || Array.isArray(second)) {
    if (!Array.isArray(first) || !Array.isArray(second)) {
      return false;
    }
    return (
      first.length === second.length &&
      first.every((item, index) => jsonEquals(item, second[index] as JsonValue))
    );
  }
  if (isRecord(first) || isRecord(second)) {
    if (!isRecord(first) || !isRecord(second)) {
      return false;
    }
    const firstKeys = Object.keys(first).sort();
    const secondKeys = Object.keys(second).sort();
    return (
      firstKeys.length === secondKeys.length &&
      firstKeys.every(
        (key, index) =>
          key === secondKeys[index] &&
          jsonEquals(
            first[key] as JsonValue,
            second[key] as JsonValue,
          ),
      )
    );
  }
  return first === second;
}

function requireById<T extends { id: EntityId }>(
  items: readonly T[],
  id: EntityId,
  label: string,
): T {
  const matches = items.filter((item) => item.id === id);
  if (matches.length === 0) {
    throw new Error(`Unknown ${label} "${id}".`);
  }
  if (matches.length > 1) {
    throw new Error(`Ambiguous ${label} "${id}".`);
  }
  return matches[0] as T;
}

function assertExactFields(
  value: Record<string, unknown>,
  fields: readonly string[],
  label: string,
): void {
  for (const field of fields) {
    if (!Object.prototype.hasOwnProperty.call(value, field)) {
      throw new Error(`${label} is missing "${field}".`);
    }
  }
  for (const field of Object.keys(value)) {
    if (!fields.includes(field)) {
      throw new Error(`${label} has unknown field "${field}".`);
    }
  }
}

function readMovePayload(state: GameState, move: Move, type: string, authority: "player" | "rules"): Record<string, unknown> {
  if (!isRecord(move) || move.type !== type) {
    const actualType = isRecord(move) ? String(move.type) : "unknown";
    throw new Error(`Unsupported move type "${actualType}".`);
  }
  if (typeof move.id !== "string" || move.id.length === 0) {
    throw new Error("Move ID must be a non-empty string.");
  }
  if (typeof move.actor !== "string" || (authority === "player" && move.actor.length === 0)) {
    throw new Error("Move actor must be a non-empty seat ID.");
  }
  const actors = authority === "player" ? state.seats.filter((seat) => seat.id === move.actor) : [];
  if (authority === "player" && actors.length === 0) {
    throw new Error(`Unknown move actor seat "${move.actor}".`);
  }
  if (authority === "player" && actors.length > 1) {
    throw new Error(`Ambiguous move actor seat "${move.actor}".`);
  }
  if (!isRecord(move.payload)) {
    throw new Error(`${type} payload must be a JSON object.`);
  }
  return move.payload;
}

function readId(value: unknown, label: string): EntityId {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${label} must be a non-empty string.`);
  }
  return value;
}

function readHolder(value: unknown, label: string): AttributeHolder {
  if (!isRecord(value)) {
    throw new Error(`${label} must be an attribute holder object.`);
  }
  if (value.kind === "game") {
    assertExactFields(value, ["kind"], label);
    return { kind: "game" };
  }
  if (value.kind === "seat") {
    assertExactFields(value, ["kind", "seatId"], label);
    return {
      kind: "seat",
      seatId: readId(value.seatId, `${label} seatId`),
    };
  }
  if (value.kind === "component") {
    assertExactFields(value, ["kind", "componentId"], label);
    return {
      kind: "component",
      componentId: readId(value.componentId, `${label} componentId`),
    };
  }
  throw new Error(`${label} has an unknown holder kind.`);
}

interface HolderLocation {
  attributes: Attribute[];
  component: ComponentInstance | null;
}

function resolveHolder(state: GameState, holder: AttributeHolder): HolderLocation {
  if (holder.kind === "game") {
    return { attributes: state.attributes, component: null };
  }
  if (holder.kind === "seat") {
    const seat = requireById(state.seats, holder.seatId, "seat");
    return { attributes: seat.attributes, component: null };
  }
  const component = requireById(
    state.components,
    holder.componentId,
    "component",
  );
  return { attributes: component.attributes, component };
}

function requireAttribute(
  location: HolderLocation,
  holder: AttributeHolder,
  attributeId: EntityId,
): Attribute {
  const matches = location.attributes.filter(
    (attribute) => attribute.id === attributeId,
  );
  const label = `attribute "${attributeId}" for ${holder.kind} holder`;
  if (matches.length === 0) {
    throw new Error(`Unknown ${label}.`);
  }
  if (matches.length > 1) {
    throw new Error(`Ambiguous ${label}.`);
  }
  return matches[0] as Attribute;
}

function attributeIsOptional(
  state: GameState,
  holder: AttributeHolder,
  attribute: Attribute,
  component: ComponentInstance | null,
): boolean {
  if (holder.kind === "game") {
    return state.project.attributes.some(
      (definition) =>
        definition.id === attribute.definitionId && definition.optional === true,
    );
  }
  if (holder.kind === "seat") {
    return (state.project.seatAttributes ?? []).some(
      (definition) =>
        definition.id === attribute.definitionId && definition.optional === true,
    );
  }
  const definition = component === null ? undefined : projectFirstById(
    state.project,
    "componentDefinitions",
    state.project.componentDefinitions,
    component.definitionId,
  );
  return definition?.attributes.some(
    (candidate) =>
      candidate.id === attribute.definitionId && candidate.optional === true,
  ) === true;
}

function componentZone(
  state: GameState,
  component: ComponentInstance,
): { zone: ZoneInstance; definition: ZoneDefinition } {
  const zone = requireById(
    state.zones,
    component.zoneId,
    `zone for component "${component.id}"`,
  );
  const definition = projectById(
    state.project,
    "zoneDefinitions",
    state.project.zoneDefinitions,
    zone.definitionId,
    "zone definition",
  );
  return { zone, definition };
}

/** Only per-seat hands restrict the otherwise seat-authorized primitives. */
function assertHandAccess(
  state: GameState,
  component: ComponentInstance | null,
  actor: SeatId,
): void {
  if (component === null) {
    return;
  }
  const { zone, definition } = componentZone(state, component);
  if (
    definition.type === "hand" &&
    definition.perSeat &&
    zone.seatId !== actor
  ) {
    throw new Error(
      `Component "${component.id}" is in per-seat hand "${zone.id}" belonging to seat "${zone.seatId ?? "unknown"}", not actor "${actor}".`,
    );
  }
}

interface HolderVisibility {
  visibility: Visibility;
  viewers: SeatId[];
  ownerOnlyComponent: boolean;
}

function visibilityForHolder(
  state: GameState,
  holder: AttributeHolder,
): HolderVisibility {
  if (holder.kind !== "component") {
    return { visibility: "public", viewers: [], ownerOnlyComponent: false };
  }
  const component = requireById(
    state.components,
    holder.componentId,
    "component",
  );
  const { zone, definition } = componentZone(state, component);
  if (definition.visibility === "owner-only") {
    const owner = zone.seatId ?? definition.owner;
    return {
      visibility: "owner-only",
      viewers: owner === null ? [] : [owner],
      ownerOnlyComponent: true,
    };
  }
  return {
    visibility: definition.visibility,
    viewers: [],
    ownerOnlyComponent: false,
  };
}

function combinedVisibility(
  first: HolderVisibility,
  second: HolderVisibility,
): { visibility: Visibility; viewers: SeatId[] } {
  if (
    first.visibility === "hidden-from-all" ||
    second.visibility === "hidden-from-all"
  ) {
    return { visibility: "hidden-from-all", viewers: [] };
  }
  if (
    first.visibility === "owner-only" ||
    second.visibility === "owner-only"
  ) {
    const viewers: SeatId[] = [];
    for (const item of [first, second]) {
      if (!item.ownerOnlyComponent) {
        continue;
      }
      for (const viewer of item.viewers) {
        if (!viewers.includes(viewer)) {
          viewers.push(viewer);
        }
      }
    }
    return { visibility: "owner-only", viewers };
  }
  return { visibility: "public", viewers: [] };
}

function cause(move: Move) {
  return {
    moveId: move.id,
    clauseId: null,
    effectId: null,
    parentSequence: null,
  };
}

function updateAttributes(
  state: GameState,
  holder: AttributeHolder,
  values: ReadonlyMap<EntityId, JsonValue>,
): GameState {
  const update = (attributes: Attribute[]): Attribute[] => attributes.map((attribute) =>
    values.has(attribute.id)
      ? { ...attribute, value: values.get(attribute.id)! }
      : attribute,
  );
  if (holder.kind === "game") {
    return { ...state, attributes: update(state.attributes) };
  }
  if (holder.kind === "seat") {
    return {
      ...state,
      seats: state.seats.map((seat) => seat.id === holder.seatId
        ? { ...seat, attributes: update(seat.attributes) }
        : seat),
    };
  }
  return {
    ...state,
    components: state.components.map((component) => component.id === holder.componentId
      ? { ...component, attributes: update(component.attributes) }
      : component),
  };
}

function advanceSequences(state: GameState, eventCount: number): GameState {
  return {
    ...state,
    sequence: {
      nextEventSequence: state.sequence.nextEventSequence + eventCount,
      nextMoveSequence: state.sequence.nextMoveSequence + 1,
    },
  };
}

/** Resolve an attribute.set transaction; public apply will handle rejection. */
export function resolveAttributeSet(state: GameState, move: Move, authority: "player" | "rules" = "player"): ApplyResult {
  const payload = readMovePayload(state, move, "attribute.set", authority);
  assertExactFields(payload, ["holder", "attributeId", "value"], "attribute.set payload");
  const holder = readHolder(payload.holder, "attribute.set holder");
  const attributeId = readId(payload.attributeId, "attribute.set attributeId");
  const location = resolveHolder(state, holder);
  if (authority === "player") assertHandAccess(state, location.component, move.actor);
  const attribute = requireAttribute(location, holder, attributeId);
  const optional = attributeIsOptional(state, holder, attribute, location.component);
  assertValidAttributeValue(
    attribute.value,
    attribute.type,
    `Attribute "${attributeId}" current value`,
    optional,
  );
  assertValidAttributeValue(
    payload.value,
    attribute.type,
    `attribute.set value for "${attributeId}"`,
    optional,
  );
  if (jsonEquals(attribute.value, payload.value)) {
    throw new NoChangeError(`Attribute "${attributeId}" is already set to the requested value.`);
  }

  const nextState = advanceSequences(
    updateAttributes(
      state,
      holder,
      new Map([[attribute.id, cloneJson(payload.value) as JsonValue]]),
    ),
    1,
  );
  const visibility = visibilityForHolder(nextState, holder);
  const event: GameEvent = {
    sequence: state.sequence.nextEventSequence,
    actor:
      authority === "rules" && !state.seats.some((seat) => seat.id === move.actor)
        ? null
        : move.actor,
    type: "attribute.changed",
    cause: cause(move),
    payload: {
      holder: cloneJson(holder),
      attributeId,
      definitionId: attribute.definitionId,
      value: cloneJson(payload.value),
    },
    visibility: visibility.visibility,
    viewers: visibility.viewers,
  };
  return { state: nextState, events: [event] };
}

function sameHolder(first: AttributeHolder, second: AttributeHolder): boolean {
  if (first.kind !== second.kind) {
    return false;
  }
  if (first.kind === "game") {
    return true;
  }
  if (first.kind === "seat" && second.kind === "seat") {
    return first.seatId === second.seatId;
  }
  if (first.kind === "component" && second.kind === "component") {
    return first.componentId === second.componentId;
  }
  return false;
}

/** Resolve an atomic numeric attribute.transfer transaction. */
export function resolveAttributeTransfer(
  state: GameState,
  move: Move,
  authority: "player" | "rules" = "player",
): ApplyResult {
  const payload = readMovePayload(state, move, "attribute.transfer", authority);
  assertExactFields(
    payload,
    [
      "fromHolder",
      "fromAttributeId",
      "toHolder",
      "toAttributeId",
      "amount",
    ],
    "attribute.transfer payload",
  );
  const fromHolder = readHolder(payload.fromHolder, "attribute.transfer fromHolder");
  const toHolder = readHolder(payload.toHolder, "attribute.transfer toHolder");
  const fromAttributeId = readId(
    payload.fromAttributeId,
    "attribute.transfer fromAttributeId",
  );
  const toAttributeId = readId(
    payload.toAttributeId,
    "attribute.transfer toAttributeId",
  );
  if (
    typeof payload.amount !== "number" ||
    !Number.isSafeInteger(payload.amount) ||
    payload.amount <= 0
  ) {
    throw new RangeError("attribute.transfer amount must be a positive safe integer.");
  }
  const amount = payload.amount;
  if (sameHolder(fromHolder, toHolder) && fromAttributeId === toAttributeId) {
    throw new Error("attribute.transfer source and target must be different attributes.");
  }

  const fromLocation = resolveHolder(state, fromHolder);
  const toLocation = resolveHolder(state, toHolder);
  if (authority === "player") assertHandAccess(state, fromLocation.component, move.actor);
  if (authority === "player") assertHandAccess(state, toLocation.component, move.actor);
  const fromAttribute = requireAttribute(
    fromLocation,
    fromHolder,
    fromAttributeId,
  );
  const toAttribute = requireAttribute(toLocation, toHolder, toAttributeId);
  if (
    fromAttribute.definitionId !== toAttribute.definitionId ||
    fromAttribute.type !== "number" ||
    toAttribute.type !== "number"
  ) {
    throw new Error(
      "attribute.transfer attributes must have the same definitionId and numeric type.",
    );
  }
  assertValidAttributeValue(
    fromAttribute.value,
    "number",
    `attribute.transfer source "${fromAttributeId}"`,
  );
  assertValidAttributeValue(
    toAttribute.value,
    "number",
    `attribute.transfer target "${toAttributeId}"`,
  );
  const fromValue = fromAttribute.value as number;
  const toValue = toAttribute.value as number;
  if (fromValue < amount) {
    throw new RangeError(
      `attribute.transfer source "${fromAttributeId}" has insufficient value.`,
    );
  }
  const nextFromValue = fromValue - amount;
  const nextToValue = toValue + amount;
  if (
    !Number.isSafeInteger(nextFromValue) ||
    !Number.isSafeInteger(nextToValue)
  ) {
    throw new RangeError("attribute.transfer resulting values must be safe integers.");
  }
  if (nextFromValue === fromValue || nextToValue === toValue) {
    throw new RangeError(
      "attribute.transfer is a no-op at the current numeric precision; both values must change.",
    );
  }
  const actualDebit = fromValue - nextFromValue;
  const actualCredit = nextToValue - toValue;
  if (actualDebit !== amount || actualCredit !== amount) {
    throw new RangeError(
      "attribute.transfer actual debit and credit must both exactly equal the requested amount.",
    );
  }

  let nextState = updateAttributes(
    state,
    fromHolder,
    new Map([[fromAttribute.id, nextFromValue]]),
  );
  nextState = updateAttributes(
    nextState,
    toHolder,
    new Map([[toAttribute.id, nextToValue]]),
  );
  nextState = advanceSequences(nextState, 1);
  const visibility = combinedVisibility(
    visibilityForHolder(nextState, fromHolder),
    visibilityForHolder(nextState, toHolder),
  );
  const event: GameEvent = {
    sequence: state.sequence.nextEventSequence,
    actor:
      authority === "rules" && !state.seats.some((seat) => seat.id === move.actor)
        ? null
        : move.actor,
    type: "attribute.transferred",
    cause: cause(move),
    payload: {
      fromHolder: cloneJson(fromHolder),
      fromAttributeId,
      toHolder: cloneJson(toHolder),
      toAttributeId,
      definitionId: fromAttribute.definitionId,
      amount,
      fromValue: nextFromValue,
      toValue: nextToValue,
    },
    visibility: visibility.visibility,
    viewers: visibility.viewers,
  };
  return { state: nextState, events: [event] };
}
