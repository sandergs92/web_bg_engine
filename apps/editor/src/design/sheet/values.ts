import type { AttributeType, JsonValue } from "@web-bg/engine";

export interface ParsedValue {
  value: JsonValue;
}

export function normalizedValue(text: string): string {
  return text.trim().toLocaleLowerCase().replace(/\s+/gu, " ");
}

/** Numbers remain whole numbers because the engine requires safe integers. */
export function parseNumberText(text: string): number | null {
  const value = text.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && Number.isSafeInteger(parsed) ? parsed : null;
}

export function parseBooleanText(text: string): boolean | null {
  const value = normalizedValue(text);
  if (value === "" || value === "no" || value === "false" || value === "0") return false;
  if (value === "yes" || value === "true" || value === "1") return true;
  return null;
}

export function valueFromText(
  text: string,
  type: AttributeType,
  optional = false,
): ParsedValue | null {
  if (optional && text.trim() === "") return { value: null };
  if (type === "string") return { value: text };
  if (type === "number") {
    if (text.trim() === "") return { value: 0 };
    const value = parseNumberText(text);
    return value === null ? null : { value };
  }
  if (type === "boolean") {
    const value = parseBooleanText(text);
    return value === null ? null : { value };
  }
  if (text.trim() === "") return { value: null };
  try {
    return { value: JSON.parse(text) as JsonValue };
  } catch {
    return null;
  }
}

export function valueToText(value: JsonValue): string {
  if (typeof value === "string") return value;
  if (value === null) return "";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return String(value);
  return JSON.stringify(value);
}

export function emptyValue(type: AttributeType): JsonValue {
  if (type === "number") return 0;
  if (type === "boolean") return false;
  if (type === "json") return null;
  return "";
}

/** Convert one stored value, or report that the new type cannot read it. */
export function convertValue(
  value: JsonValue,
  from: AttributeType,
  to: AttributeType,
  optional = false,
): { value: JsonValue; ok: boolean } {
  if (from === to) return { value, ok: true };
  if (value === null && optional) return { value: null, ok: true };
  if (to === "string") return { value: valueToText(value), ok: true };
  if (from === "boolean" && to === "number") return { value: value ? 1 : 0, ok: true };
  const parsed = valueFromText(valueToText(value), to);
  return parsed === null ? { value: emptyValue(to), ok: false } : { value: parsed.value, ok: true };
}
