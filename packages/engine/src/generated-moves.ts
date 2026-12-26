import {
  evaluateExpression,
  evaluateItems,
  withItem,
} from "./derived.js";
import type { ExpressionContext } from "./derived.js";
import type {
  CoreActionMove,
  EntityId,
  GeneratedMoves,
  JsonObject,
  Move,
  SeatId,
} from "./types.js";

export interface MoveSource {
  id: EntityId;
  moves: readonly CoreActionMove[];
  generatedMoves?: GeneratedMoves;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function assertMoveType(move: CoreActionMove): void {
  if (typeof move.type !== "string" || move.type.length === 0) {
    throw new Error("Move type must be a non-empty string.");
  }
  if ("label" in move && (typeof move.label !== "string" || move.label.length === 0)) {
    throw new Error("Move label must be a non-empty string.");
  }
}

function evaluatedMove(
  move: CoreActionMove,
  id: EntityId,
  actor: SeatId,
  context: ExpressionContext,
): Move {
  assertMoveType(move);
  const payload: JsonObject = {};
  for (const [key, expression] of Object.entries(move.payload)) {
    const value = cloneJson(evaluateExpression(expression, context));
    // An authored __proto__ key is data, never a prototype setter.
    Object.defineProperty(payload, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return {
    id,
    type: move.type,
    ...(move.label === undefined ? {} : { label: move.label }),
    actor,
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

  const result = source.moves.map((move, index) =>
    evaluatedMove(move, `${source.id}:${index}`, actor, context),
  );
  const generated = source.generatedMoves;
  if (generated === undefined) return result;

  const items = evaluateItems(generated.of, context);
  assertMoveType(generated.move);
  items.forEach((item, index) => {
    result.push(evaluatedMove(
      generated.move,
      `${source.id}:generated:${index}`,
      actor,
      withItem(context, item),
    ));
  });
  return result;
}
