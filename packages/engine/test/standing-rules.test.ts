import { describe, expect, it } from "vitest";
import { checkStandingRules } from "../src/standing-rules.js";
import { createRun } from "../src/runtime.js";
import type { Run } from "../src/runtime.js";
import { answerDecision, executeRun } from "../src/transaction.js";
import type { RunBody } from "../src/transaction.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  GameState,
  JsonObject,
  JsonValue,
  ModifierInstance,
  StandingRuleDefinition,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });

function round(state: GameState): JsonValue {
  return state.attributes.find((attribute) => attribute.definitionId === "round")!.value;
}

function gameAttribute(definitionId: string): Expression {
  return { kind: "attribute", holder: { kind: "game" }, attributeId: definitionId };
}

function equalsAttribute(definitionId: string, value: JsonValue): Expression {
  return { kind: "eq", args: [gameAttribute(definitionId), l(value)] };
}

function setAttribute(definitionId: string, value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: definitionId, value };
}

function addRule(
  state: GameState, id: string, condition: Expression, compiled: EffectNode,
  parameters: JsonObject = {},
): void {
  const effectTemplateId = `${id}-effect`;
  const authored: StandingRuleDefinition = {
    id, name: id, condition, effectTemplateId, sourceId: "source",
  };
  const effect: EffectTemplateDefinition = {
    id: effectTemplateId, name: effectTemplateId, textPattern: "", parameters,
    workspace: {}, compiled, sourceId: "source",
  };
  state.project.standingRules.push(authored);
  state.project.effectTemplates.push(effect);
}

function modifier(ruleId: string, value: JsonValue, id = `${ruleId}-modifier`): ModifierInstance {
  return {
    id, sourceId: "card", ruleId, ruleSourceId: "source", scope: { kind: "all" },
    duration: { kind: "events", count: 100 }, value, startSequence: 0,
  };
}

function makeRun(state: GameState = expressionState()): Run {
  return createRun("settle", state, null, []);
}

