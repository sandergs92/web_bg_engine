import { describe, expect, it } from "vitest";

import { initializeGame } from "../src/index.js";
import type {
  ComponentAppearance,
  ComponentDefinition,
  ComponentType,
  Project,
} from "../src/types.js";

const icon = { id: "icon", name: "Icon", effectTemplateId: null, actionId: null, parameters: {} };

function definition(id: ComponentType, appearance?: ComponentAppearance): ComponentDefinition {
  return {
    id, type: id, size: { width: 10, height: 10 }, quantity: null,
    states: [], attributes: [], icons: [icon], traits: [], keywords: [], clauses: [],
    ...(appearance === undefined ? {} : { appearance }),
  };
}

function makeProject(): Project {
  const front = {
    layoutId: "cards", title: "Café 東京", text: " 保持 é\nSecond line ",
    image: null, icons: ["icon"], fields: { rank: { value: 1 } },
  };
  return {
    id: "project", name: "Visual", description: "Visual validation",
    table: { width: 100, height: 100, snapGrid: null },
    rulebook: { markdown: "# Rules", version: "1", sources: [] },
    componentDefinitions: [
      definition("board", { kind: "board", image: "board.png" }),
      definition("card", { kind: "card", front, back: { ...front, title: "Verso", text: " Dos ", image: "back.png", icons: [], fields: {} } }),
      definition("token", { kind: "token", shape: "custom", color: "green", customShape: [{ x: 0, y: 0 }] }),
      definition("die", { kind: "die", sideCount: 2, faces: [
        { id: "one", text: "1 ❄", icon: "icon", value: 1 },
        { id: "two", text: "Two", icon: null, value: null },
      ] }),
    ],
    cardLayouts: [{ id: "cards", name: "Reusable", regions: [
      { id: "title", kind: "title", x: 0, y: 0, width: 10, height: 5, fieldAttributeId: null },
      { id: "rank", kind: "field", x: 0, y: 5, width: 10, height: 5, fieldAttributeId: "rank" },
    ] }],
    zoneDefinitions: [],
    layouts: [{ id: "layout", name: "Empty", zones: [], components: [], setupScript: [] }],
    attributes: [], derivedValues: [], coreActions: [], standingRules: [], phases: [],
    effectTemplates: [], vocabulary: [],
  };
}

function cardFace(project: Project, side: "front" | "back" = "front") {
  const appearance = project.componentDefinitions[1]!.appearance as Extract<ComponentAppearance, { kind: "card" }>;
  return appearance[side];
}
function token(project: Project) {
  return project.componentDefinitions[2]!.appearance as Extract<ComponentAppearance, { kind: "token" }>;
}
function die(project: Project) {
  return project.componentDefinitions[3]!.appearance as Extract<ComponentAppearance, { kind: "die" }>;
}
function initialize(project: Project) {
  return initializeGame(project, "layout", [], 7);
}

describe("visual definition validation", () => {
  it("accepts all visual kinds, preserves exact text, and does not mutate input", () => {
    const project = makeProject();
    const before = JSON.parse(JSON.stringify(project)) as Project;
    const result = initialize(project);
    expect(result.state.project).toEqual(before);
    expect(result.state.project.componentDefinitions[1]?.appearance).toMatchObject({
      front: { title: "Café 東京", text: " 保持 é\nSecond line " },
    });
    expect(project).toEqual(before);
    expect(() => initialize(makeProject())).not.toThrow();
  });

  it("allows legacy projects without optional appearance or cardLayouts", () => {
    const legacy = makeProject();
    for (const item of legacy.componentDefinitions) delete item.appearance;
    delete legacy.cardLayouts;
    expect(() => initialize(legacy)).not.toThrow();
  });

  const invalidCases: [string, (project: Project) => void, RegExp][] = [
    ["kind mismatch", (p) => { p.componentDefinitions[0]!.type = "card"; }, /does not match/],
    ["non-string board image", (p) => { Reflect.set(p.componentDefinitions[0]!.appearance as object, "image", null); }, /image must be a string/],
    ["unknown layout", (p) => { cardFace(p).layoutId = "missing"; }, /unknown card layout/],
    ["missing fields", (p) => { Reflect.deleteProperty(cardFace(p), "fields"); }, /fields/],
    ["undefined fields", (p) => { Reflect.set(cardFace(p), "fields", undefined); }, /fields/],
    ["unknown field", (p) => { cardFace(p).fields = { missing: 1 }; }, /undeclared field/],
    ["unknown icon", (p) => { cardFace(p).icons = ["missing"]; }, /unknown icon/],
    ["invalid geometry", (p) => { p.cardLayouts![0]!.regions[0]!.width = 0; }, /positive finite size/],
    ["invalid field attribute", (p) => { p.cardLayouts![0]!.regions[1]!.fieldAttributeId = null; }, /fieldAttributeId/],
    ["null custom shape", (p) => { token(p).customShape = null; }, /customShape/],
    ["die side count", (p) => { die(p).sideCount = 1; }, /sideCount/],
    ["die face count", (p) => { die(p).faces.pop(); }, /exactly sideCount/],
    ["duplicate face IDs", (p) => { die(p).faces[1]!.id = "one"; }, /Duplicate/],
    ["bad die icon", (p) => { die(p).faces[0]!.icon = "missing"; }, /unknown icon/],
    ["nonfinite die value", (p) => { die(p).faces[0]!.value = Number.NaN; }, /finite number/],
  ];

  it("rejects invalid references, geometry, shapes, and dice without mutation", () => {
    for (const [name, mutate, error] of invalidCases) {
      const project = makeProject();
      mutate(project);
      const before = JSON.stringify(project);
      expect(() => initialize(project), name).toThrow(error);
      expect(JSON.stringify(project)).toBe(before);
    }
  });

  it("rejects non-JSON field data, including cycles, without mutation", () => {
    for (const value of [undefined, () => 1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const project = makeProject();
      const fields = cardFace(project).fields as Record<string, unknown>;
      fields.rank = value;
      expect(() => initialize(project)).toThrow();
      expect(fields.rank).toBe(value);
    }
    const project = makeProject();
    const fields = cardFace(project).fields as Record<string, unknown>;
    fields.self = fields;
    expect(() => initialize(project)).toThrow(/cyclic/);
    expect(fields.self).toBe(fields);
  });
});
