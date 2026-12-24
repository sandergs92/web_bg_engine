import type {
  Attribute,
  EffectHolder,
  EntityId,
  Expression,
  GameEvent,
  GameState,
  JsonValue,
} from "./types.js";

export interface ExpressionItem {
  kind: "component" | "seat";
  id: EntityId;
}

export interface ExpressionContext {
  state: GameState;
  item?: ExpressionItem;
  sourceComponentId?: EntityId | null;
  event?: GameEvent | null;
  derivedStack?: readonly EntityId[];
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function safeNumber(value: JsonValue, label: string): JsonValue {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer.`);
  }
  return value;
}

function unique<T>(
  items: readonly T[],
  matches: (item: T) => boolean,
  label: string,
): T {
  const found = items.filter(matches);
  if (found.length === 0) throw new Error(`Unknown ${label}.`);
  if (found.length > 1) throw new Error(`Ambiguous ${label}.`);
  return found[0] as T;
}

function byId<T extends { id: EntityId }>(
  items: readonly T[],
  id: EntityId,
  label: string,
): T {
  return unique(items, (item) => item.id === id, `${label} "${id}"`);
}

function readId(
  expression: Expression,
  context: ExpressionContext,
  label: string,
): EntityId {
  const value = evaluateExpression(expression, context);
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${label} must evaluate to a non-empty string ID.`);
  }
  return value;
}

function attributesFor(
  holder: EffectHolder,
  context: ExpressionContext,
): readonly Attribute[] {
  if (holder.kind === "game") return context.state.attributes;
  if (holder.kind === "item") {
    throw new Error('Attribute holder "item" is not implemented.');
  }
  if (holder.kind === "seat") {
    const id = readId(holder.seatId, context, "Seat holder ID");
    return byId(context.state.seats, id, "seat").attributes;
  }
  if (holder.kind === "component") {
    const id = readId(holder.componentId, context, "Component holder ID");
    return byId(context.state.components, id, "component").attributes;
  }
  throw new Error("Unknown attribute holder kind.");
}

function concreteZone(expression: Expression, context: ExpressionContext) {
  const id = readId(expression, context, "Zone ID");
  return byId(context.state.zones, id, "concrete zone");
}

function componentFor(expression: Expression, context: ExpressionContext) {
  const id = readId(expression, context, "Component ID");
  return byId(context.state.components, id, "component");
}

function perSeatZone(
  zoneExpression: Expression,
  seatExpression: Expression,
  context: ExpressionContext,
): EntityId {
  const zoneId = readId(zoneExpression, context, "Zone template ID");
  const seatId = readId(seatExpression, context, "Seat ID");
  const layout = byId(
    context.state.project.layouts,
    context.state.layoutId,
    "selected layout",
  );
  const template = byId(layout.zones, zoneId, "layout zone template");
  const definition = byId(
    context.state.project.zoneDefinitions,
    template.definitionId,
    "zone definition",
  );
  if (!definition.perSeat || template.seatId !== null) {
    throw new Error(`Zone template "${zoneId}" is not a per-seat template.`);
  }
  const seat = byId(context.state.seats, seatId, "seat");
  const copyId = `${template.id}::${seat.id}`;
  const copy = byId(context.state.zones, copyId, "concrete per-seat zone");
  if (copy.definitionId !== definition.id || copy.seatId !== seat.id) {
    throw new Error(`Concrete zone "${copyId}" does not match its template and seat.`);
  }
  return copy.id;
}

function adjacentSeat(
  expression: Expression,
  context: ExpressionContext,
  direction: "next" | "previous",
): EntityId {
  if (context.state.seats.length === 0) {
    throw new Error("Cannot resolve a seat in an empty seat order.");
  }
  const id = readId(expression, context, "Seat ID");
  const seat = byId(context.state.seats, id, "seat");
  const index = context.state.seats.findIndex((candidate) => candidate.id === seat.id);
  const offset = direction === "next" ? 1 : -1;
  const target = (index + offset + context.state.seats.length) % context.state.seats.length;
  const targetSeat = context.state.seats[target]!;
  return byId(context.state.seats, targetSeat.id, "seat").id;
}

export function evaluateExpression(
  expression: Expression,
  context: ExpressionContext,
): JsonValue {
  switch (expression.kind) {
    case "literal":
      return cloneJson(safeNumber(expression.value, "Literal"));
    case "attribute": {
      const attribute = unique(
        attributesFor(expression.holder, context),
        (candidate) => candidate.definitionId === expression.attributeId,
        `attribute definition "${expression.attributeId}"`,
      );
      return cloneJson(
        safeNumber(attribute.value, `Attribute "${expression.attributeId}"`),
      );
    }
    case "zoneCount":
    case "components": {
      const zone = concreteZone(expression.zoneId, context);
      return expression.kind === "zoneCount"
        ? zone.componentIds.length
        : [...zone.componentIds];
    }
    case "seats":
      return context.state.seats.map((seat) => seat.id);
    case "currentPhase": {
      const phaseId = context.state.phasePointer;
      if (phaseId === null) return null;
      byId(context.state.project.phases, phaseId, "current phase");
      return phaseId;
    }
    case "componentZone": {
      const component = componentFor(expression.componentId, context);
      const zone = byId(context.state.zones, component.zoneId, "concrete zone");
      return zone.id;
    }
    case "componentOwner": {
      const component = componentFor(expression.componentId, context);
      if (component.owner === null) return null;
      return byId(context.state.seats, component.owner, "owner seat").id;
    }
    case "perSeatZone":
      return perSeatZone(expression.zoneId, expression.seatId, context);
    case "nextSeat":
      return adjacentSeat(expression.seatId, context, "next");
    case "previousSeat":
      return adjacentSeat(expression.seatId, context, "previous");
    default: {
      const kind = (expression as { kind?: unknown }).kind;
      throw new Error(
        `Expression kind "${String(kind)}" is not implemented or unknown.`,
      );
    }
  }
}
