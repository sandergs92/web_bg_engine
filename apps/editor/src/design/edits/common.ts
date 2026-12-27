import type { EntityId, JsonValue } from "@web-bg/engine";

import { EditError } from "../edit.js";

/** Collect IDs so a new readable ID cannot collide with any project record. */
function collectIds(value: unknown, ids: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectIds(item, ids);
    return;
  }
  if (typeof value !== "object" || value === null) return;
  const record = value as Record<string, unknown>;
  if (typeof record.id === "string") ids.add(record.id);
  for (const item of Object.values(record)) collectIds(item, ids);
}

/** Make a readable, unique ID from a designer-supplied name. */
export function newId(project: unknown, base: string): string {
  const ids = new Set<string>();
  collectIds(project, ids);
  const slug =
    base
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "item";
  if (!ids.has(slug)) return slug;
  let suffix = 2;
  while (ids.has(`${slug}-${suffix}`)) suffix += 1;
  return `${slug}-${suffix}`;
}

export function requireOne<T extends { id: EntityId }>(
  items: readonly T[],
  id: EntityId,
  label: string,
): T {
  const matches = items.filter((item) => item.id === id);
  if (matches.length !== 1) {
    throw new EditError(`Choose one ${label} to edit.`);
  }
  return matches[0]!;
}

export function replaceById<T extends { id: EntityId }>(
  items: readonly T[],
  id: EntityId,
  replacement: T,
): T[] {
  return items.map((item) => (item.id === id ? replacement : item));
}

export function positiveNumber(value: number, message: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new EditError(message);
  return value;
}

export function wholeNumber(value: number, message: string, minimum = 0): number {
  if (!Number.isSafeInteger(value) || value < minimum) throw new EditError(message);
  return value;
}

export function defaultAttributeValue(type: "string" | "number" | "boolean" | "json"): JsonValue {
  if (type === "string") return "";
  if (type === "number") return 0;
  if (type === "boolean") return false;
  return null;
}
