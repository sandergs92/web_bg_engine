import { afterEach, describe, expect, it, vi } from "vitest";

import { createDefaultProject } from "./fixtures/defaultProject.js";
import { getImage, onImageLoaded, setAssetSource } from "../src/table/draw/images.js";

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
  setAssetSource(null);
});

describe("table image cache", () => {
  it("shares a loaded image and notifies subscribers once", () => {
    vi.stubGlobal("Image", MockImage);
    const listener = vi.fn();
    const unsubscribe = onImageLoaded(listener);
    const url = "data:image/png;base64,bG9hZGVk";
    expect(getImage(url)).toBeNull();
    const image = MockImage.instances[0]!;
    image.naturalWidth = 100;
    image.complete = true;
    image.onload?.();
    expect(getImage(url)).toBe(image);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("keeps a failed image null without creating another request", () => {
    vi.stubGlobal("Image", MockImage);
    const url = "data:image/png;base64,ZmFpbGVk";
    expect(getImage(url)).toBeNull();
    const image = MockImage.instances[0]!;
    image.onerror?.();
    expect(getImage(url)).toBeNull();
    expect(MockImage.instances).toHaveLength(1);
  });

  it("never loads links, filenames, or missing assets", () => {
    vi.stubGlobal("Image", MockImage);
    const project = createDefaultProject();
    const data = "data:image/png;base64,cGljdHVyZQ==";
    project.assets = [{ id: "pic", name: "Picture", data }];
    setAssetSource(project);
    expect(getImage("https://example.test/picture.png")).toBeNull();
    expect(getImage("board.png")).toBeNull();
    expect(getImage("asset:missing")).toBeNull();
    expect(MockImage.instances).toHaveLength(0);
    expect(getImage("asset:pic")).toBeNull();
    expect(MockImage.instances).toHaveLength(1);
    expect(MockImage.instances[0]!.src).toBe(data);
    expect(getImage("data:image/svg+xml;base64,PHN2Zz4=")).toBeNull();
    expect(MockImage.instances).toHaveLength(2);
  });
});
