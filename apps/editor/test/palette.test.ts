import { describe, expect, it } from "vitest";
import { tablePalette } from "../src/theme/palette.js";
import { cssVariablesResolver, theme } from "../src/theme/theme.js";
import { tokens } from "../src/theme/tokens.js";
import type { Scheme } from "../src/theme/tokens.js";

function luminance(hex: string): number {
  const matches = hex.match(/[\da-f]{2}/gi);
  if (matches?.length !== 3) throw new Error(`Invalid colour: ${hex}`);
  const [r, g, b] = matches.map((channel) => {
    const value = Number.parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const foregrounds = ["text", "text2", "accent", "legal", "danger"] as const;
const backgrounds = ["bg", "surface", "surface2", "table", "zone"] as const;
const variablePairs = [
  ["bg", "--bg"], ["surface", "--surface"], ["surface2", "--surface-2"],
  ["border", "--border"], ["text", "--text"], ["text2", "--text-2"],
  ["accent", "--accent"], ["onAccent", "--on-accent"], ["legal", "--legal"],
  ["danger", "--danger"], ["table", "--table"], ["zone", "--zone"], ["zoneLine", "--zone-line"],
] as const;

describe("canvas palette", () => {
  it.each<Scheme>(["light", "dark"])("meets WCAG AA in the %s scheme", (scheme) => {
    const palette = tablePalette(scheme);
    for (const foreground of foregrounds) {
      for (const background of backgrounds) {
        expect(contrast(palette[foreground], palette[background]), `${scheme}: ${foreground} on ${background}`)
          .toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(palette.onAccent, palette.accent)).toBeGreaterThanOrEqual(4.5);
    for (const [index, seat] of palette.seats.entries()) {
      expect(contrast(seat.text, seat.fill), `${scheme} seat ${index + 1}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("follows the system setting for reduced motion", () => {
    expect(theme.respectReducedMotion).toBe(true);
  });

  it("uses the token values for CSS variables and canvas colours", () => {
    const resolved = cssVariablesResolver();
    for (const scheme of ["light", "dark"] as const) {
      const palette = tablePalette(scheme);
      for (const [key, variable] of variablePairs) {
        expect(resolved[scheme][variable]).toBe(palette[key]);
      }
      expect(resolved[scheme]["--mantine-color-body"]).toBe("var(--bg)");
      expect(resolved[scheme]["--mantine-color-text"]).toBe("var(--text)");
      expect(resolved[scheme]["--mantine-color-default-border"]).toBe("var(--border)");
      expect(resolved[scheme]["--mantine-color-primary-6"]).toBe(palette.accent);
      expect(palette.seats).toEqual(tokens.seats[scheme]);
      for (const [name, shadow] of Object.entries(tokens.elevation[scheme])) {
        expect(resolved[scheme][`--${name}`]).toBe(shadow);
      }
    }
    for (const [index, value] of Object.values(tokens.spacing).entries()) {
      expect(resolved.variables[`--s${index + 1}`]).toBe(value);
    }
  });
});
