import {
  evaluateExpression,
  evaluateItems,
  withItem,
} from "./derived.js";
import type { ExpressionContext } from "./derived.js";
import { ExpressionCache } from "./expression-cache.js";
import { normalizeSelectionIds } from "./selections.js";
import type {
  CoreActionMove,
  CoreActionSelection,
  EntityId,
  GeneratedMoves,
  JsonObject,
  Move,
  MoveSelection,
  SeatId,
} from "./types.js";

export interface MoveSource {
  id: EntityId;
  moves: readonly CoreActionMove[];
  generatedMoves?: GeneratedMoves;
}

function assertMoveType(move: CoreActionMove): void {
  if (typeof move.type !== "string" || move.type.length === 0) {
    throw new Error("Move type must be a non-empty string.");
  }
  if ("label" in move && (typeof move.label !== "string" || move.label.length === 0)) {
    throw new Error("Move label must be a non-empty string.");
  }
}

function idArray(value: unknown, label: string): EntityId[] {
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string" || id.length === 0)) {
    throw new Error(`${label} must be an array of component IDs.`);
  }
  return [...value] as EntityId[];
}

function wholeNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a nonnegative safe integer.`);
  }
  return value;
}

function evaluateSelection(
  selection: CoreActionSelection,
  context: ExpressionContext,
): { select: MoveSelection; proposed: EntityId[] } | null {
  if (typeof selection.field !== "string" || selection.field.length === 0) {
    throw new Error("Move selection field must be a non-empty string.");
  }
  if ("label" in selection &&
    (typeof selection.label !== "string" || selection.label.length === 0)) {
    throw new Error("Move selection label must be a non-empty string.");
  }
  const of = idArray(evaluateExpression(selection.of, context), "Move selection of");
  if (new Set(of).size !== of.length) {
    throw new Error("Move selection of must not contain duplicate component IDs.");
  }
  const minimum = wholeNumber(
    evaluateExpression(selection.minimum, context),
    "Move selection minimum",
  );
  const maximum = wholeNumber(
    evaluateExpression(selection.maximum, context),
    "Move selection maximum",
  );
  if (maximum < minimum) throw new Error("Move selection maximum must not be below minimum.");
  if (of.length < minimum) return null;
  const proposed = selection.initial === undefined
    ? []
    : idArray(evaluateExpression(selection.initial, context), "Move selection initial");
  return {
    select: {
      field: selection.field,
      of,
      minimum,
      maximum,
      ...(selection.label === undefined ? {} : { label: selection.label }),
    },
    proposed,
  };
}

function evaluatedMove(
  move: CoreActionMove,
  id: EntityId,
  actor: SeatId,
  context: ExpressionContext,
): Move | null {
  assertMoveType(move);
  const payload: JsonObject = {};
  for (const [key, expression] of Object.entries(move.payload)) {
    const value = evaluateExpression(expression, context);
    // An authored __proto__ key is data, never a prototype setter.
    if (key === "__proto__") {
      Object.defineProperty(payload, key, {
        value, enumerable: true, configurable: true, writable: true,
      });
    } else {
      payload[key] = value;
    }
  }
  let select: MoveSelection | undefined;
  if (move.select !== undefined) {
    if (Object.prototype.hasOwnProperty.call(move.payload, move.select.field)) {
      throw new Error("Move selection field may not also be in payload.");
    }
    const evaluated = evaluateSelection(move.select, context);
    if (evaluated === null) return null;
    select = evaluated.select;
    const proposed = normalizeSelectionIds(select, evaluated.proposed) ?? evaluated.proposed;
    if (select.field === "__proto__") {
      Object.defineProperty(payload, select.field, {
        value: proposed, enumerable: true, configurable: true, writable: true,
      });
    } else {
      payload[select.field] = proposed;
    }
  }
  return {
    id,
    type: move.type,
    ...(move.label === undefined ? {} : { label: move.label }),
    actor,
    ...(select === undefined ? {} : { select }),
    payload,
  };
}

export function generateMoves(
  source: MoveSource,
  actor: SeatId,
  context: ExpressionContext,
): Move[] {
  if (context.state.seats.filter((seat) => seat.id === actor).length !== 1) {
    throw new Error(`Actor "${actor}" must identify exactly one seat.`);
  }

  const result: Move[] = [];
  const moveContext: ExpressionContext = { ...context, expressionCache: new ExpressionCache() };
  source.moves.forEach((move, index) => {
    const evaluated = evaluatedMove(move, `${source.id}:${index}`, actor, moveContext);
    if (evaluated !== null) result.push(evaluated);
  });
  const generated = source.generatedMoves;
  if (generated === undefined) return result;

  const items = evaluateItems(generated.of, moveContext);
  assertMoveType(generated.move);
  items.forEach((item, index) => {
    const evaluated = evaluatedMove(
      generated.move,
      `${source.id}:generated:${index}`,
      actor,
      withItem(moveContext, item),
    );
    if (evaluated !== null) result.push(evaluated);
  });
  return result;
}
