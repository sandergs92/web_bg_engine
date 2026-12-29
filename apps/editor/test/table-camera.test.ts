import { describe, expect, it } from "vitest";
import { fitCamera, panBy, toScreen, toWorld, zoomAt } from "../src/table/camera.js";

const insets = { top: 10, right: 20, bottom: 30, left: 40 };

describe("table camera", () => {
  it("fits and centres content in the inset area", () => {
    const camera = fitCamera(
      { x: 10, y: 20, width: 100, height: 50 },
      { width: 500, height: 400 },
      insets,
    );
    const screen = toScreen(camera, { x: 10, y: 20, width: 100, height: 50 });
    expect(screen.x + screen.width / 2).toBeCloseTo(40 + (500 - 40 - 20) / 2);
    expect(screen.y + screen.height / 2).toBeCloseTo(10 + (400 - 10 - 30) / 2);
    expect(screen.width).toBeLessThanOrEqual(500 - 40 - 20 - 48 + 1e-8);
    expect(screen.height).toBeLessThanOrEqual(400 - 10 - 30 - 48 + 1e-8);
  });

  it("caps a card at 240 pixels only when card height is supplied", () => {
    const content = { x: 0, y: 0, width: 100, height: 100 };
    const size = { width: 1000, height: 1000 };
    const zero = { top: 0, right: 0, bottom: 0, left: 0 };
    const uncapped = fitCamera(content, size, zero);
    const capped = fitCamera(content, size, zero, 100);
    expect(capped.scale).toBe(2.4);
    expect(toScreen(capped, content).height).toBe(240);
    expect(fitCamera(content, size, zero).scale).toBe(uncapped.scale);
  });

  it("keeps a positive scale for tiny canvases and zero-sized content", () => {
    for (const size of [
      { width: 1, height: 1 },
      { width: 0, height: 0 },
    ]) {
      const camera = fitCamera({ x: 0, y: 0, width: 100, height: 100 }, size, insets);
      expect(camera.scale).toBeGreaterThan(0);
      expect(Number.isFinite(camera.scale)).toBe(true);
    }
    expect(
      fitCamera({ x: 0, y: 0, width: 0, height: 0 }, { width: 100, height: 100 }, insets).scale,
    ).toBeGreaterThan(0);
  });

  it("round trips world and screen coordinates and pans", () => {
    const camera = fitCamera(
      { x: 0, y: 0, width: 100, height: 100 },
      { width: 400, height: 300 },
      insets,
    );
    const point = { x: 123, y: 234 };
    const screen = toScreen(camera, { ...point, width: 0, height: 0 });
    const world = toWorld(camera, screen);
    expect(world.x).toBeCloseTo(point.x);
    expect(world.y).toBeCloseTo(point.y);
    expect(panBy(camera, 7, -9)).toEqual({ ...camera, x: camera.x + 7, y: camera.y - 9 });
  });

  it("zooms around the cursor and clamps to one quarter through four times fit", () => {
    const fit = fitCamera(
      { x: 0, y: 0, width: 100, height: 100 },
      { width: 400, height: 300 },
      insets,
    );
    const camera = { ...fit, scale: fit.scale * 2, x: fit.x + 13, y: fit.y - 7 };
    const point = { x: 200, y: 150 };
    const world = toWorld(camera, point);
    const zoomed = zoomAt(camera, 1.5, point, fit);
    expect(toWorld(zoomed, point)).toEqual(world);
    expect(zoomAt(camera, 0, point, fit).scale).toBeCloseTo(fit.scale * 0.25);
    expect(zoomAt(camera, 100, point, fit).scale).toBeCloseTo(fit.scale * 4);
  });
});
