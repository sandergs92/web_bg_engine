import { describe, expect, it } from "vitest";

import { formatValue } from "../src/eventSentences.js";
import { createDefaultWorkspaceState } from "./fixtures/defaultProject.js";

describe("presentation values", () => {
  it("shows empty values as blank and booleans as yes or no", () => {
    const state = createDefaultWorkspaceState().canvasState;
    expect(formatValue(state, null)).toBe("");
    expect(formatValue(state, "")).toBe("");
    expect(formatValue(state, true)).toBe("yes");
    expect(formatValue(state, false)).toBe("no");
  });
});
