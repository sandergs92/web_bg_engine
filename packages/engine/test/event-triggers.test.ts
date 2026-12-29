import { describe, expect, it } from "vitest";

import { apply } from "../src/apply.js";
import { replayMoves } from "../src/replay.js";
import { EMITTED_EVENT_TYPES, validateRuleDefinitions } from "../src/rules-schema.js";
import type {
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  GameState,
  JsonValue,
  Move,
  TriggerDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function state(): GameState {
  const result = expressionState();
  result.project.phases = [];
  result.phasePointer = null;
  return result;
}

function setMove(value: JsonValue = 3, id = "set", actor = "s1"): Move {
  return {
    id,
    type: "attribute.set",
    actor,
    payload: { holder: { kind: "game" }, attributeId: "game-round", value },
  };
}

function trigger(eventType: string, timing: "when" | "after" = "after", order = 0): TriggerDefinition {
  return { eventType, timing, order, optional: false };
}

function template(
  id: string,
  triggerValue: TriggerDefinition,
  compiled: EffectNode = { kind: "noop" },
): EffectTemplateDefinition {
  return {
    id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled,
    sourceId: "source", trigger: triggerValue,
  };
}

function setName(value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value };
}

function setRound(value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: "round", value };
}

function payloadEq(path: string[], value: JsonValue): Expression {
  return { kind: "eq", args: [{ kind: "eventPayload", path }, l(value)] };
}

function value(stateValue: GameState, id: string): JsonValue {
  return stateValue.attributes.find((attribute) => attribute.id === id)?.value ?? null;
}

function resolvedTemplates(events: ReturnType<typeof apply>["events"]): JsonValue[] {
  return events.filter((event) => event.type === "effect.resolved")
    .map((event) => event.payload.templateId ?? null);
}

