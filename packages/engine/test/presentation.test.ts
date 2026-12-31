// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  FACE_PATTERNS,
  initializeGame,
  SYMBOL_NAMES,
  TOKEN_SHAPES,
  validatePresentation,
} from "../src/index.js";
import type {
  CardFace,
  ComponentAppearance,
  ComponentDefinition,
  Project,
  Seat,
  ZoneDefinition,
} from "../src/index.js";

const source = { id: "source", title: "Source", version: "1", kind: "rulebook" as const };

function card(): ComponentDefinition {
  const front: CardFace = {
    layoutId: "cards", title: "Card", text: "Text", image: null, icons: [],
    fields: { rank: 1 },
    style: { background: "#ffffff", accent: "blue", pattern: "plain" },
  };
  return {
    id: "card", type: "card", name: "Card", size: { width: 10, height: 10 }, quantity: null,
    states: [{ id: "back", name: "Back", side: "back" }],
    attributes: [{ id: "rank", name: "Rank", type: "number", defaultValue: 1, audience: "helper" }],
    icons: [], traits: [], keywords: [], clauses: [],
    appearance: { kind: "card", front, back: { ...front, title: "Back", fields: {} } },
  };
}

function token(): ComponentDefinition {
  return {
    id: "token", type: "token", size: { width: 10, height: 10 }, quantity: null,
    states: [], attributes: [], icons: [], traits: [], keywords: [], clauses: [],
    appearance: { kind: "token", shape: "crown", color: "green", customShape: null },
  };
}

function zone(id: string, perSeat = false): ZoneDefinition {
  return {
    id, name: id, type: "stack",
    shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    host: { kind: "table" }, perSeat, roleGranted: null, visibility: "public",
    owner: null, adjacency: [], shownInPlay: false,
  };
}

function makeProject(): Project {
  return {
    id: "project", name: "Presentation", description: "Presentation validation",
    table: { width: 100, height: 100, snapGrid: null },
    rulebook: { markdown: "# Rules", version: "1", sources: [source] },
    componentDefinitions: [card(), token()],
    cardLayouts: [{
      id: "cards", name: "Cards",
      regions: [{
        id: "rank", kind: "field", x: 0, y: 0, width: 10, height: 5,
        fieldAttributeId: "rank",
        style: { size: 2, weight: "bold", align: "center", valign: "middle", rotate: 180, color: "#abcdef", colorBy: "rank", fill: true },
      }],
      valueStyles: { rank: { "1": { text: "One", symbol: "heart", color: "#abcdef" } } },
    }],
    zoneDefinitions: [
      { ...zone("shared"), shownInPlay: "whenNotEmpty" },
      zone("seats", true),
      { ...zone("grid"), type: "grid", grid: { rows: 1, columns: 1 } },
    ],
    layouts: [{
      id: "layout", name: "Layout",
      zones: [
        { id: "shared", definitionId: "shared", seatId: null, componentIds: ["card"] },
        { id: "seats", definitionId: "seats", seatId: null, componentIds: [] },
      ],
      components: [{
        id: "card", definitionId: "card", zoneId: "shared", position: 0, cell: null,
        state: null, owner: null, attributes: [], childZoneIds: [],
      }],
      setupScript: [],
    }],
    attributes: [], derivedValues: [
      {
        id: "base", name: "Base", formula: { kind: "literal", value: 1 }, sourceId: "source",
        perSeat: true, audience: "helper", highlight: { zoneId: "grid" },
      },
      {
        id: "total", name: "Total", formula: { kind: "literal", value: 2 }, sourceId: "source",
        perSeat: true, highlight: true,
        pins: [{ target: { kind: "zone", zoneId: "seats" }, label: "Total", icon: "star", outOf: "base" }],
      },
    ],
    coreActions: [], standingRules: [], phases: [], effectTemplates: [], vocabulary: [],
    scoring: { sourceId: "source", score: { kind: "literal", value: 1 }, endReason: "done", showScores: true, shared: true },
  };
}

