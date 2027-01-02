import { initializeGame, viewFor } from "@web-bg/engine";
import type { ComponentInstance, GameState, Project, ZoneDefinition } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { createOpenPilesMapProject } from "./fixtures/openPilesMapProject.js";
import { visiblePieceIds, layoutTable } from "../src/table/layout.js";
import { buildScene } from "../src/table/scene.js";
import { readChoices } from "../src/play/choices.js";
import { openPileTitle } from "../src/table/stage/utils.js";

function rectangle(x: number, y: number, width: number, height: number) {
  return { kind: "rectangle" as const, x, y, width, height };
}

function instance(
  id: string,
  definitionId: string,
  zoneId: string,
  position: number,
  childZoneIds: string[] = [],
): ComponentInstance {
  return {
    id,
    definitionId,
    zoneId,
    position,
    cell: null,
    state: null,
    owner: "s1",
    attributes: [],
    childZoneIds,
  };
}

function hostedProject(): Project {
  const project = structuredClone(createDefaultProject());
  const base = project.componentDefinitions.find((definition) => definition.id === "card");
  if (base === undefined) throw new Error("Missing card");
  const lower = structuredClone(base);
  lower.id = "lower-host";
  lower.name = "Lower host";
  const top = structuredClone(base);
  top.id = "top-card";
  top.name = "Top card";
  project.componentDefinitions = [lower, top];
  const pile: ZoneDefinition = {
    id: "pile",
    name: "Pile",
    type: "stack",
    shape: rectangle(20, 20, 100, 100),
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "owner-only",
    owner: "s1",
    adjacency: [],
    topVisible: true,
  };
  const child: ZoneDefinition = {
    id: "child",
    name: "Child",
    type: "pool",
    shape: rectangle(150, 20, 100, 100),
    host: { kind: "component", componentId: "lower-host" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
  };
  const target: ZoneDefinition = {
    id: "target",
    name: "Target",
    type: "pool",
    shape: rectangle(300, 20, 100, 100),
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
  };
  project.zoneDefinitions = [pile, child, target];
  project.layouts = [
    {
      id: "layout",
      name: "Layout",
      zones: [
        {
          id: "pile",
          definitionId: "pile",
          seatId: null,
          componentIds: ["lower-host", "top-card"],
        },
        { id: "child", definitionId: "child", seatId: null, componentIds: [] },
        { id: "target", definitionId: "target", seatId: null, componentIds: [] },
      ],
      components: [
        instance("lower-host", "lower-host", "pile", 0, ["child"]),
        instance("top-card", "top-card", "pile", 1),
      ],
      setupScript: [],
    },
  ];
  project.coreActions = [];
  project.derivedValues = [];
  project.phases = [];
  project.standingRules = [];
  project.effectTemplates = [];
  project.seatRange = { minimum: 2, maximum: 2 };
  return project;
}

function game(project: Project): GameState {
  return structuredClone(
    initializeGame(project, project.layouts[0]!.id, createDefaultSeats(2), 42).state,
  );
}

function proofAction(
  moves: Project["coreActions"][number]["moves"],
): Project["coreActions"][number] {
  return {
    id: "move-lower",
    name: "Move lower",
    condition: { kind: "literal", value: true },
    cost: { kind: "literal", value: null },
    moves,
    effectTemplateId: null,
    budgetExempt: true,
    sourceId: "source-rulebook",
  };
}

function shown(state: GameState) {
  const view = viewFor(state, "s1");
  const layout = layoutTable(state, { viewer: "s1", view, play: true });
  const coveredPieces = new Set(
    state.components
      .filter(
        (component) =>
          component.zoneId === "pile" && !visiblePieceIds(state, layout).has(component.id),
      )
      .map((component) => component.id),
  );
  return {
    pieces: visiblePieceIds(state, layout),
    coveredPieces,
    zones: new Set(layout.zones.filter((zone) => !zone.hidden).map((zone) => zone.zoneId)),
  };
}

describe("open-pile layout, choices and geometry regressions", () => {
  it("does not lay out a child zone of a covered host", () => {
    const state = game(hostedProject());
    const layout = layoutTable(state, { viewer: "s1", view: viewFor(state, "s1"), play: true });
    expect(layout.zones.some((zone) => zone.zoneId === "child")).toBe(false);
    expect(JSON.stringify(layout)).not.toContain("child");
  });

  it("does not draw an other-place copy hosted on a covered open-pile card", () => {
    const project = hostedProject();
    const pile = project.zoneDefinitions.find((zone) => zone.id === "pile");
    const child = project.zoneDefinitions.find((zone) => zone.id === "child");
    if (pile === undefined || child === undefined) throw new Error("Missing hosted fixture");
    child.perSeat = true;
    child.otherPlaces = [{ x: 450, y: 20, width: 100, height: 100 }];
    const state = game(project);
    const layout = layoutTable(state, {
      viewer: "s1",
      view: viewFor(state, "s1"),
      play: true,
    });
    expect(layout.zones.some((zone) => zone.zoneId === "child::s2")).toBe(false);
    expect(JSON.stringify(layout)).not.toContain("child::s2");
  });

  it("offers covered lower cards only through Look through in free play and rules", () => {
    const free = game(hostedProject());
    const freeChoices = readChoices(free, "s1", shown(free));
    expect(freeChoices.buttons.some((button) => button.offTable === "lower-host")).toBe(false);
    expect(freeChoices.sources.has("lower-host")).toBe(true);
    expect(freeChoices.sources.has("top-card")).toBe(true);

    const project = hostedProject();
    project.coreActions = [
      {
        id: "move-lower",
        name: "Move lower",
        condition: { kind: "literal", value: true },
        cost: { kind: "literal", value: null },
        moves: [
          {
            type: "component.move",
            payload: {
              componentId: { kind: "literal", value: "lower-host" },
              toZoneId: { kind: "literal", value: "target" },
              position: { kind: "literal", value: null },
              cell: { kind: "literal", value: null },
            },
          },
        ],
        effectTemplateId: null,
        budgetExempt: true,
        sourceId: "source-rulebook",
      },
    ];
    const ruled = game(project);
    const choices = readChoices(ruled, "s1", shown(ruled));
    expect(
      choices.targetMoves.some((target) => target.move.payload.componentId === "lower-host"),
    ).toBe(false);
    expect(choices.sources.has("lower-host")).toBe(true);
    expect(choices.buttons.some((button) => button.offTable === "lower-host")).toBe(false);
  });

  it("keeps an authored move without a target available to the Look through row", () => {
    const project = hostedProject();
    project.coreActions = [
      {
        id: "flip-lower",
        name: "Flip lower",
        condition: { kind: "literal", value: true },
        cost: { kind: "literal", value: null },
        moves: [
          {
            type: "test.flip",
            payload: {
              componentId: { kind: "literal", value: "lower-host" },
            },
          },
        ],
        effectTemplateId: null,
        budgetExempt: true,
        sourceId: "source-rulebook",
      },
    ];
    const state = game(project);
    const choices = readChoices(state, "s1", shown(state));
    expect(choices.sources.has("lower-host")).toBe(false);
    expect(choices.buttons.some((button) => button.offTable === "lower-host")).toBe(true);
  });

  it("keeps a covered move to an undrawn target as its own row button", () => {
    const project = hostedProject();
    project.coreActions = [
      proofAction([
        {
          type: "component.move",
          payload: {
            componentId: { kind: "literal", value: "lower-host" },
            toZoneId: { kind: "literal", value: "target" },
            position: { kind: "literal", value: null },
            cell: { kind: "literal", value: null },
          },
        },
      ]),
    ];
    const target = project.zoneDefinitions.find((zone) => zone.id === "target");
    if (target === undefined) throw new Error("Missing target");
    target.shownInPlay = false;
    const state = game(project);
    const choices = readChoices(state, "s1", shown(state));
    expect(choices.sources.get("lower-host") ?? []).toHaveLength(0);
    expect(choices.buttons.filter((button) => button.offTable === "lower-host")).toHaveLength(1);
  });

  it("keeps different covered moves to one drawn place as separate row buttons", () => {
    const project = hostedProject();
    project.coreActions = [
      proofAction([
        {
          type: "component.move",
          label: "Put lower first",
          payload: {
            componentId: { kind: "literal", value: "lower-host" },
            toZoneId: { kind: "literal", value: "target" },
            position: { kind: "literal", value: null },
            cell: { kind: "literal", value: null },
          },
        },
        {
          type: "component.move",
          label: "Put lower at zero",
          payload: {
            componentId: { kind: "literal", value: "lower-host" },
            toZoneId: { kind: "literal", value: "target" },
            position: { kind: "literal", value: null },
            cell: { kind: "literal", value: null },
          },
        },
      ]),
    ];
    const state = game(project);
    const choices = readChoices(state, "s1", shown(state));
    const buttons = choices.buttons.filter((button) => button.offTable === "lower-host");
    expect(buttons.map((button) => button.label)).toEqual(["Put lower first", "Put lower at zero"]);
    expect(new Set(buttons.map((button) => button.move.id)).size).toBe(2);
    expect(
      choices.sources.get("lower-host")?.some((target) => target.zoneId === "target") ?? false,
    ).toBe(false);
  });

  it("keeps finite visible geometry for a one-millimetre region", () => {
    const project = createOpenPilesMapProject(2);
    const area = project.zoneDefinitions.find((zone) => zone.id === "area-1");
    if (area === undefined) throw new Error("Missing area");
    area.shape = {
      kind: "polygon",
      points: [
        { x: 30, y: 40 },
        { x: 200, y: 40 },
        { x: 200, y: 41 },
        { x: 30, y: 41 },
      ],
    };
    const state = game(project);
    const view = viewFor(state, "s1");
    const scene = buildScene({
      state,
      layout: layoutTable(state, { viewer: "s1", view, play: true }),
      view,
      viewer: "s1",
      values: {},
      size: { width: 1440, height: 900 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      camera: null,
      measure: (text, size, bold) => text.length * size * (bold ? 0.6 : 0.55),
    });
    const pieces = scene.items.filter(
      (item) => item.kind === "piece" && item.piece.zoneId === "area-1" && item.motionOnly !== true,
    );
    expect(pieces.length).toBeGreaterThan(0);
    for (const piece of pieces) {
      if (piece.kind !== "piece") continue;
      expect(Number.isFinite(piece.box.width)).toBe(true);
      expect(Number.isFinite(piece.box.height)).toBe(true);
      expect(piece.box.width).toBeGreaterThan(0);
      expect(piece.box.height).toBeGreaterThan(0);
    }
  });

  it("names an open pile after its zone, with the right number of cards", () => {
    expect(openPileTitle("Discard", 3)).toBe("Your discard pile, 3 cards");
    expect(openPileTitle("Discard pile", 1)).toBe("Your discard pile, 1 card");
    expect(openPileTitle("Discard", 2, false)).toBe("Your discard pile, 2 pieces");
    expect(openPileTitle("Discard", 1, false)).toBe("Your discard pile, 1 piece");
  });

  it("draws a pile of ten in a region as large as a pile of three", () => {
    const heightFor = (count: number): number => {
      const project = createOpenPilesMapProject(2);
      const initial = game(project);
      const pool = initial.zones.find((zone) => zone.definitionId === "area-1")!;
      const byDefinition = new Map<string, string[]>();
      for (const id of pool.componentIds) {
        const component = initial.components.find((candidate) => candidate.id === id)!;
        const ids = byDefinition.get(component.definitionId) ?? [];
        ids.push(id);
        byDefinition.set(component.definitionId, ids);
      }
      const kept = [...byDefinition.values()].flatMap((ids) => ids.slice(0, count));
      const state: GameState = {
        ...initial,
        zones: initial.zones.map((zone) =>
          zone.id === pool.id ? { ...zone, componentIds: kept } : zone,
        ),
        components: initial.components.filter(
          (component) => component.zoneId !== pool.id || kept.includes(component.id),
        ),
      };
      const view = viewFor(state, "s1");
      const scene = buildScene({
        state,
        layout: layoutTable(state, { viewer: "s1", view, play: true }),
        view,
        viewer: "s1",
        values: {},
        size: { width: 1440, height: 900 },
        insets: { top: 0, right: 0, bottom: 0, left: 0 },
        camera: null,
        measure: (text, size, bold) => text.length * size * (bold ? 0.6 : 0.55),
      });
      return Math.max(
        ...scene.items.flatMap((item) =>
          item.kind === "piece" && item.piece.zoneId === pool.id && item.piece.pileTop === true
            ? [item.box.height]
            : [],
        ),
      );
    };
    expect(heightFor(3)).toBeGreaterThan(0);
    expect(heightFor(10)).toBeCloseTo(heightFor(3), 5);
  });
});
