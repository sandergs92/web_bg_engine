import { describe, expect, it } from "vitest";

import { customPoints } from "../src/table/draw/token.js";
import {
  customDelta,
  customPointFromScreen,
  defaultCustomShape,
  moveCustomPoints,
} from "../src/design/tokenShape.js";

const box = { x: 2, y: 2, width: 276, height: 276 };

describe("token free-shape geometry", () => {
  it("converts screen points and deltas back to millimetres", () => {
    const appearance = {
      kind: "token" as const,
      shape: "custom" as const,
      color: "green",
      customShape: [...defaultCustomShape],
    };
    const screen = customPoints(appearance, box);
    const model = customPointFromScreen(screen[1]!, defaultCustomShape, box);
    expect(model.x).toBeCloseTo(defaultCustomShape[1]!.x);
    expect(model.y).toBeCloseTo(defaultCustomShape[1]!.y);
    const delta = customDelta(defaultCustomShape, box, { x: 27.2, y: 13.6 });
    expect(delta.x).toBeCloseTo(2);
    expect(delta.y).toBeCloseTo(1);
  });

  it("moves points without changing the input", () => {
    const moved = moveCustomPoints(defaultCustomShape, { x: 1.25, y: -2.5 });
    expect(moved[0]).toEqual({ x: 1.25, y: -2.5 });
    expect(defaultCustomShape[0]).toEqual({ x: 0, y: 0 });
  });
});
