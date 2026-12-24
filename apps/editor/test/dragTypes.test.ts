import { describe, expect, it, vi } from "vitest";
import { COMPONENT_MIME, readComponentDrag, writeComponentDrag } from "../src/dragTypes.js";

function transfer(initial = "") {
  let value = initial;
  return {
    effectAllowed: "none",
    setData: vi.fn((_type: string, next: string) => { value = next; }),
    getData: vi.fn(() => value),
  } as unknown as DataTransfer;
}

describe("component drag data", () => {
  it("writes a trimmed ID with copy effect and reads it back", () => {
    const dataTransfer = transfer();
    writeComponentDrag(dataTransfer, "  token  ");
    expect(dataTransfer.setData).toHaveBeenCalledWith(COMPONENT_MIME, "token");
    expect(dataTransfer.effectAllowed).toBe("copy");
    expect(readComponentDrag(dataTransfer)).toBe("token");
    expect(COMPONENT_MIME).toBe("application/x-web-bg-component");
  });

  it("rejects a blank definition ID without writing data", () => {
    const dataTransfer = transfer();
    expect(() => writeComponentDrag(dataTransfer, " \t ")).toThrow(/nonempty/i);
    expect(dataTransfer.setData).not.toHaveBeenCalled();
  });

  it("returns null for missing and empty drag data", () => {
    for (const value of ["", "  \n "]) expect(readComponentDrag(transfer(value))).toBeNull();
  });
});
