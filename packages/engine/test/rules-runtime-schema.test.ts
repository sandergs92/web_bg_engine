import { describe, expect, it } from "vitest";
import { validateRuleDefinitions } from "../src/index.js";
import type {
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  JsonValue,
  Project,
  Seat,
  TriggerDefinition,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const item = (depth = 0): Expression => ({ kind: "item", ...(depth === 0 ? {} : { depth }) });
const dynamic: Expression = { kind: "sourceComponent" };
const node = (value: unknown): EffectNode => value as EffectNode;
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const edit = (fn: (project: Project) => void): Project => { const project = copy(baseProject); fn(project); return project; };
const rejects = (project: Project): void => expect(() => validateRuleDefinitions(project, seats)).toThrow();
const template = (id: string, compiled: EffectNode, trigger?: TriggerDefinition): EffectTemplateDefinition => ({
  id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled, sourceId: "source",
  ...(trigger === undefined ? {} : { trigger }),
});
const when: TriggerDefinition = { eventType: "move", timing: "when", optional: false, order: 0 };
const move = { type: "move", payload: { value: l(1) } };
const nestedReplacement: EffectNode = {
  kind: "repeat",
  times: l(1),
  do: {
    kind: "if",
    condition: l(true),
    then: {
      kind: "prompt", seatId: l("s1"), prompt: "Replace", required: false, options: [],
      then: { kind: "replaceEvent", effect: null },
    },
    else: { kind: "replaceEvent", effect: null },
  },
};
const loopCompiled: EffectNode = {
  kind: "sequence",
  nodes: [
    {
      kind: "repeat", times: l(2),
      do: {
        kind: "forEach", of: l([1]),
        do: {
          kind: "while", condition: l(false),
          do: {
            kind: "sequence",
            nodes: [
              {
                kind: "prompt", seatId: l("s1"), prompt: "Choose", required: false,
                options: [{ type: "loop-move", payload: { value: item(1) } }],
                generatedOptions: { of: l([1]), move: { type: "generated", payload: { value: item(2) } } },
                then: { kind: "setAttribute", holder: { kind: "item" }, attributeId: "attr", value: item(1) },
              },
              { kind: "template", effectTemplateId: "leaf", parameters: { amount: item(1) } },
              {
                kind: "startModifier",
                modifier: {
                  id: "loop-modifier", sourceId: dynamic, ruleId: "action", ruleSourceId: "source",
                  scope: { kind: "seat", seatId: item(1) }, duration: { kind: "event", eventType: "move" }, value: item(1),
                },
              },
            ],
          },
        },
      },
    },
    { kind: "moveComponent", componentId: dynamic, toZoneId: dynamic, position: "top", cell: null },
    { kind: "moveComponent", componentId: dynamic, toZoneId: dynamic, position: "bottom", cell: null },
    { kind: "moveComponent", componentId: dynamic, toZoneId: dynamic, position: dynamic, cell: null },
    { kind: "moveComponent", componentId: dynamic, toZoneId: dynamic, position: null, cell: dynamic },
    { kind: "moveComponent", componentId: dynamic, toZoneId: dynamic, position: null, cell: { row: 1, column: 2 } },
  ],
};
const seats: Seat[] = [{ id: "s1", kind: "human", displayName: "One", attributes: [] }];
const baseProject: Project = {
  id: "project", name: "Project", description: "",
  table: { width: 1, height: 1, snapGrid: null },
  rulebook: { markdown: "", version: "1", sources: [{ id: "source", title: "Rules", version: "1", kind: "rulebook" }] },
  componentDefinitions: [], zoneDefinitions: [],
  layouts: [{
    id: "layout", name: "Layout", zones: [], components: [],
    setupScript: [{ id: "setup", effectTemplateId: "loop", parameters: {} }],
  }],
  attributes: [{ id: "attr", name: "Attr", type: "number", defaultValue: 0 }],
  seatAttributes: [{ id: "seat-attr", name: "Seat attr", type: "number", defaultValue: 0 }],
  seatRange: { minimum: 1, maximum: 4 },
  derivedValues: [],
  coreActions: [{
    id: "action", name: "Action", condition: l(true), cost: l(0), effectTemplateId: "loop",
    costEffect: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "attr", value: l(1) },
    sourceId: "source", moves: [move], budgetExempt: false,
  }],
  standingRules: [{ id: "standing", name: "Standing", condition: l(true), effectTemplateId: "loop", sourceId: "source" }],
  phases: [],
  effectTemplates: [
    template("loop", loopCompiled),
    template("leaf", { kind: "noop" }),
    template("replacement", nestedReplacement, when),
    template("replacement-middle", node({ kind: "template", effectTemplateId: "replacement" }), when),
  ],
  vocabulary: [],
  scoring: {
    sourceId: "source",
    score: { kind: "attribute", holder: { kind: "item" }, attributeId: "seat-attr" },
    result: { kind: "if", condition: { kind: "eq", args: [{ kind: "item" }, l("s1")] }, then: l("win"), else: l("loss") }, endReason: "done",
  },
};

