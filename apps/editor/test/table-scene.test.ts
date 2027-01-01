import { initializeGame, viewFor } from "@web-bg/engine";
import type {
  DerivedValueDefinition,
  GameState,
  JsonValue,
  Project,
  SeatId,
  Size,
} from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import { cardGame } from "../src/templates/index.js";
import { layoutTable } from "../src/table/layout.js";
import type { Box } from "../src/table/layout.js";
import { buildScene, hitTest } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";

const sizes: Size[] = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
];
const insets = { top: 56, right: 320, bottom: 72, left: 0 };
const measure = (text: string): number => text.length * 7;
const largeSize = required(sizes[0], "large size");

function required<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Missing ${label}`);
  return value;
}

function game(project = createDefaultProject(), count = 2): GameState {
  const layout = required(project.layouts[0], "sample layout");
  return structuredClone(initializeGame(project, layout.id, createDefaultSeats(count), 42).state);
}

function sceneFor(
  state: GameState,
  viewer: SeatId | null,
  size: Size,
  values?: Record<string, JsonValue>,
  includeTable = false,
): Scene {
  const view = viewer === null ? null : viewFor(state, viewer);
  const layout = layoutTable(state, { viewer, view, play: viewer !== null, includeTable });
  return buildScene({
    state,
    layout,
    view,
    viewer,
    values: values ?? view?.derivedValues ?? {},
    size,
    insets,
    camera: null,
    measure,
  });
}

function ofKind<K extends SceneItem["kind"]>(
  scene: Scene,
  kind: K,
): Extract<SceneItem, { kind: K }>[] {
  return scene.items.filter((item): item is Extract<SceneItem, { kind: K }> => item.kind === kind);
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function contains(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x - 0.001 &&
    inner.y >= outer.y - 0.001 &&
    inner.x + inner.width <= outer.x + outer.width + 0.001 &&
    inner.y + inner.height <= outer.y + outer.height + 0.001
  );
}

function hasEntityReference(value: unknown, id: string): boolean {
  if (typeof value === "string") return value === id || value.split(":").includes(id);
  if (Array.isArray(value)) return value.some((child) => hasEntityReference(child, id));
  if (typeof value !== "object" || value === null) return false;
  return Object.values(value).some((child) => hasEntityReference(child, id));
}

function checkScene(scene: Scene, state: GameState, viewer: SeatId | null, size: Size): void {
  const annotations = [
    ...ofKind(scene, "label"),
    ...ofKind(scene, "count"),
    ...ofKind(scene, "pin"),
  ];
  for (let left = 0; left < annotations.length; left += 1) {
    for (let right = left + 1; right < annotations.length; right += 1) {
      expect(
        intersects(
          required(annotations[left], "annotation").box,
          required(annotations[right], "annotation").box,
        ),
      ).toBe(false);
    }
  }
  for (const label of ofKind(scene, "label"))
    for (const piece of ofKind(scene, "piece"))
      if (label.zoneId !== piece.piece.zoneId) expect(intersects(label.box, piece.box)).toBe(false);
  if (scene.tray !== null)
    for (const piece of ofKind(scene, "piece").filter((item) => item.tray))
      expect(contains(scene.tray, piece.box)).toBe(true);
  for (const item of scene.items) {
    if (item.kind !== "zone" && item.kind !== "cell" && item.kind !== "piece") continue;
    if (item.kind === "zone" && item.tray) continue;
    if (item.kind === "piece" && item.tray) continue;
    expect(item.box.x).toBeGreaterThanOrEqual(insets.left - 0.001);
    expect(item.box.y).toBeGreaterThanOrEqual(insets.top - 0.001);
    expect(item.box.x + item.box.width).toBeLessThanOrEqual(size.width - insets.right + 0.001);
    expect(item.box.y + item.box.height).toBeLessThanOrEqual(size.height - insets.bottom + 0.001);
  }
  if (viewer === null) return;
  const view = viewFor(state, viewer);
  const visible = new Set(view.components.map((component) => component.id));
  const json = JSON.stringify(scene);
  for (const component of state.components) {
    if (visible.has(component.id)) continue;
    expect(hasEntityReference(scene, component.id)).toBe(false);
    const name = state.project.componentDefinitions.find(
      (definition) => definition.id === component.definitionId,
    )?.name;
    if (name !== undefined) expect(json).not.toContain(name);
  }
}

function literalDefinition(
  id: string,
  value: JsonValue,
  pins: NonNullable<DerivedValueDefinition["pins"]>,
  perSeat = false,
): DerivedValueDefinition {
  return {
    id,
    name: id,
    formula: { kind: "literal", value },
    sourceId: "source-rulebook",
    perSeat,
    pins,
  };
}

function rectangle(x: number, y: number, width: number, height: number): Box {
  return { x, y, width, height };
}

describe("table scene", () => {
  it("keeps a hidden card's picture symbol out of the scene", () => {
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((piece) => piece.id === "card");
    if (card === undefined) throw new Error("Missing card fixture");
    card.icons.push({
      id: "hidden-symbol",
      name: "Hidden picture",
      picture: "asset:hidden-picture",
      effectTemplateId: null,
      actionId: null,
      parameters: {},
    });
    project.assets = [{
      id: "hidden-picture",
      name: "Hidden picture",
      data: "data:image/png;base64,aGlkZGVu",
    }];
    const layout = project.cardLayouts?.[0];
    if (layout === undefined) throw new Error("Missing card layout fixture");
    layout.valueStyles = { rank: { "7": { symbol: "asset:hidden-picture" } } };
    const state = game(project);
    const scene = sceneFor(state, "s2", largeSize);
    expect(JSON.stringify(scene)).not.toContain("hidden-picture");
    expect(JSON.stringify(scene)).not.toContain("Hidden picture");
  });
  it("shows a cut name in full to the right of its zone, with its icon and count behind it", () => {
    const state = game(cardGame());
    const pile = required(
      state.project.zoneDefinitions.find((zone) => zone.name === "Draw pile"),
      "draw pile",
    );
    const discard = required(
      state.project.zoneDefinitions.find((zone) => zone.name === "Discard pile"),
      "discard pile",
    );
    if (pile.shape.kind !== "rectangle" || discard.shape.kind !== "rectangle") {
      throw new Error("Expected rectangles.");
    }
    pile.name = "A pile with a long name";
    pile.shownInPlay = false;
    discard.shape.x = 600;
    const scene = sceneFor(state, null, largeSize, {}, true);
    const label = required(
      ofKind(scene, "label").find((item) => item.full === pile.name),
      "label",
    );
    const zone = required(
      ofKind(scene, "zone").find((item) => item.zoneId === label.zoneId),
      "zone",
    );
    const count = required(
      ofKind(scene, "count").find((item) => item.zoneId === label.zoneId),
      "count",
    );
    const icon = required(label.iconBox, "icon");
    expect(label.text).toBe(pile.name);
    expect(label.box.x).toBeCloseTo(zone.box.x);
    expect(icon.x).toBeGreaterThanOrEqual(label.box.x + label.box.width);
    expect(count.box.x).toBeGreaterThanOrEqual(icon.x + icon.width);

    discard.shape.x = 125;
    const close = ofKind(sceneFor(state, null, largeSize, {}, true), "label").find(
      (item) => item.full === pile.name,
    );
    expect(close?.text.endsWith("…")).toBe(true);
  });

  it("keeps drawing order and IDs stable", () => {
    const project = createDefaultProject();
    const grid = required(
      project.zoneDefinitions.find((definition) => definition.id === "grid"),
      "grid definition",
    );
    grid.grid = { rows: 2, columns: 2 };
    const state = game(project);
    const first = sceneFor(state, null, largeSize);
    const second = sceneFor(state, null, largeSize);
    expect(second.items.map((item) => item.id)).toEqual(first.items.map((item) => item.id));
    const layout = layoutTable(state, { viewer: null, view: null, play: false });
    expect(ofKind(first, "zone").map((item) => item.zoneId)).toEqual(
      layout.zones.filter((zone) => !zone.tray).map((zone) => zone.zoneId),
    );
    expect(ofKind(first, "cell").map((item) => item.id)).toContain("cell:grid:0:0");
    for (const item of first.items) expect(item.id).not.toBe("");
  });

  it("ellipsis and collision removal keep the larger zone label", () => {
    const project = createDefaultProject();
    const pool = required(
      project.zoneDefinitions.find((definition) => definition.id === "pool"),
      "pool definition",
    );
    const stack = required(
      project.zoneDefinitions.find((definition) => definition.id === "stack"),
      "stack definition",
    );
    const longName = "A very long pool name ".repeat(8);
    pool.name = longName;
    if (pool.shape.kind === "rectangle") Object.assign(pool.shape, { width: 120, height: 100 });
    if (stack.shape.kind === "rectangle")
      Object.assign(stack.shape, { x: 10, y: 10, width: 60, height: 100 });
    const state = game(project);
    const scene = sceneFor(state, null, largeSize);
    const poolLabel = ofKind(scene, "label").find((item) => item.zoneId === "pool");
    expect(poolLabel?.full).toBe(longName);
    expect(poolLabel?.text.endsWith("…")).toBe(true);
    expect(ofKind(scene, "label").some((item) => item.zoneId === "stack")).toBe(false);
  });

  it("never fits a table card taller than 240 pixels", () => {
    const scene = sceneFor(game(cardGame()), null, largeSize);
    for (const piece of ofKind(scene, "piece")) {
      expect(piece.box.height).toBeLessThanOrEqual(240);
    }
  });

  it("lets zone names use free space without reaching another annotation", () => {
    const scene = sceneFor(game(cardGame()), null, largeSize, undefined, true);
    const labels = ofKind(scene, "label");
    expect(labels.find((item) => item.zoneId === "draw-pile")?.text).toBe("Draw pile");
    expect(labels.find((item) => item.zoneId === "discard-pile")?.text).toBe("Discard pile");
    for (const [index, first] of labels.entries()) {
      for (const second of labels.slice(index + 1)) {
        expect(intersects(first.box, second.box)).toBe(false);
      }
    }
  });

  it("omits a name when its strip has less than 24 pixels", () => {
    const project = createDefaultProject();
    const stack = required(
      project.zoneDefinitions.find((definition) => definition.id === "stack"),
      "stack definition",
    );
    if (stack.shape.kind === "rectangle") stack.shape.width = 20;
    const scene = sceneFor(game(project), null, largeSize);
    expect(ofKind(scene, "label").some((item) => item.zoneId === "stack")).toBe(false);
    expect(ofKind(scene, "count").some((item) => item.zoneId === "stack")).toBe(true);
  });

  it("shows scalar, outOf, null, component, and per-seat pins", () => {
    const state = game();
    const zonePin = (zoneId: string, label: string, outOf?: string) => [
      {
        target: { kind: "zone" as const, zoneId },
        label,
        ...(outOf === undefined ? {} : { outOf }),
      },
    ];
    state.project.derivedValues.push(
      literalDefinition("number", 12, zonePin("stack", "Number")),
      literalDefinition("total", 20, []),
      literalDefinition("ratio", 30, zonePin("stack", "Ratio", "total")),
      literalDefinition("low", -5, zonePin("stack", "Low", "total")),
      literalDefinition("nothing", null, zonePin("stack", "Nothing")),
      literalDefinition("boolean", true, zonePin("stack", "Boolean")),
      literalDefinition("cardPin", 7, [
        { target: { kind: "component", componentDefinitionId: "card" }, label: "Card" },
      ]),
    );
    const scene = sceneFor(state, null, largeSize, {
      number: 12,
      total: 20,
      ratio: 30,
      low: -5,
      nothing: null,
      boolean: true,
      cardPin: 7,
    });
    const pins = ofKind(scene, "pin");
    expect(pins.find((pin) => pin.valueId === "number")?.text).toBe("12");
    expect(pins.find((pin) => pin.valueId === "ratio")).toMatchObject({
      text: "30 / 20",
      part: 1,
    });
    expect(pins.find((pin) => pin.valueId === "low")?.part).toBe(0);
    expect(pins.some((pin) => pin.valueId === "nothing")).toBe(false);
    expect(pins.find((pin) => pin.valueId === "boolean")?.text).toBe("yes");
    expect(pins.find((pin) => pin.valueId === "cardPin")?.id).toBe("pin:cardPin:0:card");

    state.project.derivedValues.push(
      literalDefinition("handValue", 1, zonePin("hand", "Hand value"), true),
    );
    const handScene = sceneFor(state, "s2", largeSize, {
      "handValue::s1": 1,
      "handValue::s2": 2,
    });
    const handPin = ofKind(handScene, "pin").find((pin) => pin.valueId === "handValue");
    expect(handPin?.id).toBe("pin:handValue:0:hand::s2");
    expect(handPin?.text).toBe("2");
  });

  it("marks component lists and cell lists with and without a line", () => {
    const project = createDefaultProject();
    const grid = required(
      project.zoneDefinitions.find((definition) => definition.id === "grid"),
      "grid definition",
    );
    grid.grid = { rows: 3, columns: 3 };
    const state = game(project);
    const winning: DerivedValueDefinition = {
      ...literalDefinition("winning", [], []),
      highlight: true,
    };
    const components: DerivedValueDefinition = {
      ...literalDefinition("components", [], []),
      highlight: true,
    };
    const plainCells: DerivedValueDefinition = {
      ...literalDefinition("plainCells", [], []),
      highlight: { zoneId: "grid" },
    };
    state.project.derivedValues.push(winning, components, plainCells);
    const values: Record<string, JsonValue> = {
      winning: [
        [
          { zoneId: "grid", cell: { row: 0, column: 0 } },
          { zoneId: "grid", cell: { row: 0, column: 1 } },
          { zoneId: "grid", cell: { row: 0, column: 2 } },
        ],
        [
          { zoneId: "grid", cell: { row: 1, column: 0 } },
          { zoneId: "grid", cell: { row: 1, column: 1 } },
          { zoneId: "grid", cell: { row: 2, column: 2 } },
        ],
      ],
      components: ["die", "unknown"],
      plainCells: [
        [
          { row: 0, column: 0 },
          { row: 0, column: 1 },
          { row: 0, column: 2 },
        ],
        [
          { row: 1, column: 0 },
          { row: 2, column: 2 },
        ],
      ],
    };
    const scene = sceneFor(state, null, largeSize, values);
    const marks = ofKind(scene, "mark");
    expect(marks).toHaveLength(5);
    expect(marks[0]?.line).not.toBeNull();
    expect(marks[1]?.line).toBeNull();
    expect(marks[2]?.boxes).toHaveLength(1);
    expect(marks[3]?.boxes).toHaveLength(3);
    expect(marks[3]?.line).not.toBeNull();
    expect(marks[4]?.boxes).toHaveLength(2);
    expect(marks[4]?.line).toBeNull();
  });

  it("hit tests tray pieces, later pieces, cells, polygons, and ignores labels", () => {
    const box = rectangle(60, 60, 50, 50);
    const piece = (id: string, tray: boolean): SceneItem => ({
      kind: "piece",
      id: `piece:${id}`,
      piece: {
        key: id,
        componentId: id,
        zoneId: "zone",
        box,
        face: "front",
        cell: null,
        back: null,
      },
      box,
      tray,
    });
    const first = piece("first", false);
    const second = piece("second", false);
    const tray = piece("tray", true);
    const zone: SceneItem = {
      kind: "zone",
      id: "zone:zone",
      zoneId: "zone",
      polygon: [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 200 },
        { x: 0, y: 200 },
      ],
      box: rectangle(0, 0, 200, 200),
      tray: false,
      hidden: false,
      count: 2,
    };
    const cell: SceneItem = {
      kind: "cell",
      id: "cell:zone:0:0",
      zoneId: "zone",
      cell: { row: 0, column: 0 },
      box: rectangle(0, 0, 50, 50),
    };
    const label: SceneItem = {
      kind: "label",
      id: "label:zone",
      zoneId: "zone",
      text: "Label",
      full: "Label",
      box: rectangle(300, 300, 50, 20),
    };
    const camera = { scale: 1, x: 0, y: 0 };
    const scene: Scene = {
      items: [zone, cell, first, second, label, tray],
      camera,
      fit: camera,
      tray: null,
    };
    expect(hitTest(scene, { x: 80, y: 80 })).toBe(tray);
    expect(hitTest({ ...scene, items: [zone, cell, first, second, label] }, { x: 80, y: 80 })).toBe(
      second,
    );
    expect(hitTest(scene, { x: 25, y: 25 })).toBe(cell);
    expect(hitTest(scene, { x: 150, y: 150 })).toBe(zone);
    expect(hitTest(scene, { x: 310, y: 310 })).toBeNull();
  });

  it("keeps every other player's pinned value in the strip with four players", () => {
    const project = samples.find((sample) => sample.id === "dice-town")!.load();
    for (const size of sizes) {
      const state = game(project, 4);
      for (const viewer of state.seats.map((seat) => seat.id)) {
        const scene = sceneFor(state, viewer, size);
        const copies = ofKind(scene, "zone").filter(
          (item) => item.player !== undefined && item.zoneId.startsWith("town::"),
        );
        expect(copies).toHaveLength(3);
        const pins = ofKind(scene, "pin");
        const annotations = [...ofKind(scene, "label"), ...ofKind(scene, "count")];
        for (const copy of copies) {
          const pin = pins.find((item) => item.id === `pin:coinCount:0:${copy.zoneId}`);
          expect(pin, `${size.width}: ${copy.zoneId}`).toBeDefined();
          if (pin === undefined) continue;
          expect(pin.box.y).toBeLessThan(copy.box.y);
          expect(pin.box.x).toBeGreaterThanOrEqual(copy.box.x);
          expect(pin.box.x + pin.box.width).toBeLessThanOrEqual(copy.box.x + copy.box.width);
          expect(ofKind(scene, "count").some((item) => item.zoneId === copy.zoneId)).toBe(false);
          for (const annotation of annotations) {
            expect(intersects(pin.box, annotation.box)).toBe(false);
          }
          for (const other of pins) {
            if (other.id !== pin.id) expect(intersects(pin.box, other.box)).toBe(false);
          }
          for (const piece of ofKind(scene, "piece")) {
            if (piece.piece.zoneId !== copy.zoneId) {
              expect(intersects(pin.box, piece.box)).toBe(false);
            }
          }
        }
      }
    }
  });

  it("checks every sample, seat count, viewer, and canvas size", () => {
    for (const sample of samples) {
      const project: Project = sample.load();
      const range = project.seatRange ?? { minimum: 2, maximum: 2 };
      for (let count = range.minimum; count <= range.maximum; count += 1) {
        const state = game(project, count);
        const viewers: (SeatId | null)[] = [null, ...state.seats.map((seat) => seat.id)];
        for (const viewer of viewers)
          for (const size of sizes) checkScene(sceneFor(state, viewer, size), state, viewer, size);
      }
    }
  });
});
