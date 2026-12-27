import type { Move } from "@web-bg/engine";

export function parsePlayMove(text: string): Move {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Malformed move JSON: ${message}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Move must be a non-array object.");
  }
  const candidate = parsed as Record<string, unknown>;
  for (const field of ["id", "type", "actor"] as const) {
    const value = candidate[field];
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new Error(`Move ${field} must be a nonempty string.`);
    }
  }
  if (
    typeof candidate.payload !== "object" ||
    candidate.payload === null ||
    Array.isArray(candidate.payload)
  ) {
    throw new Error("Move payload must be a non-array object.");
  }
  return candidate as unknown as Move;
}

export function validatePlayMoveText(text: string): string | null {
  try {
    parsePlayMove(text);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export function moveTemplate(actor: string, number: number): string {
  return JSON.stringify(
    {
      id: `move-${number}`,
      type: "component.move",
      actor,
      payload: { componentId: "token", toZoneId: "pool", position: null, cell: null },
    },
    null,
    2,
  );
}
