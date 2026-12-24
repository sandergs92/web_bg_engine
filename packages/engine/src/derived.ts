import type {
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

export function evaluateExpression(
  expression: Expression,
  _context: ExpressionContext,
): JsonValue {
  // The context remains part of the public API for later expression slices.
  void _context;
  switch (expression.kind) {
    case "literal":
      return cloneJson(safeNumber(expression.value, "Literal"));
    case "zoneCount":
    case "components":
    case "seats":
    case "currentPhase":
      throw new Error(`Expression "${expression.kind}" is not implemented.`);
    default: {
      const kind = (expression as { kind?: unknown }).kind;
      throw new Error(
        `Expression kind "${String(kind)}" is not implemented or unknown.`,
      );
    }
  }
}
