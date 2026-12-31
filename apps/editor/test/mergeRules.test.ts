import { describe, expect, it } from "vitest";
import type { Project } from "@web-bg/engine";

import { createDefaultProject } from "./fixtures/defaultProject.js";
import { mergeRules, remapTable } from "./helpers.js";
import type { RuleSet } from "./helpers.js";

function rulesFor(project: Project, ids: Record<string, string>): RuleSet {
  return {
    rulebook: project.rulebook,
    attributes: project.attributes,
    seatAttributes: project.seatAttributes ?? [],
    seatRange: project.seatRange ?? { minimum: 1, maximum: 2 },
    derivedValues: project.derivedValues,
    coreActions: project.coreActions,
    standingRules: project.standingRules,
    phases: project.phases,
    effectTemplates: project.effectTemplates,
    vocabulary: project.vocabulary,
    ...(project.scoring === undefined ? {} : { scoring: project.scoring }),
    ...(project.ruleConfig === undefined ? {} : { ruleConfig: project.ruleConfig }),
    id: "test",
    ids,
    setupScript: [],
  };
}

function projectWithLinks(): Project {
  const project = createDefaultProject();
  const pool = project.zoneDefinitions.find((zone) => zone.id === "pool");
  if (pool === undefined) throw new Error("Missing pool.");
  pool.adjacency.push({
    id: "derived-link",
    zoneId: "pool",
    targetZoneId: "stack",
    kind: "derived",
    derivedValueId: "value",
  });
  project.derivedValues.push({
    id: "value",
    name: "Value",
    formula: { kind: "literal", value: 1 },
    sourceId: "source-rulebook",
    pins: [{ target: { kind: "zone", zoneId: "stack" }, label: "Stack" }],
  });
  return project;
}