describe("after triggers on emitted events", () => {
  it("reads a component.moved payload and actor and links the reaction cause", () => {
    const current = state();
    const reader = template("reader", trigger("component.moved"), setName({
      kind: "eventPayload", path: ["toZoneId"],
    }));
    reader.trigger!.condition = {
      kind: "and",
      args: [
        payloadEq(["componentId"], "card"),
        { kind: "eq", args: [{ kind: "eventActor" }, l("s1")] },
      ],
    };
    current.project.effectTemplates.push(
      template("mover", trigger("attribute.set", "when"), {
        kind: "moveComponent", componentId: l("card"), toZoneId: l("hand::s1"),
        position: null, cell: null,
      }),
      reader,
    );

    const result = apply(current, setMove(3, "move"));
    expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
    expect(result.state.components.find((component) => component.id === "card")?.zoneId).toBe("hand::s1");
    expect(value(result.state, "game-name")).toBe("hand::s1");
    expect(resolvedTemplates(result.events)).toEqual(["mover", "reader"]);
    const moved = result.events.find((event) => event.type === "component.moved")!;
    const reactionWindow = result.events.find((event) =>
      event.type === "window.opened" && event.payload.windowName === "component.moved")!;
    expect(reactionWindow.cause).toMatchObject({ moveId: "move", parentSequence: moved.sequence });
  });

  it("resolves a reaction to a reaction in event order", () => {
    const current = state();
    const first = template("first", trigger("attribute.changed"), setName(l("first")));
    first.trigger!.condition = {
      kind: "and", args: [payloadEq(["attributeId"], "game-round"), payloadEq(["value"], 3)],
    };
    const second = template("second", trigger("attribute.changed"), setRound(l(9)));
    second.trigger!.condition = {
      kind: "and", args: [payloadEq(["attributeId"], "game-name"), payloadEq(["value"], "first")],
    };
    current.project.effectTemplates.push(first, second);

    const result = apply(current, setMove(3, "chain"));
    expect(value(result.state, "game-name")).toBe("first");
    expect(value(result.state, "game-round")).toBe(9);
    expect(resolvedTemplates(result.events)).toEqual(["first", "second"]);
    const resolutions = result.events.filter((event) => event.type === "effect.resolved");
    expect(resolutions[0]!.sequence).toBeLessThan(resolutions[1]!.sequence);
  });

  it("uses authored order for two templates on one emitted event", () => {
    const current = state();
    const second = template("second", trigger("attribute.changed", "after", 2), setName(l("second")));
    const first = template("first", trigger("attribute.changed", "after", 1), setName(l("first")));
    for (const effect of [first, second]) {
      effect.trigger!.condition = {
        kind: "and", args: [payloadEq(["attributeId"], "game-round"), payloadEq(["value"], 3)],
      };
    }
    current.project.effectTemplates.push(second, first);

    const result = apply(current, setMove(3, "ordered"));
    expect(resolvedTemplates(result.events)).toEqual(["first", "second"]);
    expect(value(result.state, "game-name")).toBe("second");
    expect(result.events.some((event) => event.type === "decision.prompted")).toBe(false);
  });

  it("does not open emitted-event windows for unlisted, unused, or any triggers", () => {
    const unlisted = state();
    unlisted.project.effectTemplates.push(template("unlisted", trigger("move.applied"), setName(l("bad"))));
    const unlistedResult = apply(unlisted, setMove());
    expect(unlistedResult.events.some((event) =>
      event.type === "window.opened" && event.payload.windowName === "move.applied")).toBe(false);
    expect(value(unlistedResult.state, "game-name")).toBe("Café");

    const unused = state();
    unused.project.effectTemplates.push(template("unused", trigger("zone.shuffled"), setName(l("bad"))));
    const unusedResult = apply(unused, setMove());
    expect(unusedResult.events.some((event) =>
      event.type === "window.opened" && event.payload.windowName === "zone.shuffled")).toBe(false);

    const any = state();
    any.project.effectTemplates.push(template("any", trigger("any"), setName(l("any"))));
    const anyResult = apply(any, setMove());
    expect(anyResult.events.some((event) =>
      event.type === "window.opened" && event.payload.windowName === "attribute.changed")).toBe(false);
    expect(value(anyResult.state, "game-name")).toBe("any");
  });

  it("hits the automatic iteration cap and rolls back a self-triggering rule", () => {
    const current = state();
    current.project.ruleConfig = { maxAutomaticIterations: 3 };
    const loop = template("loop", trigger("attribute.changed"), setRound({
      kind: "add", args: [{ kind: "eventPayload", path: ["value"] }, l(1)],
    }));
    loop.trigger!.condition = payloadEq(["attributeId"], "game-round");
    current.project.effectTemplates.push(loop);
    const before = clone(current);

    const result = apply(current, setMove(3, "loop-move"));
    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(value(result.state, "game-round")).toBe(2);
    expect(value(result.state, "game-name")).toBe("Café");
    expect(result.state.openWindows).toEqual([]);
    expect(result.state.pendingDecision).toBeNull();
    expect(current).toEqual(before);
  });

  it("suspends and resumes a reaction prompt with exact replay", () => {
    const current = state();
    const reaction = template("prompted-reaction", trigger("attribute.changed"), {
      kind: "prompt",
      seatId: l("s1"), prompt: "React", required: true,
      options: [{
        type: "attribute.set",
        payload: { holder: l({ kind: "game" }), attributeId: l("game-round"), value: l(4) },
      }],
      then: setName(l("prompted")),
    });
    reaction.trigger!.condition = {
      kind: "and", args: [payloadEq(["attributeId"], "game-round"), payloadEq(["value"], 3)],
    };
    current.project.effectTemplates.push(reaction);
    const original = setMove(3, "original");

    const first = apply(current, original);
    expect(first.state.pendingDecision?.prompt).toBe("React");
    expect(first.state.pendingDecision?.options).toHaveLength(1);
    const answer = first.state.pendingDecision!.options[0]!;
    const second = apply(first.state, answer);
    expect(second.state.pendingDecision).toBeNull();
    expect(value(second.state, "game-round")).toBe(4);
    expect(value(second.state, "game-name")).toBe("prompted");
    const events = [...first.events, ...second.events];
    expect(replayMoves(current, [original, answer], events)).toEqual({
      state: second.state, events,
    });
  });

  it("exports the contract list and rejects when triggers on emitted events", () => {
    expect(EMITTED_EVENT_TYPES).toEqual([
      "component.moved", "component.stateChanged", "component.rolled", "attribute.changed",
      "attribute.transferred", "zone.shuffled", "action.taken", "phase.exited", "turn.changed",
      "modifier.started", "modifier.ended",
      "score.changed",
    ]);
    const valid = state();
    valid.project.effectTemplates.push(template("valid", trigger("attribute.changed")));
    expect(() => validateRuleDefinitions(valid.project, valid.seats)).not.toThrow();
    for (const eventType of EMITTED_EVENT_TYPES) {
      const invalid = state();
      invalid.project.effectTemplates.push(template("invalid", trigger(eventType, "when")));
      expect(() => validateRuleDefinitions(invalid.project, invalid.seats)).toThrow(/when trigger/);
    }
  });
});
