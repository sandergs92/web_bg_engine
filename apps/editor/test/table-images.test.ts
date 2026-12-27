import { afterEach, describe, expect, it, vi } from "vitest";
import { getImage, onImageLoaded } from "../src/table/draw/images.js";

class MockImage {
  static instances: MockImage[] = [];
  naturalWidth = 0;
  complete = false;
  src = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    MockImage.instances.push(this);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  MockImage.instances = [];
});

describe("table image cache", () => {
  it("shares a loaded image and notifies subscribers once", () => {
    vi.stubGlobal("Image", MockImage);
    const listener = vi.fn();
    const unsubscribe = onImageLoaded(listener);
    expect(getImage("test:loaded")).toBeNull();
    const image = MockImage.instances[0]!;
    image.naturalWidth = 100;
    image.complete = true;
    image.onload?.();
    expect(getImage("test:loaded")).toBe(image);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("keeps a failed image null without creating another request", () => {
    vi.stubGlobal("Image", MockImage);
    expect(getImage("test:failed")).toBeNull();
    const image = MockImage.instances[0]!;
    image.onerror?.();
    expect(getImage("test:failed")).toBeNull();
    expect(MockImage.instances).toHaveLength(1);
  });
});
