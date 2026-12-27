import type { GameState, JsonValue, PlayerView, SeatId } from "@web-bg/engine";
import { formatValue } from "../eventSentences.js";

export interface PlayerValue {
  key: string;
  label: string;
  value: JsonValue;
  text: string;
}

/** Per-seat values are read only from the viewer's redacted derived-value map. */
export function perSeatValues(
  state: GameState,
  seatId: SeatId,
  view: PlayerView,
  includeHelpers: boolean,
): PlayerValue[] {
  const values = view.derivedValues ?? {};
  const result: PlayerValue[] = [];
  for (const definition of state.project.derivedValues) {
    if (definition.perSeat !== true) continue;
    if (definition.audience === "helper" && !includeHelpers) continue;
    if ((definition.pins?.length ?? 0) > 0) continue;
    const key = `${definition.id}::${seatId}`;
    if (!Object.hasOwn(values, key)) continue;
    const value = values[key] ?? null;
    result.push({
      key,
      label: definition.name,
      value,
      text: formatValue(state, value, { visible: view }),
    });
  }
  return result;
}