const seats: Seat[] = [{ id: "s1", kind: "human", displayName: "Player 1", attributes: [] }];

function cardAppearance(project: Project): Extract<ComponentAppearance, { kind: "card" }> {
  return project.componentDefinitions[0]!.appearance as Extract<ComponentAppearance, { kind: "card" }>;
}

function tokenAppearance(project: Project): Extract<ComponentAppearance, { kind: "token" }> {
  return project.componentDefinitions[1]!.appearance as Extract<ComponentAppearance, { kind: "token" }>;
}

function record(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

function sample(name: string): Project {
  return JSON.parse(readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL(`../../../apps/editor/src/samples/${name}.json`, import.meta.url),
    "utf8",
  )) as Project;
}

describe("presentation data", () => {
  it("accepts every field, survives JSON, and initializes", () => {
    const project = makeProject();
    const restored = JSON.parse(JSON.stringify(project)) as Project;
    expect(() => validatePresentation(restored)).not.toThrow();
    const result = initializeGame(restored, "layout", seats, 7);
    expect(result.state.project).toEqual(restored);
    expect(result.state.project.derivedValues[1]?.pins?.[0]?.label).toBe("Total");
  });

  it("accepts coloured sides and cell names on a fixed grid", () => {
    const project = makeProject();
    const grid = project.zoneDefinitions.find((zone) => zone.id === "grid")!;
    grid.grid = { rows: 2, columns: 2, cells: "hex" };
    grid.sides = { top: "red", bottom: "#ff0000", left: "blue", right: "#0000ff" };
    grid.cellNames = { rows: "numbers", columns: "letters", fromBottom: true };
    expect(() => validatePresentation(project)).not.toThrow();
    expect(() => initializeGame(project, "layout", seats, 7)).not.toThrow();
  });

  it("accepts one to five places on a public per-player zone", () => {
    const project = makeProject();
    const seatZone = project.zoneDefinitions.find((zone) => zone.id === "seats")!;
    seatZone.otherPlaces = Array.from({ length: 5 }, (_, index) => ({
      x: index * 20,
      y: 30,
      width: 10,
      height: 10,
    }));
    expect(() => validatePresentation(project)).not.toThrow();
    expect(() => initializeGame(project, "layout", seats, 7)).not.toThrow();
  });

  it("accepts equal piles and state looks", () => {
    const project = makeProject();
    project.componentDefinitions[0]!.states[0]!.look = "faded";
    project.zoneDefinitions.find((zone) => zone.id === "seats")!.stackEqual = true;
    expect(() => validatePresentation(project)).not.toThrow();
    expect(() => initializeGame(project, "layout", seats, 7)).not.toThrow();
  });

  it("validates non-empty references on every authored rule kind", () => {
    const project = sample("regicide");
    project.standingRules.push({
      id: "standing",
      name: "Standing",
      condition: { kind: "literal", value: true },
      effectTemplateId: project.effectTemplates[0]!.id,
      sourceId: project.rulebook.sources[0]!.id,
      reference: "5.1",
    });
    const groups = [
      project.coreActions,
      project.standingRules,
      project.phases,
      project.derivedValues,
      project.effectTemplates,
    ];
    for (const rules of groups) {
      const rule = rules[0];
      if (rule === undefined) throw new Error("Missing rule fixture");
      rule.reference = "";
      expect(() => validatePresentation(project)).toThrow(/reference/);
      rule.reference = "5.1";
    }
    expect(() => validatePresentation(project)).not.toThrow();
  });

  it("allows a value style key supplied only by a face field", () => {
    const project = makeProject();
    project.componentDefinitions[0]!.attributes = [];
    expect(() => validatePresentation(project)).not.toThrow();
  });

  it("allows a card layout that no card uses yet", () => {
    const project = makeProject();
    project.cardLayouts!.push({ ...project.cardLayouts![0]!, id: "unused", name: "Unused" });
    expect(() => validatePresentation(project)).not.toThrow();
  });

  it("exports the editor's shared symbol, pattern, and token shape lists", () => {
    expect(SYMBOL_NAMES).toEqual([
      "heart", "diamond", "club", "spade", "star", "crown", "shield", "sword",
      "skull", "coin", "drop", "flame", "leaf", "bolt", "wheat", "cow", "bread",
      "cup", "gear", "factory", "fruit", "tower",
    ]);
    expect(FACE_PATTERNS).toEqual(["plain", "lattice", "stripes", "dots", "rays"]);
    expect(TOKEN_SHAPES).toEqual(["pawn", "meeple", "custom", "cross", "ring", "disc", "square", "cube", "cylinder", "crown"]);
  });

  const invalidCases: Array<[string, (project: Project) => void, RegExp]> = [
    ["empty component name", (p) => { p.componentDefinitions[0]!.name = ""; }, /Component "card" name/],
    ["invalid zone visibility", (p) => {
      Reflect.set(p.zoneDefinitions[0]!, "shownInPlay", "yes");
    }, /Zone "shared" shownInPlay/],
    ["sides without a fixed grid", (p) => {
      Reflect.set(p.zoneDefinitions[0]!, "sides", { top: "red" });
    }, /Zone "shared" sides.*set size/],
    ["invalid side colour", (p) => {
      const grid = p.zoneDefinitions.find((zone) => zone.id === "grid")!;
      Reflect.set(grid, "sides", { top: "not-a-colour" });
    }, /Zone "grid" sides top/],
    ["cell names without a fixed grid", (p) => {
      Reflect.set(p.zoneDefinitions[0]!, "cellNames", {
        rows: "numbers", columns: "letters",
      });
    }, /Zone "shared" cellNames.*set size/],
    ["same kind for rows and columns", (p) => {
      const grid = p.zoneDefinitions.find((zone) => zone.id === "grid")!;
      Reflect.set(grid, "cellNames", { rows: "numbers", columns: "numbers" });
    }, /rows and columns must use different kinds/],
    ["invalid cell name axis", (p) => {
      const grid = p.zoneDefinitions.find((zone) => zone.id === "grid")!;
      Reflect.set(grid, "cellNames", { rows: "roman", columns: "letters" });
    }, /Zone "grid" cellNames rows/],
    ["invalid fromBottom", (p) => {
      const grid = p.zoneDefinitions.find((zone) => zone.id === "grid")!;
      Reflect.set(grid, "cellNames", {
        rows: "numbers", columns: "letters", fromBottom: "yes",
      });
    }, /cellNames fromBottom.*boolean/],
    ["invalid attribute audience", (p) => { Reflect.set(p.componentDefinitions[0]!.attributes[0]!, "audience", "everyone"); }, /Attribute "rank" audience/],
    ["invalid derived audience", (p) => { Reflect.set(p.derivedValues[0]!, "audience", "everyone"); }, /Derived value "base" audience/],
    ["non-boolean highlight", (p) => { Reflect.set(p.derivedValues[0]!, "highlight", 1); }, /Derived value "base" highlight/],
    ["unknown highlight zone", (p) => {
      p.derivedValues[0]!.highlight = { zoneId: "missing" };
    }, /unknown zone "missing"/],
    ["non-grid highlight zone", (p) => {
      p.derivedValues[0]!.highlight = { zoneId: "shared" };
    }, /grid zone/],
    ["empty highlight zone", (p) => {
      p.derivedValues[0]!.highlight = { zoneId: "" };
    }, /highlight zoneId/],
    ["non-boolean showScores", (p) => { Reflect.set(p.scoring!, "showScores", 1); }, /Scoring "source" showScores/],
    ["non-boolean shared", (p) => { Reflect.set(p.scoring!, "shared", 1); }, /Scoring "source" shared/],
    ["otherPlaces on a shared zone", (p) => {
      p.zoneDefinitions[0]!.otherPlaces = [{ x: 0, y: 0, width: 10, height: 10 }];
    }, /otherPlaces.*public per-player zone/],
    ["otherPlaces on a private zone", (p) => {
      const seats = p.zoneDefinitions.find((zone) => zone.id === "seats")!;
      seats.visibility = "owner-only";
      seats.otherPlaces = [{ x: 0, y: 0, width: 10, height: 10 }];
    }, /otherPlaces.*public per-player zone/],
    ["otherPlaces not an array", (p) => {
      Reflect.set(p.zoneDefinitions.find((zone) => zone.id === "seats")!, "otherPlaces", {});
    }, /otherPlaces.*one to five rectangles/],
    ["otherPlaces empty", (p) => {
      p.zoneDefinitions.find((zone) => zone.id === "seats")!.otherPlaces = [];
    }, /otherPlaces.*one to five rectangles/],
    ["otherPlaces too many", (p) => {
      p.zoneDefinitions.find((zone) => zone.id === "seats")!.otherPlaces = Array.from(
        { length: 6 },
        () => ({ x: 0, y: 0, width: 10, height: 10 }),
      );
    }, /otherPlaces.*one to five rectangles/],
    ["otherPlaces invalid rectangle", (p) => {
      Reflect.set(p.zoneDefinitions.find((zone) => zone.id === "seats")!, "otherPlaces", [null]);
    }, /otherPlaces 0.*rectangle/],
    ["otherPlaces non-finite coordinate", (p) => {
      p.zoneDefinitions.find((zone) => zone.id === "seats")!.otherPlaces = [
        { x: Number.POSITIVE_INFINITY, y: 0, width: 10, height: 10 },
      ];
    }, /otherPlaces 0 x.*finite number/],
    ["otherPlaces empty size", (p) => {
      p.zoneDefinitions.find((zone) => zone.id === "seats")!.otherPlaces = [
        { x: 0, y: 0, width: 0, height: 10 },
      ];
    }, /otherPlaces 0.*positive size/],
    ["invalid state look", (p) => {
      Reflect.set(p.componentDefinitions[0]!.states[0]!, "look", "sideways");
    }, /state "back" look/],
    ["non-boolean stackEqual", (p) => {
      Reflect.set(p.zoneDefinitions.find((zone) => zone.id === "seats")!, "stackEqual", "yes");
    }, /Zone "seats" stackEqual.*boolean/],
    ["invalid state side", (p) => { Reflect.set(p.componentDefinitions[0]!.states[0]!, "side", "side"); }, /state "back" side/],
    ["invalid token shape", (p) => { record(tokenAppearance(p)).shape = "unknown"; }, /Component "token" token appearance/],
    ["custom shape on built-in token", (p) => { record(tokenAppearance(p)).customShape = []; }, /customShape must be null/],
    ["missing custom shape", (p) => { record(tokenAppearance(p)).shape = "custom"; record(tokenAppearance(p)).customShape = null; }, /customShape must be an array/],
    ["invalid token colour", (p) => { record(tokenAppearance(p)).color = "red1"; }, /Component "token" token appearance color/],
    ["unknown colour name", (p) => { record(tokenAppearance(p)).color = "notacolor"; }, /Component "token" token appearance color/],
    ["pins not an array", (p) => { Reflect.set(p.derivedValues[1]!, "pins", {}); }, /Derived value "total" pins/],
    ["empty pin label", (p) => { p.derivedValues[1]!.pins![0]!.label = ""; }, /Derived value "total" pin 0 label/],
    ["non-string pin icon", (p) => { Reflect.set(p.derivedValues[1]!.pins![0]!, "icon", 1); }, /Pin "Total".*icon/],
    ["unknown pin zone", (p) => { p.derivedValues[1]!.pins![0]!.target = { kind: "zone", zoneId: "missing" }; }, /unknown zone "missing"/],
    ["unknown pin component", (p) => { p.derivedValues[1]!.pins![0]!.target = { kind: "component", componentDefinitionId: "missing" }; }, /unknown component definition "missing"/],
    ["invalid pin target kind", (p) => { Reflect.set(p.derivedValues[1]!.pins![0]!, "target", { kind: "seat" }); }, /target kind/],
    ["per-seat pin to shared zone", (p) => { p.derivedValues[1]!.pins![0]!.target = { kind: "zone", zoneId: "shared" }; }, /per-seat zone/],
    ["per-seat pin to component", (p) => { p.derivedValues[1]!.pins![0]!.target = { kind: "component", componentDefinitionId: "card" }; }, /per-seat zone/],
    ["unknown outOf", (p) => { p.derivedValues[1]!.pins![0]!.outOf = "missing"; }, /unknown derived value "missing"/],
    ["self outOf", (p) => { p.derivedValues[1]!.pins![0]!.outOf = "total"; }, /another derived value/],
    ["different perSeat outOf", (p) => { Reflect.set(p.derivedValues[0]!, "perSeat", false); }, /same perSeat/],
    ["unknown colorBy", (p) => { record(p.cardLayouts![0]!.regions[0]!.style).colorBy = "missing"; }, /Card region "rank".*unknown attribute "missing"/],
    ["unknown valueStyles attribute", (p) => { p.cardLayouts![0]!.valueStyles = { missing: {} }; }, /valueStyles attribute "missing"/],
    ["unknown value symbol", (p) => { Reflect.set(p.cardLayouts![0]!.valueStyles!.rank!["1"]!, "symbol", "unknown"); }, /value "1" symbol/],
    ["invalid value colour", (p) => { Reflect.set(p.cardLayouts![0]!.valueStyles!.rank!["1"]!, "color", "#fff"); }, /value "1" color/],
    ["invalid face colour", (p) => { record(cardAppearance(p).front.style).background = "#fff"; }, /front face style background/],
    ["invalid region size", (p) => { record(p.cardLayouts![0]!.regions[0]!.style).size = 0; }, /Card region "rank" style size/],
    ["invalid region colour", (p) => { record(p.cardLayouts![0]!.regions[0]!.style).color = "#fff"; }, /Card region "rank" style color/],
    ["invalid region weight", (p) => { record(p.cardLayouts![0]!.regions[0]!.style).weight = "heavy"; }, /style weight/],
    ["invalid region align", (p) => { record(p.cardLayouts![0]!.regions[0]!.style).align = "justify"; }, /style align/],
    ["invalid region valign", (p) => { record(p.cardLayouts![0]!.regions[0]!.style).valign = "center"; }, /style valign/],
    ["invalid region rotation", (p) => { record(p.cardLayouts![0]!.regions[0]!.style).rotate = 90; }, /style rotate/],
    ["invalid region fill", (p) => { record(p.cardLayouts![0]!.regions[0]!.style).fill = "yes"; }, /style fill/],
  ];

  it("rejects each invalid presentation rule with an item-specific error", () => {
    for (const [name, mutate, error] of invalidCases) {
      const project = makeProject();
      mutate(project);
      expect(() => validatePresentation(project), name).toThrow(error);
      expect(() => initializeGame(project, "layout", seats, 7), name).toThrow(error);
    }
  });

  it("keeps the default and both game samples valid without presentation fields", async () => {
    // Runtime loading keeps editor sources out of the engine TypeScript project.
    const modulePath = "../../../apps/editor/test/fixtures/defaultProject.js";
    const loaded: unknown = await import(modulePath);
    const { createDefaultProject } = loaded as { createDefaultProject: () => Project };
    for (const project of [createDefaultProject(), sample("regicide"), sample("tic-tac-toe")]) {
      const before = JSON.stringify(project);
      expect(() => validatePresentation(project)).not.toThrow();
      expect(JSON.stringify(project)).toBe(before);
    }
  });
});
