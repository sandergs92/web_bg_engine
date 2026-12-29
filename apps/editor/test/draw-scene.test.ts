import { initializeGame, TOKEN_SHAPES, viewFor } from "@web-bg/engine";
import type {
  ComponentDefinition,
  GameState,
  JsonValue,
  Project,
  SeatId,
  Size,
} from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import { drawDie } from "../src/table/draw/die.js";
import { drawScene, measureWith } from "../src/table/draw/index.js";
import type { Interaction } from "../src/table/draw/index.js";
import { drawToken, shade } from "../src/table/draw/token.js";
import { layoutTable } from "../src/table/layout.js";
import { buildScene } from "../src/table/scene.js";
import type { Scene } from "../src/table/scene.js";
import { tablePalette } from "../src/theme/palette.js";
import { fakeContext } from "./fakeContext.js";

const palette = tablePalette("light");
const size: Size = { width: 1120, height: 780 };
const insets = { top: 0, right: 0, bottom: 0, left: 0 };
const measure = (text: string, fontSize: number, bold: boolean): number =>
  text.length * fontSize * (bold ? 0.6 : 0.55);

function required<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Missing ${label}`);
  return value;
}

function game(project: Project, count = 2): GameState {
  const layout = required(project.layouts[0], "sample layout");
  return structuredClone(initializeGame(project, layout.id, createDefaultSeats(count), 42).state);
}

function sceneFor(
  state: GameState,
  viewer: SeatId | null,
  values?: Record<string, JsonValue>,
): Scene {
  const view = viewer === null ? null : viewFor(state, viewer);
  const layout = layoutTable(state, { viewer, view, play: viewer !== null });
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

function interaction(patch: Partial<Interaction> = {}): Interaction {
  return {
    selected: null,
    hovered: null,
    focused: null,
    legalPieces: new Set(),
    legalTargets: [],
    ...patch,
  };
}

function draw(scene: Scene, state: GameState, stateInteraction = interaction()) {
  const fake = fakeContext();
  drawScene(fake.context, scene, state, stateInteraction, palette);
  return fake;
}

function tokenDefinition(shape: (typeof TOKEN_SHAPES)[number]): ComponentDefinition {
  return {
    id: `token-${shape}`,
    type: "token",
    size: { width: 60, height: 80 },
    appearance: {
      kind: "token",
      shape,
      color: "red",
      customShape:
        shape === "custom"
          ? [
              { x: 0, y: 0 },
              { x: 60, y: 0 },
              { x: 30, y: 80 },
            ]
          : null,
    },
    quantity: null,
    states: [],
    attributes: [],
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function dieDefinition(sideCount = 6): ComponentDefinition {
  return {
    id: "die",
    type: "die",
    size: { width: 60, height: 60 },
    appearance: {
      kind: "die",
      sideCount,
      faces: Array.from({ length: sideCount }, (_, index) => ({
        id: `face-${index + 1}`,
        text: index === 0 ? "Ace" : `Face ${index + 1}`,
        icon: index === 0 ? "heart-icon" : null,
        value: sideCount === 6 ? index + 1 : null,
      })),
    },
    quantity: null,
    states: [],
    attributes: [],
    icons: [
      {
        id: "heart-icon",
        name: "heart",
        effectTemplateId: null,
        actionId: null,
        parameters: {},
      },
    ],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

describe("table drawing", () => {
  it("shades hexadecimal and named colours", () => {
    expect(shade("#000000", 0.5)).toBe("#808080");
    expect(shade("red", -0.5)).toBe("#800000");
  });

  it("draws every token shape inside its box and strokes cross and ring", () => {
    for (const shape of TOKEN_SHAPES) {
      const definition = tokenDefinition(shape);
      const appearance = required(definition.appearance, `${shape} appearance`);
      if (appearance.kind !== "token") throw new Error("Expected a token");
      const fake = fakeContext();
      const box = { x: 10, y: 20, width: 60, height: 80 };
      drawToken(fake.context, { appearance, box, palette });
      expect(fake.calls.some((call) => call.name === "fill" || call.name === "stroke")).toBe(true);
      expect(
        fake.calls.some(
          (call) =>
            call.name === "rect" &&
            call.args[0] === box.x &&
            call.args[1] === box.y &&
            call.args[2] === box.width &&
            call.args[3] === box.height,
        ),
      ).toBe(true);
      if (shape === "cross" || shape === "ring") {
        expect(fake.calls.some((call) => call.name === "fill")).toBe(false);
        expect(
          fake.writes.some((write) => write.name === "lineWidth" && write.value === 60 * 0.18),
        ).toBe(true);
      }
    }
  });

  it("uses die pips, the current face, and authored text or symbols", () => {
    const definition = dieDefinition();
    const four = fakeContext();
    const box = { x: 0, y: 0, width: 60, height: 60 };
    drawDie(four.context, { definition, state: "face-4", box, palette });
    expect(four.calls.filter((call) => call.name === "arc")).toHaveLength(4);
    const ace = fakeContext();
    drawDie(ace.context, { definition, state: "face-1", box, palette });
    expect(ace.calls.filter((call) => call.name === "arc")).toHaveLength(1);
    const textDefinition = dieDefinition(4);
    const text = fakeContext();
    drawDie(text.context, { definition: textDefinition, state: "face-1", box, palette });
    expect(text.texts.some((entry) => entry.text === "Ace")).toBe(false);
    expect(text.calls.some((call) => call.name === "fill")).toBe(true);
    const plain = fakeContext();
    drawDie(plain.context, {
      definition: { ...textDefinition, icons: [] },
      state: "face-2",
      box,
      palette,
    });
    expect(plain.texts.some((entry) => entry.text === "Face 2")).toBe(true);
  });

  it("never reads hidden Regicide component data or draws hidden card text", () => {
    const sample = required(
      samples.find((candidate) => candidate.id === "regicide"),
      "Regicide",
    );
    for (const viewer of ["s1", "s2"] as const) {
      const state = game(sample.load());
      const view = viewFor(state, viewer);
      const visible = new Set(view.components.map((component) => component.id));
      const hidden = state.components.filter((component) => !visible.has(component.id));
      expect(hidden.length).toBeGreaterThan(0);
      const scene = sceneFor(state, viewer);
      const hiddenScene: Scene = {
        ...scene,
        items: scene.items.filter(
          (item) => item.kind !== "piece" || item.piece.componentId === null,
        ),
      };
      const guarded = new Proxy(state, {
        get(target, property, receiver) {
          if (property === "components") {
            throw new Error("Hidden drawing read components");
          }
          if (property === "project") {
            return new Proxy(target.project, {
              get(project, key, projectReceiver) {
                if (key === "componentDefinitions" || key === "cardLayouts") {
                  throw new Error("Hidden drawing read definitions");
                }
                return Reflect.get(project, key, projectReceiver);
              },
            });
          }
          return Reflect.get(target, property, receiver);
        },
      });
      const fake = fakeContext();
      expect(() =>
        drawScene(fake.context, hiddenScene, guarded, interaction(), palette),
      ).not.toThrow();
      expect(fake.texts.some((entry) => entry.text === "Regicide")).toBe(false);
    }
  });

  it("dims other tray pieces and lifts and outlines the selected piece", () => {
    const sample = required(
      samples.find((candidate) => candidate.id === "regicide"),
      "Regicide",
    );
    const state = game(sample.load());
    const scene = sceneFor(state, "s1");
    const trayPieces = scene.items.filter(
      (item) => item.kind === "piece" && item.tray && item.piece.componentId !== null,
    );
    expect(trayPieces.length).toBeGreaterThan(1);
    const first = required(trayPieces[0], "first tray piece");
    if (first.kind !== "piece" || first.piece.componentId === null) {
      throw new Error("Expected a visible tray piece");
    }
    const fake = draw(
      scene,
      state,
      interaction({
        selected: first.piece.componentId,
        legalPieces: new Set([first.piece.componentId]),
      }),
    );
    expect(fake.writes.some((write) => write.name === "globalAlpha" && write.value === 0.6)).toBe(
      true,
    );
    expect(fake.calls.some((call) => call.name === "translate" && call.args[1] === -10)).toBe(true);
    expect(
      fake.writes.some((write) => write.name === "strokeStyle" && write.value === palette.accent),
    ).toBe(true);
    expect(fake.writes.some((write) => write.name === "lineWidth" && write.value === 3)).toBe(true);
  });

  it("draws legal target fills, hover emphasis, focus rings and marks", () => {
    const project = createDefaultProject();
    const grid = required(
      project.zoneDefinitions.find((definition) => definition.id === "grid"),
      "grid definition",
    );
    grid.grid = { rows: 3, columns: 3 };
    const state = game(project);
    const scene = sceneFor(state, null);
    const cell = required(
      scene.items.find((item) => item.kind === "cell" && item.zoneId === "grid"),
      "grid cell",
    );
    if (cell.kind !== "cell") throw new Error("Expected a cell");
    const markedScene: Scene = {
      ...scene,
      items: [
        ...scene.items,
        {
          kind: "mark",
          id: "mark:test",
          boxes: [cell.box],
          line: [
            { x: cell.box.x, y: cell.box.y },
            { x: cell.box.x + cell.box.width, y: cell.box.y + cell.box.height },
          ],
        },
      ],
    };
    const fake = draw(
      markedScene,
      state,
      interaction({
        hovered: "cell:grid:0:0",
        focused: "cell:grid:0:0",
        legalTargets: [
          { zoneId: "grid", cell: { row: 0, column: 0 } },
          { zoneId: "pool", cell: null },
        ],
      }),
    );
    expect(fake.writes.some((write) => write.name === "globalAlpha" && write.value === 0.28)).toBe(
      true,
    );
    expect(fake.writes.some((write) => write.name === "globalAlpha" && write.value === 0.14)).toBe(
      true,
    );
    expect(
      fake.writes.some((write) => write.name === "strokeStyle" && write.value === palette.legal),
    ).toBe(true);
    expect(
      fake.writes.some((write) => write.name === "strokeStyle" && write.value === palette.accent),
    ).toBe(true);
    expect(fake.writes.some((write) => write.name === "lineWidth" && write.value === 4)).toBe(true);
    const quiet = draw(
      scene,
      state,
      interaction({
        quietTargets: true,
        legalTargets: [{ zoneId: "grid", cell: { row: 0, column: 0 } }],
      }),
    );
    expect(quiet.writes.some((write) => write.name === "globalAlpha" && write.value === 0.14)).toBe(
      false,
    );
    expect(quiet.calls.some((call) => call.name === "arc")).toBe(true);
    const quietHover = draw(
      scene,
      state,
      interaction({
        quietTargets: true,
        hovered: cell.id,
        legalTargets: [{ zoneId: "grid", cell: { row: 0, column: 0 } }],
      }),
    );
    expect(
      quietHover.writes.some((write) => write.name === "globalAlpha" && write.value === 0.28),
    ).toBe(true);
    const quietFocus = draw(
      scene,
      state,
      interaction({
        quietTargets: true,
        focused: cell.id,
        legalTargets: [{ zoneId: "grid", cell: { row: 0, column: 0 } }],
      }),
    );
    expect(
      quietFocus.writes.some((write) => write.name === "globalAlpha" && write.value === 0.14),
    ).toBe(true);
    const selected = draw(
      scene,
      state,
      interaction({
        selected: "piece",
        quietTargets: true,
        legalTargets: [{ zoneId: "grid", cell: { row: 0, column: 0 } }],
      }),
    );
    expect(
      selected.writes.some((write) => write.name === "globalAlpha" && write.value === 0.14),
    ).toBe(true);
    expect(scene.items.filter((item) => item.kind === "cell")).toHaveLength(9);
  });

  it("includes the pin label and bold value in its measured width", () => {
    const project = createDefaultProject();
    project.derivedValues.push({
      id: "score",
      name: "Score",
      formula: { kind: "literal", value: 12 },
      sourceId: "source-rulebook",
      pins: [{ target: { kind: "zone", zoneId: "stack" }, label: "Score", icon: "star" }],
    });
    const scene = sceneFor(game(project), null, { score: 12 });
    const pin = required(
      scene.items.find((item) => item.kind === "pin" && item.valueId === "score"),
      "score pin",
    );
    if (pin.kind !== "pin") throw new Error("Expected a pin");
    const needed = measure("Score", 13, false) + 6 + measure("12", 13, true) + 16 + 18 + 4;
    expect(pin.box.width).toBeGreaterThanOrEqual(needed);
  });

  it("measures with the interface font and leaves tray space below cards", () => {
    const fake = fakeContext();
    const measureWithContext = measureWith(fake.context);
    expect(measureWithContext("abc", 13, false)).toBe(measure("abc", 13, false));
    expect(
      fake.writes.some(
        (write) =>
          write.name === "font" &&
          String(write.value).includes("13px") &&
          String(write.value).includes("Inter"),
      ),
    ).toBe(true);
    const state = game(createDefaultProject());
    const scene = sceneFor(state, "s1");
    const tray = scene.tray;
    if (tray === null) throw new Error("Expected a tray");
    const pieces = scene.items.filter((item) => item.kind === "piece" && item.tray);
    expect(pieces.length).toBeGreaterThan(0);
    for (const piece of pieces) {
      if (piece.kind !== "piece") continue;
      expect(piece.box.y + piece.box.height).toBeLessThanOrEqual(tray.y + tray.height - 10 + 0.001);
    }
  });
});
