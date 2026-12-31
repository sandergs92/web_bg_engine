import { describe, expect, it } from "vitest";

import { valuesRulesNotice, valuesRulesRead } from "../src/index.js";
import type {
  DerivedValueDefinition,
  EffectTemplateDefinition,
  Expression,
  Project,
  TriggerDefinition,
} from "../src/index.js";
import { expressionState } from "./expressionFixtures.js";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function literal(value: unknown): Expression {
  return { kind: "literal", value } as Expression;
}

function derived(id: string): Expression {
  return { kind: "derived", derivedValueId: id };
}

function eventId(): Expression {
  return { kind: "eventPayload", path: ["derivedValueId"] };
}

function equalId(id: string): Expression {
  return {
    kind: "eq",
    args: [eventId(), literal(id)],
  };
}

function definitions(...ids: string[]): DerivedValueDefinition[] {
  return ids.map((id) => ({
    id,
    name: id,
    sourceId: "source",
    formula: literal(0),
  }));
}

function projectWith(...ids: string[]): Project {
  const project = clone(expressionState().project);
  project.derivedValues = definitions(...ids);
  return project;
}

function template(trigger?: TriggerDefinition): EffectTemplateDefinition {
  return {
    id: "template",
    name: "Template",
    textPattern: "",
    parameters: {},
    workspace: {},
    compiled: { kind: "noop" },
    sourceId: "source",
    ...(trigger === undefined ? {} : { trigger }),
  };
}

function read(project: Project): string[] {
  return [...valuesRulesRead(project)].sort();
}

describe("valuesRulesNotice", () => {
  const noticed = (project: Project): string[] => [...valuesRulesNotice(project)].sort();

  it("leaves out values that rules only read", () => {
    const project = projectWith("direct", "unused");
    project.phases[0]!.endCondition = derived("direct");
    expect(noticed(project)).toEqual([]);
  });

  it("finds a count of changes inside a value that a rule reads", () => {
    const project = projectWith("counter", "watched", "unused");
    project.phases[0]!.endCondition = derived("counter");
    project.derivedValues[0]!.formula = {
      kind: "eventCount",
      eventType: "derived.changed",
      condition: equalId("watched"),
    };
    expect(noticed(project)).toEqual(["watched"]);
  });

  it("takes all values when the condition is uncertain", () => {
    const project = projectWith("first", "second");
    project.phases[0]!.endCondition = {
      kind: "eventCount",
      eventType: "derived.changed",
      condition: { kind: "eventPayload", path: ["value"] },
    };
    expect(noticed(project)).toEqual(["first", "second"]);
  });
});

describe("valuesRulesRead", () => {
  it("takes a literal as data, also when it looks like an expression", () => {
    const project = projectWith("read", "unused");
    project.phases[0]!.endCondition = {
      kind: "eq",
      args: [derived("read"), literal(derived("unused"))],
    };
    expect(read(project)).toEqual(["read"]);
  });

  it("includes direct and transitive rule reads and caches per project", () => {
    const project = projectWith("direct", "through", "unused");
    project.phases[0]!.endCondition = derived("through");
    project.derivedValues.find((definition) => definition.id === "through")!.formula =
      derived("direct");
    expect(read(project)).toEqual(["direct", "through"]);
    expect(valuesRulesRead(project)).toBe(valuesRulesRead(project));
  });

  it("ignores expression-shaped presentation workspaces", () => {
    const project = projectWith("shown", "unused");
    project.phases[0]!.endCondition = derived("shown");
    const effect = template();
    effect.workspace = derived("unused");
    project.effectTemplates = [effect];
    expect(read(project)).toEqual(["shown"]);
  });

  it("includes derived adjacency links", () => {
    const project = projectWith("linked", "unused");
    project.zoneDefinitions[0]!.adjacency = [{
      id: "link",
      zoneId: "zone-def",
      targetZoneId: "hand-def",
      kind: "derived",
      derivedValueId: "linked",
    }];
    expect(read(project)).toEqual(["linked"]);
  });

  it("limits a derived-event trigger to a certain literal ID", () => {
    const project = projectWith("watched", "unused");
    project.effectTemplates = [template({
      eventType: "derived.changed",
      timing: "after",
      optional: false,
      order: 0,
      condition: equalId("watched"),
    })];
    expect(read(project)).toEqual(["watched"]);
  });

  it("limits eventCount to a certain literal ID", () => {
    const project = projectWith("watched", "unused");
    project.phases[0]!.endCondition = {
      kind: "eventCount",
      eventType: "derived.changed",
      condition: equalId("watched"),
    };
    expect(read(project)).toEqual(["watched"]);
  });

  it("conservatively reads all values for an uncertain event condition", () => {
    const project = projectWith("first", "second");
    project.phases[0]!.endCondition = {
      kind: "eventCount",
      eventType: "derived.changed",
      condition: { kind: "eventPayload", path: ["value"] },
    };
    expect(read(project)).toEqual(["first", "second"]);
  });

  it("reads all values for an unconditioned derived-event trigger", () => {
    const project = projectWith("first", "second");
    project.effectTemplates = [template({
      eventType: "derived.changed",
      timing: "after",
      optional: false,
      order: 0,
    })];
    expect(read(project)).toEqual(["first", "second"]);
  });

  it.each([
    [{ kind: "events", count: 2 }, ["first", "second"]],
    [{ kind: "sequence", endSequence: 9 }, ["first", "second"]],
    [{ kind: "event", eventType: "derived.changed" }, ["first", "second"]],
    [{ kind: "event", eventType: "turn.changed" }, []],
  ])("reads all values when a modifier's duration %j can count their events", (duration, ids) => {
    const project = projectWith("first", "second");
    const start = template({ eventType: "phase", timing: "after", optional: false, order: 0 });
    start.compiled = {
      kind: "startModifier",
      modifier: {
        id: "modifier",
        sourceId: "source",
        ruleId: "rule",
        ruleSourceId: "source",
        scope: { kind: "all" },
        duration,
        value: true,
      },
    } as unknown as typeof start.compiled;
    project.effectTemplates = [start];
    expect(read(project)).toEqual(ids);
  });
});
