import type { Expression, JsonValue } from "./types.js";

interface CachedValue {
  value: JsonValue;
}

const invariantByExpression = new WeakMap<Expression, boolean>();
let enabled = true;

// generateMoves has one fixed actor event, answer and parameter context. Only
// list items and eventCount's per-event loop change inside that scope.
const changingContextKinds = new Set(["item", "eventCount"]);

function containsChangingContext(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsChangingContext);
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (typeof record.kind === "string" && changingContextKinds.has(record.kind)) return true;
  // A literal is data, even when its JSON object happens to contain kind/item.
  if (record.kind === "literal") return false;
  return Object.values(record).some(containsChangingContext);
}

/** Internal test switch; the public engine entry point does not export it. */
export function setExpressionCacheEnabled(value: boolean): void {
  enabled = value;
}

export function expressionCacheEnabled(): boolean {
  return enabled;
}

/** Whether an expression is stable across the items of generated moves. */
export function expressionIsInvariant(expression: Expression): boolean {
  let invariant = invariantByExpression.get(expression);
  if (invariant === undefined) {
    invariant = !containsChangingContext(expression);
    invariantByExpression.set(expression, invariant);
  }
  return invariant;
}

function cacheable(value: JsonValue): boolean {
  return value === null || typeof value === "string" ||
    typeof value === "number" || typeof value === "boolean";
}

/** Values shared only by one state-stable expression evaluation. */
export class ExpressionCache {
  private readonly values = new WeakMap<Expression, CachedValue>();

  get(expression: Expression): CachedValue | undefined {
    if (!enabled) return undefined;
    return this.values.get(expression);
  }

  set(expression: Expression, value: JsonValue): void {
    if (enabled && cacheable(value)) this.values.set(expression, { value });
  }
}
