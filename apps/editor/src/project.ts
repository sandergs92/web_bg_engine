import type { Seat } from "@web-bg/engine";

export function createDefaultSeats(count = 2): Seat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: index === 0 ? "human" : "open",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}
