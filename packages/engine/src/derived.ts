import { requireById as byId } from "./lookup.js";
import { boardCells, boardNeighbours } from "./cells.js";
import {
  componentById,
  componentsWithId,
  cellComponentsInZone,
} from "./component-index.js";
import { hasLegalMove } from "./core-actions.js";
import {
  DerivedMemo,
  derivedMemoEnabled,
  derivedMemoKey,
  reportMemoReads,
} from "./derived-memo.js";
import { connectedGroups, jsonEqual, valueKey } from "./groups.js";
import {
  expressionCacheEnabled,
  expressionIsInvariant,
} from "./expression-cache.js";
import type { ExpressionCache } from "./expression-cache.js";
import { modifierValue } from "./modifier-values.js";
import { projectById } from "./project-definitions.js";
import {
  CollectedReads,
  readsUseTopVisible,
  reportComponentReads,
} from "./read-tracker.js";
import type { ReadTracker } from "./read-tracker.js";
import { possibleStates } from "./states.js";
import { adjacentZoneIds, grantedRoleFor } from "./zones.js";
import type {
  Attribute,
  CellAddress,
  EffectHolder,
  EntityId,
  Expression,
  GameEvent,
  GameState,
  JsonValue,
} from "./types.js";

export type ExpressionItem =
  | { kind: "component" | "seat"; id: EntityId }
  | { kind: "value"; value: JsonValue };

