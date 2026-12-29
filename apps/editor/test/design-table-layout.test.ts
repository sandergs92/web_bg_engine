import { initializeGame } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { buildScene } from "../src/table/scene.js";
import { layoutTable } from "../src/table/layout.js";

function game() {
  const project = createDefaultProject();
  const layout = project.layouts[0];
  if (layout === undefined) throw new Error("Missing default layout");
  return initializeGame(project, layout.id, createDefaultSeats(), 42).state;
}

describe("Design table layout", () => {
  it("chooses the seat whose per-player zones are shown", () => {
    const state = game();
    const first = layoutTable(state, {
      viewer: null,
      view: null,
      play: false,
      seat: "s1",
    });
    const second = layoutTable(state, {
      viewer: null,
      view: null,
      play: false,
      seat: "s2",
    });
    expect(first.zones.some((zone) => zone.zoneId === "hand::s1")).toBe(true);
    expect(first.zones.some((zone) => zone.zoneId === "hand::s2")).toBe(false);
    expect(second.zones.some((zone) => zone.zoneId === "hand::s2")).toBe(true);
    expect(second.zones.some((zone) => zone.zoneId === "hand::s1")).toBe(false);
  });

  it("marks helper zones and reserves their label icon in the scene", () => {
    const project = createDefaultProject();
    const pool = project.zoneDefinitions.find((zone) => zone.id === "pool");
    if (pool === undefined) throw new Error("Missing pool");
    pool.shownInPlay = false;
    const layout = project.layouts[0];
    if (layout === undefined) throw new Error("Missing default layout");
    const state = initializeGame(project, layout.id, createDefaultSeats(), 42).state;
    const table = layoutTable(state, { viewer: null, view: null, play: false });
    const scene = buildScene({
      state,
      layout: table,
      view: null,
      viewer: null,
      values: {},
      size: { width: 800, height: 600 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      camera: null,
      measure: (text, size) => text.length * size * 0.5,
    });
    expect(
      scene.items.find((item) => item.kind === "zone" && item.zoneId === "pool"),
    ).toMatchObject({ helper: true });
    const label = scene.items.find((item) => item.kind === "label" && item.zoneId === "pool");
    expect(label).toMatchObject({ helper: true });
    if (label?.kind !== "label") throw new Error("Missing helper label");
    expect(label.iconBox).toBeDefined();
  });

  it("keeps the helper icon even when a small zone has no room for its name", () => {
    const project = createDefaultProject();
    const pool = project.zoneDefinitions.find((zone) => zone.id === "pool");
    if (pool === undefined) throw new Error("Missing pool");
    pool.shownInPlay = false;
    if (pool.shape.kind !== "rectangle") throw new Error("Expected a rectangular pool");
    pool.shape.width = 10;
    pool.shape.height = 10;
    const layout = project.layouts[0];
    if (layout === undefined) throw new Error("Missing default layout");
    const state = initializeGame(project, layout.id, createDefaultSeats(), 42).state;
    const table = layoutTable(state, { viewer: null, view: null, play: false });
    const scene = buildScene({
      state,
      layout: table,
      view: null,
      viewer: null,
      values: {},
      size: { width: 800, height: 600 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      camera: null,
      measure: (text, size) => text.length * size * 0.5,
    });
    const label = scene.items.find((item) => item.kind === "label" && item.zoneId === "pool");
    if (label?.kind !== "label") throw new Error("Missing small helper label");
    expect(label.helper).toBe(true);
    expect(label.iconBox).toBeDefined();
  });
});