describe("rule runtime schema additions", () => {
  it("accepts and JSON-round-trips a project using every addition", () => {
    const project = copy(baseProject);
    expect(() => validateRuleDefinitions(project, seats)).not.toThrow();
    expect(copy(project)).toEqual(project);
  });

  it("validates named values in prompt text without changing it", () => {
    const withPrompt = (prompt: string, perSeat = false): Project => edit((project) => {
      project.derivedValues.push({
        id: "damage",
        name: "Damage",
        formula: l(7),
        sourceId: "source",
        perSeat,
      });
      project.effectTemplates[1]!.compiled = node({
        kind: "prompt",
        seatId: l("s1"),
        prompt,
        required: false,
        options: [],
      });
    });
    const valid = withPrompt("Choose {damage} or {damage}");
    expect(() => validateRuleDefinitions(valid, seats)).not.toThrow();
    expect(valid.effectTemplates[1]!.compiled).toMatchObject({
      prompt: "Choose {damage} or {damage}",
    });
    expect(() => validateRuleDefinitions(withPrompt("Choose {missing}"), seats))
      .toThrow(/unknown derived value "missing"/);
    expect(() => validateRuleDefinitions(withPrompt("Choose {damage}", true), seats))
      .toThrow(/must not be per seat/);
  });

  const rejections: Array<[string, (project: Project) => void]> = [
    ["unknown template reference", (p) => { p.effectTemplates[0]!.compiled = node({ kind: "template", effectTemplateId: "missing" }); }],
    ["invalid template parameter", (p) => { p.effectTemplates[0]!.compiled = node({ kind: "template", effectTemplateId: "leaf", parameters: { bad: { kind: "bogus" } } }); }],
    ["direct template cycle", (p) => { p.effectTemplates.push(template("cycle-a", node({ kind: "template", effectTemplateId: "cycle-a" }))); }],
    ["indirect template cycle", (p) => {
      p.effectTemplates.push(
        template("cycle-a", node({ kind: "template", effectTemplateId: "cycle-b" })),
        template("cycle-b", node({ kind: "template", effectTemplateId: "cycle-c" })),
        template("cycle-c", node({ kind: "template", effectTemplateId: "cycle-a" })),
      );
    }],
    ["item depth beyond nested loops", (p) => {
      p.effectTemplates[0]!.compiled = node({ kind: "repeat", times: l(1), do: { kind: "forEach", of: l([1]), do: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "attr", value: item(2) } } });
    }],
    ["while adds no item level", (p) => {
      p.effectTemplates[0]!.compiled = node({ kind: "while", condition: l(true), do: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "attr", value: item() } });
    }],
    ["prompt then uses the current item level", (p) => {
      p.effectTemplates[0]!.compiled = node({ kind: "prompt", seatId: l("s1"), prompt: "Choose", required: false, options: [], then: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "attr", value: item() } });
    }],
    ["empty move label", (p) => { p.coreActions[0]!.moves[0]!.label = ""; }],
    ["invalid move position", (p) => { p.effectTemplates[0]!.compiled = node({ kind: "moveComponent", componentId: dynamic, toZoneId: dynamic, position: 1.5, cell: null }); }],
    ["invalid move cell expression", (p) => { p.effectTemplates[0]!.compiled = node({ kind: "moveComponent", componentId: dynamic, toZoneId: dynamic, position: null, cell: { kind: "item", row: 0, column: 0 } }); }],
    ["costEffect rejects replaceEvent", (p) => { p.coreActions[0]!.costEffect = node({ kind: "replaceEvent", effect: null }); }],
    ["costEffect starts at item level zero", (p) => {
      p.coreActions[0]!.costEffect = node({ kind: "setAttribute", holder: { kind: "game" }, attributeId: "attr", value: item() });
    }],
    ["nested replaceEvent needs a direct move when trigger", (p) => {
      p.effectTemplates.push(template("bad", node({ kind: "repeat", times: l(1), do: { kind: "prompt", seatId: l("s1"), prompt: "Replace", required: false, options: [], then: { kind: "replaceEvent", effect: null } } })));
    }],
    ["core action reaches replacement through templates", (p) => { p.coreActions[0]!.effectTemplateId = "replacement-middle"; }],
    ["costEffect reaches replacement through templates", (p) => { p.coreActions[0]!.costEffect = node({ kind: "template", effectTemplateId: "replacement-middle" }); }],
    ["standing rule reaches replacement through templates", (p) => { p.standingRules[0]!.effectTemplateId = "replacement-middle"; }],
    ["untriggered template reaches replacement", (p) => {
      p.effectTemplates.push(template("untriggered", node({ kind: "template", effectTemplateId: "replacement-middle" })));
    }],
    ["setup script reaches replacement", (p) => { p.layouts[0]!.setupScript[0]!.effectTemplateId = "replacement-middle"; }],
    ["unknown setup template in another layout", (p) => {
      p.layouts.push({ ...copy(p.layouts[0]!), id: "layout-2", setupScript: [{ id: "setup-2", effectTemplateId: "missing", parameters: {} }] });
    }],
    ["scoring score item depth", (p) => { p.scoring!.score = item(1); }],
    ["scoring result item depth", (p) => { p.scoring!.result = item(1); }],
    ["duplicate seat attribute", (p) => { p.seatAttributes!.push(copy(p.seatAttributes![0]!)); }],
    ["seat attribute reference is registered", (p) => { p.seatAttributes = []; }],
    ["seat range minimum", (p) => { p.seatRange!.minimum = 0; }],
    ["seat range ordering", (p) => { p.seatRange!.minimum = 5; }],
    ["seat range safe integer", (p) => { p.seatRange!.maximum = 1.5; }],
  ];
  it.each(rejections)("%s", (_name, fn) => rejects(edit(fn)));
});