export interface ExpressionContext {
  state: GameState;
  item?: ExpressionItem;
  outerItems?: readonly ExpressionItem[];
  answer?: JsonValue;
  parameters?: Record<string, JsonValue>;
  sourceComponentId?: EntityId | null;
  event?: GameEvent | null;
  derivedStack?: readonly EntityId[];
  reads?: ReadTracker;
  derivedMemo?: DerivedMemo;
  expressionCache?: ExpressionCache;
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
  let found: T | undefined;
  for (const item of items) {
    if (!matches(item)) continue;
    if (found !== undefined) throw new Error(`Ambiguous ${label}.`);
    found = item;
  }
  if (found === undefined) throw new Error(`Unknown ${label}.`);
  return found;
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

function integer(value: JsonValue, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer.`);
  }
  return value === 0 ? 0 : value;
}

function booleanValue(value: JsonValue, label: string): boolean {
  if (typeof value !== "boolean") throw new TypeError(`${label} must be boolean.`);
  return value;
}

/** A definition that depends on itself. Never treated as an ordinary refusal. */
export class ExpressionCycleError extends Error {}

function cycleError(key: string): Error {
  return new ExpressionCycleError(`Expression cycle detected at "${key}".`);
}

function evaluateDerived(
  expression: Extract<Expression, { kind: "derived" }>,
  context: ExpressionContext,
): JsonValue {
  const definition = projectById(
    context.state.project,
    "derivedValues",
    context.state.project.derivedValues,
    expression.derivedValueId,
    "derived value",
  );
  let item: { kind: "seat"; id: EntityId } | undefined;
  if (definition.perSeat === true) {
    if (expression.seatId === undefined) {
      throw new Error(`Per-seat derived value "${definition.id}" requires seatId.`);
    }
    const seatId = readId(expression.seatId, context, "Derived value seat ID");
    byId(context.state.seats, seatId, "seat");
    item = { kind: "seat", id: seatId };
  } else if ("seatId" in expression) {
    throw new Error(`Shared derived value "${definition.id}" forbids seatId.`);
  }

  // The prefix keeps authored IDs apart from the activeSeat sentinel.
  const key = `derived ${definition.id}${item === undefined ? "" : `::${item.id}`}`;
  const memoKey = derivedMemoKey(definition.id, item?.id ?? null);
  const stack = context.derivedStack ?? [];
  const memo = derivedMemoEnabled() ? context.derivedMemo : undefined;
  if (memo !== undefined && !stack.includes(key)) {
    const cached = memo.get(memoKey);
    if (cached !== undefined) {
      reportMemoReads(cached, context.reads);
      return cached.value;
    }
  }

  // Collect a detached snapshot for the memo while forwarding reads live.
  const collected = memo === undefined ? undefined : new CollectedReads(context.reads);
  const reads = collected ?? context.reads;
  const modified = modifierValue(context.state, definition.id, {
    seatId: item === undefined ? null : item.id,
  }, reads);
  if (modified !== undefined) {
    if (collected !== undefined) memo!.set(memoKey, modified, collected);
    return modified;
  }
  if (stack.includes(key)) throw cycleError(key);
  const formulaContext: ExpressionContext = {
    state: context.state,
    derivedStack: [...stack, key],
    ...(item === undefined ? {} : { item }),
    ...(reads === undefined ? {} : { reads }),
    ...(context.derivedMemo === undefined ? {} : { derivedMemo: context.derivedMemo }),
  };
  const value = evaluateExpression(definition.formula, formulaContext);
  if (collected !== undefined) memo!.set(memoKey, value, collected);
  return value;
}

function evaluateActiveSeat(context: ExpressionContext): JsonValue {
  const phaseId = context.state.phasePointer;
  if (phaseId === null) return null;
  const phase = projectById(
    context.state.project,
    "phases",
    context.state.project.phases,
    phaseId,
    "current phase",
  );
  if (phase.active === null) return null;
  const stack = context.derivedStack ?? [];
  if (stack.includes("activeSeat")) throw cycleError("activeSeat");
  return evaluateExpression(phase.active, {
    ...context,
    derivedStack: [...stack, "activeSeat"],
  });
}

function attributesFor(
  holder: EffectHolder,
  context: ExpressionContext,
): readonly Attribute[] {
  if (holder.kind === "game") return context.state.attributes;
  if (holder.kind === "item") {
    const item = itemAt(holder.depth, context);
    if (item.kind === "component") {
      const component = componentById(context.state.components, item.id, "component");
      if (context.reads !== undefined && !readsUseTopVisible(context.state, context.reads)) {
        context.reads.zone(component.zoneId);
      } else if (context.reads !== undefined) {
        reportComponentIdRead(context, component.id);
      }
      return component.attributes;
    }
    if (item.kind === "seat") return byId(context.state.seats, item.id, "seat").attributes;
    throw new Error('Attribute holder "item" requires a component or seat item.');
  }
  if (holder.kind === "seat") {
    const id = readId(holder.seatId, context, "Seat holder ID");
    return byId(context.state.seats, id, "seat").attributes;
  }
  if (holder.kind === "component") {
    const id = readId(holder.componentId, context, "Component holder ID");
    const component = componentById(context.state.components, id, "component");
    if (context.reads !== undefined && !readsUseTopVisible(context.state, context.reads)) {
      context.reads.zone(component.zoneId);
    } else if (context.reads !== undefined) {
      reportComponentIdRead(context, component.id);
    }
    return component.attributes;
  }
  throw new Error("Unknown attribute holder kind.");
}

function concreteZone(expression: Expression, context: ExpressionContext) {
  const id = readId(expression, context, "Zone ID");
  return byId(context.state.zones, id, "concrete zone");
}

function gridZone(zoneExpression: Expression, context: ExpressionContext) {
  const zone = concreteZone(zoneExpression, context);
  const definition = projectById(
    context.state.project,
    "zoneDefinitions",
    context.state.project.zoneDefinitions,
    zone.definitionId,
    "zone definition",
  );
  if (definition.type !== "grid") {
    throw new Error(`Zone "${zone.id}" is not a concrete grid zone.`);
  }
  return { zone, definition };
}

function componentFor(expression: Expression, context: ExpressionContext) {
  const id = readId(expression, context, "Component ID");
  const component = componentById(context.state.components, id, "component");
  if (context.reads !== undefined && !readsUseTopVisible(context.state, context.reads)) {
    context.reads.zone(component.zoneId);
  } else if (context.reads !== undefined) {
    reportComponentIdRead(context, component.id);
  }
  return component;
}

function reportComponentIdRead(
  context: ExpressionContext,
  componentId: EntityId | null | undefined,
): void {
  if (context.reads === undefined || componentId == null) return;
  if (!readsUseTopVisible(context.state, context.reads)) {
    for (const component of componentsWithId(context.state.components, componentId)) {
      context.reads.zone(component.zoneId);
    }
    return;
  }
  reportComponentReads(context.state, componentId, context.reads);
}

function componentCellFor(
  componentId: Expression,
  context: ExpressionContext,
): CellAddress | null {
  const component = componentFor(componentId, context);
  if (component.cell === null) return null;
  const row = integer(component.cell.row, "Component cell row");
  const column = integer(component.cell.column, "Component cell column");
  return { row, column };
}

function evaluatedCell(value: JsonValue, label = "cellComponents"): CellAddress {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`${label} must evaluate to a cell object.`);
  }
  const record = value as Record<string, JsonValue>;
  if (
    Object.keys(record).length !== 2 ||
    !Object.prototype.hasOwnProperty.call(record, "row") ||
    !Object.prototype.hasOwnProperty.call(record, "column")
  ) {
    throw new Error(`${label} must contain exactly row and column.`);
  }
  const row = integer(record.row as JsonValue, `${label} row`);
  const column = integer(record.column as JsonValue, `${label} column`);
  if (row < 0 || column < 0) {
    throw new RangeError(`${label} row and column must be non-negative.`);
  }
  return { row, column };
}

function cellAtFor(
  rowExpression: Expression,
  columnExpression: Expression,
  context: ExpressionContext,
): CellAddress {
  return evaluatedCell({
    row: evaluateExpression(rowExpression, context),
    column: evaluateExpression(columnExpression, context),
  }, "cellAt");
}

function cellComponentsFor(
  zoneExpression: Expression,
  cellExpression: Expression,
  context: ExpressionContext,
): EntityId[] {
  const zone = concreteZone(zoneExpression, context);
  context.reads?.zone(zone.id);
  const definition = projectById(
    context.state.project,
    "zoneDefinitions",
    context.state.project.zoneDefinitions,
    zone.definitionId,
    "zone definition",
  );
  if (definition.type !== "grid") {
    throw new Error(`Zone "${zone.id}" is not a concrete grid zone.`);
  }
  const cell = evaluatedCell(evaluateExpression(cellExpression, context));
  const reads = context.reads;
  return cellComponentsInZone(
    context.state,
    zone,
    cell,
    reads === undefined ? undefined : (zoneId) => reads.zone(zoneId),
  );
}

function cellsFor(
  zoneExpression: Expression,
  context: ExpressionContext,
): CellAddress[] {
  const { zone, definition } = gridZone(zoneExpression, context);
  context.reads?.zone(zone.id);
  return boardCells(definition);
}

function adjacentCellsFor(
  zoneExpression: Expression,
  cellExpression: Expression,
  axisExpression: Expression | undefined,
  context: ExpressionContext,
): CellAddress[] {
  const { zone, definition } = gridZone(zoneExpression, context);
  context.reads?.zone(zone.id);
  const cell = evaluatedCell(
    evaluateExpression(cellExpression, context),
    "adjacentCells cell",
  );
  const axis = axisExpression === undefined
    ? undefined
    : integer(evaluateExpression(axisExpression, context), "adjacentCells axis");
  return boardNeighbours(definition, cell, axis);
}

function groupsFor(
  expression: Extract<Expression, { kind: "groups" }>,
  context: ExpressionContext,
): JsonValue[][] {
  const items = evaluateItems(expression.of, context);
  const values = items.map(itemValue);
  return connectedGroups(values, (_, index) => arrayValue(
    evaluateExpression(
      expression.neighbours,
      withItem(context, items[index]!),
    ),
    "groups neighbours",
  ));
}

function adjacentZonesFor(
  zoneExpression: Expression,
  context: ExpressionContext,
): EntityId[] {
  const zone = concreteZone(zoneExpression, context);
  return adjacentZoneIds(context.state, zone.id, (link) => {
    if (link.kind === "zone") {
      if (link.derivedValueId !== null) {
        throw new Error("Zone adjacency link must have a null derived value ID.");
      }
      return true;
    }
    if (link.kind !== "derived" || link.derivedValueId === null) {
      throw new Error("Derived adjacency link requires a derived value ID.");
    }
    const value = evaluateExpression(
      { kind: "derived", derivedValueId: link.derivedValueId },
      {
        state: context.state,
        derivedStack: context.derivedStack ?? [],
        ...(context.reads === undefined ? {} : { reads: context.reads }),
        ...(context.derivedMemo === undefined ? {} : { derivedMemo: context.derivedMemo }),
      },
    );
    if (value === true) return true;
    if (value === false || value === null) return false;
    throw new TypeError("Derived adjacency link must evaluate to boolean or null.");
  });
}

function perSeatZone(
  zoneExpression: Expression,
  seatExpression: Expression,
  context: ExpressionContext,
): EntityId {
  const zoneId = readId(zoneExpression, context, "Zone template ID");
  const seatId = readId(seatExpression, context, "Seat ID");
  const layout = projectById(
    context.state.project,
    "layouts",
    context.state.project.layouts,
    context.state.layoutId,
    "selected layout",
  );
  const template = byId(layout.zones, zoneId, "layout zone template");
  const definition = projectById(
    context.state.project,
    "zoneDefinitions",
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

function itemAt(depth: number | undefined, context: ExpressionContext): ExpressionItem {
  const level = depth === undefined ? 0 : depth;
  if (!Number.isSafeInteger(level) || level < 0) throw new RangeError("Item depth must be a non-negative safe integer.");
  const item = level === 0 ? context.item : context.outerItems?.[level - 1];
  if (item === undefined) throw new Error(`No item exists at depth ${level}.`);
  return item;
}
function itemValue(item: ExpressionItem): JsonValue {
  return item.kind === "value" ? item.value : item.id;
}
const noOuterItems: readonly ExpressionItem[] = [];

export function withItem(context: ExpressionContext, item: ExpressionItem): ExpressionContext {
  return {
    ...context,
    item,
    outerItems: context.item === undefined
      ? context.outerItems === undefined
        ? noOuterItems
        : [...context.outerItems]
      : [context.item, ...(context.outerItems ?? [])],
  };
}
function sourceItemKind(expression: Expression): ExpressionItem["kind"] {
  if (expression.kind === "components" || expression.kind === "cellComponents") {
    return "component";
  }
  if (expression.kind === "seats") return "seat";
  if (expression.kind === "filter" || expression.kind === "most" ||
    expression.kind === "distinct") {
    return sourceItemKind(expression.of);
  }
  return "value";
}
function arrayValue(value: JsonValue, label: string): JsonValue[] {
  if (!Array.isArray(value)) throw new TypeError(`${label} must evaluate to an array.`);
  return value;
}
export function evaluateItems(of: Expression, context: ExpressionContext): ExpressionItem[] {
  const values = arrayValue(evaluateExpression(of, context), "Query source");
  const kind = sourceItemKind(of);
  return values.map((value): ExpressionItem => kind === "value"
    ? { kind: "value", value }
    : { kind, id: value as EntityId });
}
function mostItems(items: readonly ExpressionItem[], by: Expression, context: ExpressionContext): ExpressionItem[] {
  if (items.length === 0) return [];
  const scored = items.map((item) => ({
    item,
    score: integer(evaluateExpression(by, withItem(context, item)), "most by"),
  }));
  let maximum = scored[0]!.score;
  for (const entry of scored) if (entry.score > maximum) maximum = entry.score;
  return scored.filter((entry) => entry.score === maximum).map((entry) => entry.item);
}
function pathValue(value: JsonValue | undefined, path: readonly string[]): JsonValue {
  let current = value;
  for (const part of path) {
    if (current === null || current === undefined) return null;
    if (Array.isArray(current)) {
      const index = Number(part);
      if (!Number.isSafeInteger(index) || index < 0 || String(index) !== part ||
        index >= current.length || !Object.prototype.hasOwnProperty.call(current, index)) return null;
      current = current[index];
    } else if (typeof current === "object") {
      const prototype = Object.getPrototypeOf(current);
      if ((prototype !== Object.prototype && prototype !== null) ||
        !Object.prototype.hasOwnProperty.call(current, part)) return null;
      current = (current as Record<string, JsonValue>)[part];
    } else return null;
  }
  return current === undefined ? null : current;
}

export function evaluateExpression(
  expression: Expression,
  context: ExpressionContext,
): JsonValue {
  if (context.derivedMemo !== undefined && context.expressionCache === undefined) {
    return evaluateExpressionImpl(expression, context);
  }
  const derivedMemo = context.derivedMemo ?? new DerivedMemo();
  const expressionCache = context.expressionCache;
  const nextContext = context.derivedMemo !== undefined && expressionCache !== undefined
    ? context
    : expressionCache === undefined
      ? { ...context, derivedMemo }
      : { ...context, derivedMemo, expressionCache };
  if (expressionCache !== undefined && expressionCacheEnabled() &&
    context.reads === undefined && expression.kind !== "literal" &&
    expressionIsInvariant(expression)) {
    const cached = expressionCache.get(expression);
    if (cached !== undefined) return cached.value;
    const value = evaluateExpressionImpl(expression, nextContext);
    expressionCache.set(expression, value);
    return value;
  }
  return evaluateExpressionImpl(expression, nextContext);
}

function evaluateExpressionImpl(
  expression: Expression,
  context: ExpressionContext,
): JsonValue {
  switch (expression.kind) {
    case "literal":
      return safeNumber(expression.value, "Literal");
    case "item": {
      const item = itemAt(expression.depth, context);
      if (item.kind === "component") reportComponentIdRead(context, item.id);
      return itemValue(item);
    }
    case "attribute": {
      const attribute = unique(
        attributesFor(expression.holder, context),
        (candidate) => candidate.definitionId === expression.attributeId,
        `attribute definition "${expression.attributeId}"`,
      );
      return safeNumber(attribute.value, `Attribute "${expression.attributeId}"`);
    }
    case "zoneCount":
    case "components": {
      const zone = concreteZone(expression.zoneId, context);
      if (expression.kind === "zoneCount") return zone.componentIds.length;
      context.reads?.zone(zone.id);
      return [...zone.componentIds];
    }
    case "seats":
      return context.state.seats.map((seat) => seat.id);
    case "at": {
      if (expression.of.kind === "components") {
        const zone = concreteZone(expression.of.zoneId, context);
        const componentRead = context.reads !== undefined &&
          readsUseTopVisible(context.state, context.reads) &&
          projectById(
            context.state.project,
            "zoneDefinitions",
            context.state.project.zoneDefinitions,
            zone.definitionId,
            "zone definition",
          ).topVisible === true;
        if (!componentRead) {
          context.reads?.zone(zone.id);
          const index = integer(evaluateExpression(expression.index, context), "at index");
          const target = index < 0 ? zone.componentIds.length + index : index;
          return zone.componentIds[target] ?? null;
        }
        const index = integer(evaluateExpression(expression.index, context), "at index");
        const target = index < 0 ? zone.componentIds.length + index : index;
        const componentId = zone.componentIds[target];
        if (componentId !== undefined) {
          reportComponentReads(context.state, componentId, context.reads);
        }
        return componentId ?? null;
      }
      const values = arrayValue(evaluateExpression(expression.of, context), "at source");
      const index = integer(evaluateExpression(expression.index, context), "at index");
      const target = index < 0 ? values.length + index : index;
      return values[target] ?? null;
    }
    case "currentPhase": {
      const phaseId = context.state.phasePointer;
      if (phaseId === null) return null;
      projectById(
        context.state.project,
        "phases",
        context.state.project.phases,
        phaseId,
        "current phase",
      );
      return phaseId;
    }
    case "activeSeat":
      return evaluateActiveSeat(context);
    case "turn":
      return integer(context.state.turn ?? 1, "Turn");
    case "sourceComponent": {
      const componentId = context.sourceComponentId ?? null;
      reportComponentIdRead(context, componentId);
      return componentId;
    }
    case "eventActor":
      return context.event?.actor ?? null;
    case "eventPayload":
      if (context.event != null) {
        if (context.event.visibility !== "public") {
          context.reads?.event(context.event);
        }
        const componentReads = context.event.componentReads;
        if (componentReads !== undefined) {
          for (const read of componentReads) {
            if (context.reads?.component !== undefined) context.reads.component(read);
            else context.reads?.zone(read.zoneId);
          }
        }
      }
      return pathValue(context.event?.payload, expression.path);
    case "answer":
      return pathValue(context.answer, expression.path);
    case "parameter": {
      const parameters = context.parameters;
      if (parameters === undefined || !Object.prototype.hasOwnProperty.call(parameters, expression.name)) return null;
      const value = parameters[expression.name];
      return value === undefined ? null : value;
    }
    case "derived":
      return evaluateDerived(expression, context);
    case "hasLegalMove": {
      const stack = context.derivedStack ?? [];
      if (stack.includes("hasLegalMove")) throw cycleError("hasLegalMove");
      const seatId = readId(expression.seatId, context, "hasLegalMove seat ID");
      return hasLegalMove(
        context.state,
        seatId,
        [...stack, "hasLegalMove"],
        context.reads,
        context.derivedMemo,
      );
    }
    case "eq": case "neq": {
      const left = evaluateExpression(expression.args[0], context);
      const right = evaluateExpression(expression.args[1], context);
      const equal = jsonEqual(left, right);
      return expression.kind === "eq" ? equal : !equal;
    }
    case "lt": case "lte": case "gt": case "gte": {
      const left = integer(evaluateExpression(expression.args[0], context), "Comparison argument");
      const right = integer(evaluateExpression(expression.args[1], context), "Comparison argument");
      if (expression.kind === "lt") return left < right;
      if (expression.kind === "lte") return left <= right;
      if (expression.kind === "gt") return left > right;
      return left >= right;
    }
    case "and": case "or": {
      for (const arg of expression.args) {
        const value = booleanValue(
          evaluateExpression(arg, context),
          `${expression.kind} argument`,
        );
        if (expression.kind === "and" && !value) return false;
        if (expression.kind === "or" && value) return true;
      }
      return expression.kind === "and";
    }
    case "not":
      return !booleanValue(evaluateExpression(expression.arg, context), "not argument");
    case "add": case "sub": case "mul": {
      const left = integer(evaluateExpression(expression.args[0], context), "Arithmetic argument");
      const right = integer(evaluateExpression(expression.args[1], context), "Arithmetic argument");
      let result: number;
      if (expression.kind === "add") result = left + right;
      else if (expression.kind === "sub") result = left - right;
      else result = left * right;
      return integer(result, "Arithmetic result");
    }
    case "div": {
      const left = integer(evaluateExpression(expression.args[0], context), "Arithmetic argument");
      const right = integer(evaluateExpression(expression.args[1], context), "Arithmetic argument");
      if (right === 0) throw new RangeError("Division divisor must be nonzero.");
      if (left % right !== 0) throw new RangeError("Division must be exact.");
      return integer(left / right, "Division result");
    }
    case "mod": {
      const left = integer(evaluateExpression(expression.args[0], context), "Arithmetic argument");
      const right = integer(evaluateExpression(expression.args[1], context), "Arithmetic argument");
      if (right <= 0) throw new RangeError("Modulo divisor must be positive.");
      const remainder = left % right;
      return integer(remainder < 0 ? remainder + right : remainder, "Modulo result");
    }
    case "if": {
      const condition = booleanValue(
        evaluateExpression(expression.condition, context),
        "if condition",
      );
      return evaluateExpression(condition ? expression.then : expression.else, context);
    }
    case "count": {
      if (expression.of.kind === "components") {
        const zone = concreteZone(expression.of.zoneId, context);
        return zone.componentIds.length;
      }
      if (expression.of.kind === "filter") {
        const filter = expression.of;
        const items = evaluateItems(filter.of, context);
        let count = 0;
        for (const item of items) {
          if (booleanValue(
            evaluateExpression(filter.by, withItem(context, item)),
            "filter by",
          )) count += 1;
        }
        return count;
      }
      return evaluateItems(expression.of, context).length;
    }
    case "sum": {
      const items = evaluateItems(expression.of, context);
      let total = 0;
      for (const item of items) {
        const value = expression.by === undefined
          ? itemValue(item)
          : evaluateExpression(expression.by, withItem(context, item));
        total = integer(total + integer(value, "Sum argument"), "Sum result");
      }
      return total;
    }
    case "filter": {
      const items = evaluateItems(expression.of, context);
      return items.filter((item) => booleanValue(
        evaluateExpression(expression.by, withItem(context, item)), "filter by",
      )).map(itemValue);
    }
    case "most":
      return mostItems(evaluateItems(expression.of, context), expression.by, context).map(itemValue);
    case "ties":
      return mostItems(evaluateItems(expression.of, context), expression.by, context).length > 1;
    case "eventCount": {
      context.reads?.eventCount?.();
      const { expressionCache: _expressionCache, ...eventContext } = context;
      void _expressionCache;
      let count = 0;
      for (const event of context.state.turnEvents ?? []) {
        if (event.type !== expression.eventType) continue;
        if (expression.condition !== undefined) {
          const matches = booleanValue(
            evaluateExpression(expression.condition, { ...eventContext, event }),
            "eventCount condition",
          );
          if (!matches) continue;
        }
        count += 1;
      }
      return count;
    }
    case "componentState":
      return componentFor(expression.componentId, context).state;
    case "shownValue": {
      const component = componentFor(expression.componentId, context);
      const definition = projectById(
        context.state.project,
        "componentDefinitions",
        context.state.project.componentDefinitions,
        component.definitionId,
        "component definition",
      );
      if (definition.type !== "die") return null;
      const faces = possibleStates(definition);
      if (component.state === null) return null;
      const face = faces.find((candidate) => candidate.id === component.state);
      if (face === undefined) {
        throw new Error(
          `Unknown state "${component.state}" for component "${component.id}".`,
        );
      }
      return safeNumber(face.value, "Value of a die face");
    }
    case "componentDefinition":
    case "componentTraits": {
      const component = componentFor(expression.componentId, context);
      const definition = projectById(
        context.state.project,
        "componentDefinitions",
        context.state.project.componentDefinitions,
        component.definitionId,
        "component definition",
      );
      return expression.kind === "componentDefinition"
        ? definition.id
        : [...definition.traits];
    }
    case "componentCell":
    case "componentCellRow":
    case "componentCellColumn": {
      const cell = componentCellFor(expression.componentId, context);
      if (cell === null) return null;
      if (expression.kind === "componentCell") {
        return { row: cell.row, column: cell.column };
      }
      return expression.kind === "componentCellRow" ? cell.row : cell.column;
    }
    case "componentZoneRole": {
      const component = componentFor(expression.componentId, context);
      return grantedRoleFor(context.state, component.id);
    }
    case "cellComponents":
      return cellComponentsFor(expression.zoneId, expression.cell, context);
    case "cells":
      return cellsFor(expression.zoneId, context);
    case "adjacentCells":
      return adjacentCellsFor(
        expression.zoneId,
        expression.cell,
        expression.axis,
        context,
      );
    case "cellAt":
      return cellAtFor(expression.row, expression.column, context);
    case "cellRow": case "cellColumn": {
      const cell = evaluatedCell(
        evaluateExpression(expression.cell, context),
        expression.kind,
      );
      return expression.kind === "cellRow" ? cell.row : cell.column;
    }
    case "adjacentZones":
      return adjacentZonesFor(expression.zoneId, context);
    case "groups":
      return groupsFor(expression, context);
    case "componentZone": {
      const component = componentFor(expression.componentId, context);
      const zone = byId(context.state.zones, component.zoneId, "concrete zone");
      return zone.id;
    }
    case "zoneSeat": {
      const zone = concreteZone(expression.zoneId, context);
      context.reads?.zone(zone.id);
      return zone.seatId === null
        ? null
        : byId(context.state.seats, zone.seatId, "seat").id;
    }
    case "distinct": {
      const items = evaluateItems(expression.of, context);
      const seen = new Set<string>();
      const distinct: ExpressionItem[] = [];
      for (const item of items) {
        const key = valueKey(evaluateExpression(
          expression.by,
          withItem(context, item),
        ));
        if (seen.has(key)) continue;
        seen.add(key);
        distinct.push(item);
      }
      return distinct.map(itemValue);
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