describe("mergeRules references", () => {
  it("renames derived adjacency targets and zone pin targets", () => {
    const project = projectWithLinks();
    const rules = rulesFor(project, {
      "pool-new": "pool",
      "stack-new": "stack",
    });
    rules.derivedValues = structuredClone(rules.derivedValues);
    rules.derivedValues[0]!.pins![0]!.target = {
      kind: "zone",
      zoneId: "stack-new",
    };
    const merged = mergeRules(project, rules);
    const pool = merged.zoneDefinitions.find((zone) => zone.id === "pool-new");
    const stack = merged.zoneDefinitions.find((zone) => zone.id === "stack-new");
    expect(pool).toBeDefined();
    expect(stack).toBeDefined();
    expect(pool?.adjacency.find((link) => link.id === "derived-link")?.targetZoneId).toBe(
      "stack-new",
    );
    expect(merged.derivedValues[0]?.pins?.[0]?.target).toMatchObject({
      zoneId: "stack-new",
    });
  });

  it("finds literal forEach component references and component pin targets", () => {
    const project = createDefaultProject();
    const rules = rulesFor(project, { pool: "pool", stack: "stack" });
    rules.effectTemplates.push({
      id: "effect",
      name: "Effect",
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: {
        kind: "forEach",
        of: { kind: "literal", value: ["missing-die"] },
        do: { kind: "noop" },
      },
      sourceId: "source-rulebook",
    });
    expect(() => mergeRules(project, rules)).toThrow(/Missing piece ID “missing-die”/);

    const pinned = rulesFor(project, { pool: "pool", stack: "stack" });
    pinned.derivedValues.push({
      id: "pin",
      name: "Pin",
      formula: { kind: "literal", value: 1 },
      sourceId: "source-rulebook",
      pins: [
        {
          target: { kind: "component", componentDefinitionId: "missing-piece" },
          label: "Missing",
        },
      ],
    });
    expect(() => mergeRules(project, pinned)).toThrow(/Missing piece ID “missing-piece”/);
  });

  it("checks seat-like IDs by collection context", () => {
    const project = createDefaultProject();
    const missing = rulesFor(project, { pool: "pool", stack: "stack" });
    missing.effectTemplates.push({
      id: "missing",
      name: "Missing",
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: {
        kind: "forEach",
        of: { kind: "literal", value: ["s1"] },
        do: { kind: "noop" },
      },
      sourceId: "source-rulebook",
    });
    expect(() => mergeRules(project, missing)).toThrow(/Missing piece ID “s1”/);

    const valid = rulesFor(createDefaultProject(), {
      pool: "pool",
      stack: "stack",
    });
    valid.effectTemplates.push(
      {
        id: "seats",
        name: "Seats",
        textPattern: "",
        parameters: {},
        workspace: {},
        compiled: {
          kind: "forEach",
          of: { kind: "literal", value: ["s1"] },
          do: {
            kind: "setAttribute",
            holder: { kind: "seat", seatId: { kind: "item" } },
            attributeId: "rank",
            value: { kind: "literal", value: 1 },
          },
        },
        sourceId: "source-rulebook",
      },
      {
        id: "zones",
        name: "Zones",
        textPattern: "",
        parameters: {},
        workspace: {},
        compiled: {
          kind: "forEach",
          of: { kind: "literal", value: ["pool"] },
          do: { kind: "shuffle", zoneId: { kind: "item" } },
        },
        sourceId: "source-rulebook",
      },
    );
    expect(() => mergeRules(project, valid)).not.toThrow();
  });

  it("remaps board hosts, layouts, adjacency and sheets together", () => {
    const project = createDefaultProject();
    project.componentDefinitions = project.componentDefinitions.map((piece) => ({
      ...piece,
      name: piece.id,
    }));
    project.sheets = [
      {
        id: "score",
        name: "Score",
        shape: { kind: "rectangle", x: 0, y: 0, width: 100, height: 100 },
        rows: [],
      },
    ];
    const merged = mergeRules(
      project,
      rulesFor(project, {
        "board-new": "board",
        "card-new": "card",
        "token-new": "token",
        "die-new": "die",
        "pool-new": "pool",
        "stack-new": "stack",
        "hand-new": "hand",
        "grid-new": "grid",
        "board-pool-new": "board-pool",
        "score-new": "Score",
      }),
    );
    const layout = merged.layouts[0]!;
    expect(layout.components.map((piece) => piece.id)).toEqual([
      "board-new",
      "card-new",
      "token-new",
      "die-new",
    ]);
    expect(layout.components.find((piece) => piece.id === "card-new")?.zoneId).toBe("hand-new");
    expect(layout.components.find((piece) => piece.id === "board-new")?.childZoneIds).toEqual([
      "board-pool-new",
    ]);
    expect(layout.zones.find((zone) => zone.id === "pool-new")?.componentIds).toEqual([
      "board-new",
    ]);
    expect(layout.zones.find((zone) => zone.id === "board-pool-new")?.componentIds).toEqual([
      "token-new",
    ]);
    const boardPool = merged.zoneDefinitions.find((zone) => zone.id === "board-pool-new");
    expect(boardPool?.host).toEqual({
      kind: "board",
      componentId: "board-new",
    });
    expect(boardPool?.adjacency[0]?.targetZoneId).toBe("pool-new");
    expect(merged.sheets?.[0]?.id).toBe("score-new");
  });

  it("accepts literal forEach and component pins after remapping", () => {
    const project = createDefaultProject();
    project.componentDefinitions = project.componentDefinitions.map((piece) => ({
      ...piece,
      name: piece.id,
    }));
    const rules = rulesFor(project, {
      "die-new": "die",
      "pool-new": "pool",
      "stack-new": "stack",
    });
    rules.effectTemplates.push({
      id: "effect",
      name: "Effect",
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: {
        kind: "forEach",
        of: { kind: "literal", value: ["die-new"] },
        do: { kind: "roll", componentId: { kind: "item" } },
      },
      sourceId: "source-rulebook",
    });
    rules.derivedValues.push({
      id: "pin",
      name: "Pin",
      formula: { kind: "literal", value: 1 },
      sourceId: "source-rulebook",
      pins: [
        {
          target: { kind: "component", componentDefinitionId: "die-new" },
          label: "Die",
        },
        { target: { kind: "zone", zoneId: "stack-new" }, label: "Stack" },
      ],
      highlight: { zoneId: "pool-new" },
    });
    const merged = mergeRules(project, rules);
    expect(merged.componentDefinitions.find((piece) => piece.id === "die-new")).toBeDefined();
    expect(merged.layouts[0]?.components.find((piece) => piece.id === "die-new")).toBeDefined();
    expect(merged.derivedValues[0]?.pins?.[0]?.target).toEqual({
      kind: "component",
      componentDefinitionId: "die-new",
    });
    expect(merged.derivedValues[0]?.highlight).toEqual({ zoneId: "pool-new" });
  });

  it("finds vocabulary zone and score sheet references", () => {
    const project = createDefaultProject();
    const rules = rulesFor(project, { pool: "pool", stack: "stack" });
    rules.vocabulary.push({
      id: "zone-term",
      term: "Zone",
      concept: { kind: "zone", id: "missing-zone" },
    });
    expect(() => mergeRules(project, rules)).toThrow(/Missing zone ID “missing-zone”/);

    const sheetProject = createDefaultProject();
    sheetProject.sheets = [
      {
        id: "score",
        name: "Score",
        shape: { kind: "rectangle", x: 0, y: 0, width: 100, height: 100 },
        rows: [],
      },
    ];
    const sheetRules = rulesFor(sheetProject, { score: "Score" });
    sheetRules.effectTemplates.push({
      id: "sheet-ref",
      name: "Sheet ref",
      textPattern: "",
      parameters: { sheetId: "missing-sheet" },
      workspace: {},
      compiled: { kind: "noop" },
      sourceId: "source-rulebook",
    });
    expect(() => mergeRules(sheetProject, sheetRules)).toThrow(
      /Missing score sheet ID “missing-sheet”/,
    );
  });

  it("uses setup scripts for layouts by name", () => {
    const project = createDefaultProject();
    const second = structuredClone(project.layouts[0]!);
    second.id = "second-layout";
    second.name = "Second layout";
    project.layouts.push(second);
    const rules = rulesFor(project, {});
    const secondSetup = [
      { id: "second-setup", effectTemplateId: "effect", parameters: { board: "board-11" } },
    ];
    rules.setupScripts = { "Second layout": secondSetup };
    const merged = mergeRules(project, rules);
    expect(merged.layouts[0]?.setupScript).toEqual([]);
    expect(merged.layouts[1]?.setupScript).toEqual(secondSetup);
    expect(merged).not.toHaveProperty("setupScripts");
  });

  it("adds card attributes and clauses by visible name", () => {
    const project = createDefaultProject();
    project.componentDefinitions[0]!.name = "Visible card";
    const rules = rulesFor(project, { "card-new": "Visible card" });
    rules.cards = {
      "card-new": {
        attributes: [
          { id: "colour", name: "Colour", type: "string", defaultValue: "blue" },
        ],
        clauses: [
          {
            id: "card-text",
            sourceText: "When anyone rolls 1, get 1 coin from the bank.",
            effectTemplateId: null,
            parameters: {},
            status: "unmapped",
          },
        ],
      },
    };
    const merged = mergeRules(project, rules);
    const card = merged.componentDefinitions.find((piece) => piece.id === "card-new");
    expect(card?.attributes).toEqual(rules.cards["card-new"]!.attributes);
    expect(card?.clauses).toEqual(rules.cards["card-new"]!.clauses);
    expect(project.componentDefinitions[0]?.clauses).toEqual([]);
  });

  it("remaps component pin targets in the table", () => {
    const project = createDefaultProject();
    project.vocabulary.push({
      id: "zone-term",
      term: "Zone",
      concept: { kind: "zone", id: "pool" },
    });
    project.derivedValues.push({
      id: "pin",
      name: "Pin",
      formula: { kind: "literal", value: 1 },
      sourceId: "source-rulebook",
      pins: [
        {
          target: { kind: "component", componentDefinitionId: "die" },
          label: "Die",
        },
      ],
    });
    const remapped = remapTable(project, {
      components: new Map([["die", "die-new"]]),
      zones: new Map([["pool", "pool-new"]]),
      sheets: new Map(),
    });
    expect(remapped.derivedValues[0]?.pins?.[0]?.target).toEqual({
      kind: "component",
      componentDefinitionId: "die-new",
    });
    expect(remapped.vocabulary[0]?.concept).toEqual({
      kind: "zone",
      id: "pool-new",
    });
  });

  it("assigns rule state IDs by visible name and updates their references", () => {
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((piece) => piece.id === "card")!;
    card.name = "Card";
    card.states = [
      { id: "state-1", name: "Under construction", side: "front" },
      { id: "state-2", name: "Built", side: "front" },
    ];
    const placed = project.layouts[0]!.components.find((piece) => piece.definitionId === "card")!;
    placed.state = "state-1";
    project.effectTemplates.push({
      id: "state-effect",
      name: "State effect",
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: {
        kind: "setState",
        componentId: { kind: "literal", value: "card-new" },
        state: { kind: "literal", value: "state-1" },
      },
      sourceId: "source-rulebook",
    });
    const rules = rulesFor(project, { "card-new": "Card" });
    rules.states = { building: "Under construction", built: "Built" };
    rules.effectTemplates.push({
      id: "state-effect",
      name: "State effect",
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: {
        kind: "setState",
        componentId: { kind: "literal", value: "card-new" },
        state: { kind: "literal", value: "state-1" },
      },
      sourceId: "source-rulebook",
    });
    const merged = mergeRules(project, rules);
    expect(merged.componentDefinitions.find((piece) => piece.id === "card-new")?.states).toEqual([
      { id: "building", name: "Under construction", side: "front" },
      { id: "built", name: "Built", side: "front" },
    ]);
    expect(
      merged.layouts[0]?.components.find((piece) => piece.definitionId === "card-new")?.state,
    ).toBe("building");
    const remapped = remapTable(
      project,
      { components: new Map(), zones: new Map(), sheets: new Map() },
      rules.states,
    );
    expect(remapped.effectTemplates.at(-1)?.compiled).toMatchObject({
      state: { kind: "literal", value: "building" },
    });
    expect(merged).not.toHaveProperty("states");
  });

  it("rejects missing and duplicate visible state names", () => {
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((piece) => piece.id === "card")!;
    card.name = "Card";
    card.states = [{ id: "state-2", name: "Built", side: "front" }];
    const rules = rulesFor(project, { "card-new": "Card" });
    rules.states = { building: "Under construction", built: "Built" };
    expect(() => mergeRules(project, rules)).toThrow(/Missing state “Under construction”/);
    card.states = [
      { id: "state-1", name: "Under construction", side: "front" },
      { id: "state-1-copy", name: "Under construction", side: "front" },
      { id: "state-2", name: "Built", side: "front" },
    ];
    expect(() => mergeRules(project, rules)).toThrow(/occurs twice/);
  });
});