describe("standing rules", () => {
  it("does nothing when no rule applies", () => {
    const state = expressionState();
    addRule(state, "never", l(false), { kind: "noop" });
    const run = makeRun(state);
    expect(checkStandingRules(run)).toBe(false);
    expect(run.events).toEqual([]);
    expect(run.iterations).toBe(0);
    expect(run.state).toEqual(state);
  });

  it("runs one rule with its own parameters and standing-rule causes", () => {
    const state = expressionState();
    const condition: Expression = { kind: "and", args: [
      equalsAttribute("round", 2),
      { kind: "eq", args: [{ kind: "sourceComponent" }, l(null)] },
      { kind: "eq", args: [{ kind: "eventActor" }, l(null)] },
    ] };
    addRule(state, "once", condition, setAttribute("round", { kind: "parameter", name: "value" }), { value: 5 });
    const run = makeRun(state);

    expect(checkStandingRules(run)).toBe(true);
    expect(round(run.state)).toBe(5);
    expect(run.events.map((event) => event.type)).toEqual(["standingRule.checked", "attribute.changed"]);
    const checked = run.events[0]!;
    const changed = run.events[1]!;
    expect(checked).toMatchObject({
      actor: null,
      payload: { ruleId: "once", matched: true, iteration: 1 },
      cause: {
        moveId: null, clauseId: null, effectId: null, parentSequence: null,
        rule: { kind: "standingRule", id: "once" },
      },
    });
    expect(changed).toMatchObject({
      actor: null,
      cause: {
        moveId: null, clauseId: null, effectId: "once-effect", parentSequence: checked.sequence,
        rule: { kind: "standingRule", id: "once" },
      },
    });
    expect(run.state.turnEvents?.map((event) => event.sequence)).toEqual([1, 2]);
  });

  it("restarts at the first rule when a later rule enables it", () => {
    const state = expressionState();
    addRule(state, "first", equalsAttribute("game-name", "ready"), setAttribute("game-name", l("done")));
    addRule(state, "second", equalsAttribute("game-name", "Café"), setAttribute("game-name", l("ready")));
    const run = makeRun(state);

    expect(checkStandingRules(run)).toBe(true);
    expect(run.state.attributes.find((attribute) => attribute.definitionId === "game-name")?.value).toBe("done");
    expect(run.events.filter((event) => event.type === "standingRule.checked").map((event) => [
      event.payload.ruleId, event.payload.iteration,
    ])).toEqual([["second", 1], ["first", 2]]);
  });

  it("uses authored order when more than one rule initially applies", () => {
    const state = expressionState();
    addRule(state, "first", equalsAttribute("round", 2), setAttribute("round", l(3)));
    addRule(state, "second", equalsAttribute("round", 2), setAttribute("round", l(4)));
    const run = makeRun(state);

    expect(checkStandingRules(run)).toBe(true);
    expect(round(run.state)).toBe(3);
    expect(run.events.filter((event) => event.type === "standingRule.checked").map((event) => event.payload.ruleId))
      .toEqual(["first"]);
  });

  it("counts each pass and throws at the automatic iteration cap", () => {
    const state = expressionState();
    state.project.ruleConfig = { maxAutomaticIterations: 2 };
    addRule(state, "always", l(true), { kind: "noop" });
    const run = makeRun(state);

    expect(() => checkStandingRules(run)).toThrow("Automatic iteration cap exceeded.");
    expect(run.iterations).toBe(3);
    expect(run.events.filter((event) => event.type === "standingRule.checked").map((event) => event.payload.iteration))
      .toEqual([1, 2]);
  });

  it("applies boolean modifiers in both directions", () => {
    const off = expressionState();
    addRule(off, "off", l(true), setAttribute("round", l(3)));
    off.modifiers = [modifier("off", false)];
    const offRun = makeRun(off);
    expect(checkStandingRules(offRun)).toBe(false);
    expect(offRun.events).toEqual([]);
    expect(round(offRun.state)).toBe(2);

    const on = expressionState();
    addRule(on, "on", l(false), { kind: "endModifier", modifierId: l("on-modifier") });
    on.modifiers = [modifier("on", true, "on-modifier")];
    const onRun = makeRun(on);
    expect(checkStandingRules(onRun)).toBe(true);
    expect(onRun.state.modifiers).toEqual([]);
    expect(onRun.events.map((event) => event.type)).toEqual(["standingRule.checked", "modifier.ended"]);
  });

  it("rejects non-boolean conditions and modifier values", () => {
    const badCondition = expressionState();
    addRule(badCondition, "bad", l(1), { kind: "noop" });
    expect(() => checkStandingRules(makeRun(badCondition))).toThrow(/bad.*condition must be boolean/);

    const badModifier = expressionState();
    addRule(badModifier, "badModifier", l(false), { kind: "noop" });
    badModifier.modifiers = [modifier("badModifier", "yes")];
    expect(() => checkStandingRules(makeRun(badModifier))).toThrow(/badModifier.*modifier must be boolean/);
  });

  it("suspends for a prompt and resumes through executeRun and answerDecision", () => {
    const state = expressionState();
    const prompt: EffectNode = {
      kind: "prompt", seatId: l("s1"), prompt: "Advance?", required: true,
      options: [{ type: "custom.advance", payload: { value: l("go") } }],
      then: setAttribute("round", l(3)),
    };
    addRule(state, "ask", equalsAttribute("round", 2), prompt);
    const body: RunBody = (run) => { checkStandingRules(run); };

    const first = executeRun("settle", state, null, [], body);
    expect(first.suspended).toBe(true);
    expect(first.run.state.pendingDecision?.continuation?.stage).toBe("settle");
    expect(first.run.events.map((event) => event.type)).toEqual(["standingRule.checked", "decision.prompted"]);
    const answer = first.run.state.pendingDecision!.options[0]!;
    const resumed = answerDecision(first.run.state, answer, body);
    expect(resumed.state.pendingDecision).toBeNull();
    expect(round(resumed.state)).toBe(3);
    expect(resumed.events.map((event) => event.type)).toEqual(["decision.answered", "attribute.changed"]);

    const full = executeRun("settle", state, null, [{ kind: "answer", move: answer }], body);
    expect(full.suspended).toBe(false);
    expect([...first.run.events, ...resumed.events]).toEqual(full.run.events);
  });
});
