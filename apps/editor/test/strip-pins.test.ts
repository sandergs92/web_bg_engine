import { describe, expect, it } from "vitest";

import { pinItem, stripPinWidth } from "../src/table/pins.js";
import type { PinDraft, PinMode } from "../src/table/pins.js";

const measure = (text: string): number => text.length * 7;

function draft(): PinDraft {
  return {
    id: "pin:coins",
    valueId: "coins",
    label: "Coins",
    text: "3",
    icon: "coin",
    part: null,
  } as PinDraft;
}

describe("values in a label strip", () => {
  it.each([
    ["full", "Coins", "coin"],
    ["compact", "", "coin"],
    ["value", "", null],
  ] as const)("draws in %s mode only what its width has room for", (mode: PinMode, label, icon) => {
    const width = stripPinWidth(draft(), measure, mode);
    const item = pinItem(draft(), { x: 0, y: 0, width, height: 18 }, mode);
    expect(item.label).toBe(label);
    expect(item.icon).toBe(icon);
    expect(item.text).toBe("3");
  });

  it("gets narrower from mode to mode", () => {
    const widths = (["full", "compact", "value"] as const).map((mode) =>
      stripPinWidth(draft(), measure, mode),
    );
    expect(widths[0]).toBeGreaterThan(widths[1]!);
    expect(widths[1]).toBeGreaterThan(widths[2]!);
  });
});
