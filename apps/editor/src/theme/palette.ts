import { tokens } from "./tokens.js";
import type { Scheme } from "./tokens.js";

export interface SeatPalette { fill: string; text: string }

export interface TablePalette {
  bg: string; surface: string; surface2: string; border: string;
  text: string; text2: string; accent: string; onAccent: string;
  legal: string; danger: string; table: string; zone: string; zoneLine: string;
  seats: SeatPalette[];
}

export function tablePalette(scheme: Scheme): TablePalette {
  const colors = tokens.schemes[scheme];
  return {
    bg: colors.bg, surface: colors.surface, surface2: colors.surface2, border: colors.border,
    text: colors.text, text2: colors.text2, accent: colors.accent, onAccent: colors.onAccent,
    legal: colors.legal, danger: colors.danger, table: colors.table, zone: colors.zone, zoneLine: colors.zoneLine,
    seats: tokens.seats[scheme].map((seat) => ({ ...seat })),
  };
}
