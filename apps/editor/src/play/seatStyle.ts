import type { CSSProperties } from "react";
import { tokens } from "../theme/tokens.js";
import type { Scheme } from "../theme/tokens.js";
import type { GameState } from "@web-bg/engine";

export function seatAvatar(state: GameState, index: number): string {
  const initials = state.seats.map((seat) => seat.displayName.slice(0, 1).toUpperCase());
  const unique = initials.every((initial, position) => initials.indexOf(initial) === position);
  return unique ? (initials[index] ?? String(index + 1)) : String(index + 1);
}

export function seatStyle(index: number, scheme: Scheme): CSSProperties {
  const colours = tokens.seats[scheme];
  const colour = colours[index % colours.length]!;
  return {
    "--seat-fill": colour.fill,
    "--seat-text": colour.text,
  } as CSSProperties;
}
