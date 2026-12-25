import { describe, expect, it } from "vitest";

import { apply } from "../src/apply.js";
import { replayMoves } from "../src/replay.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  GameState,
  JsonValue,
  Move,
  TriggerDefinition,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function state(): GameState {
  const result = expressionState();
  result.project.phases = [];
  result.phasePointer = null;
  return result;
}

function setMove(value: JsonValue = 3, id = "move"): Move {
  return {
    id, type: "attribute.set", actor: "s1",
    payload: { holder: { kind: "game" }, attributeId: "game-round", value },
  };
}

function decline(): Move {
  return { id: "decline", type: "decision.decline", actor: "s1", payload: {} };
}

function value(stateValue: GameState, definitionId = "round"): JsonValue {
  return stateValue.attributes.find((attribute) => attribute.definitionId === definitionId)?.value ?? null;
}

function attributeIs(attributeId: string, expected: JsonValue): Expression {
  return { kind: "eq", args: [
    { kind: "attribute", holder: { kind: "game" }, attributeId }, l(expected),
  ] };
}

function payloadIs(path: string[], expected: JsonValue): Expression {
  return { kind: "eq", args: [{ kind: "eventPayload", path }, l(expected)] };
}

function setAttribute(attributeId: string, attributeValue: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId, value: attributeValue };
}

function addTemplate(
  stateValue: GameState, id: string, compiled: EffectNode, trigger?: TriggerDefinition,
): void {
  const template: EffectTemplateDefinition = {
    id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled, sourceId: "source",
    ...(trigger === undefined ? {} : { trigger }),
  };
  stateValue.project.effectTemplates.push(template);
}

function addRule(
  stateValue: GameState, id: string, condition: Expression, compiled: EffectNode,
): void {
  stateValue.project.standingRules.push({
    id, name: id, condition, effectTemplateId: `${id}-effect`, sourceId: "source",
  });
  addTemplate(stateValue, `${id}-effect`, compiled);
}

function trigger(eventType: string, timing: "when" | "after" = "after"): TriggerDefinition {
  return { eventType, timing, order: 0, optional: false };
}

function prompt(label: string, answer: string, then: EffectNode): EffectNode {
  return {
    kind: "prompt", seatId: l("s1"), prompt: label, required: true,
    options: [{ type: "custom.choice", payload: { value: l(answer) } }], then,
  };
}

describe("settle transaction", () => {
  it("runs a standing rule after the move and advances the move counter once", () => {
    const current = state();
    addRule(current, "after-move", attributeIs("round", 3), setAttribute("round", l(4)));
    const before = clone(current);
    const result = apply(current, setMove());

    expect(value(result.state)).toBe(4);
    expect(result.state.sequence.nextMoveSequence).toBe(before.sequence.nextMoveSequence + 1);
    expect(result.events.some((event) => event.type === "standingRule.checked")).toBe(true);
    expect(result.state.turnEvents).toEqual(result.events);
    expect(replayMoves(current, [setMove()], result.events)).toEqual(result);
  });

  it("feeds standing rules and emitted-event reactions to a fixed point", () => {
    const current = state();
    addRule(current, "prepare", {
      kind: "and", args: [attributeIs("round", 3), attributeIs("game-name", "Café")],
    }, setAttribute("game-name", l("ready")));
    addTemplate(current, "react", setAttribute("round", l(4)), trigger("attribute.changed"));
    current.project.effectTemplates.at(-1)!.trigger!.condition = {
      kind: "and", args: [payloadIs(["attributeId"], "game-name"), payloadIs(["value"], "ready")],
    };
    addRule(current, "finish", {
      kind: "and", args: [attributeIs("round", 4), attributeIs("game-name", "ready")],
    }, setAttribute("game-name", l("done")));

    const result = apply(current, setMove());
    expect(value(result.state)).toBe(4);
    expect(value(result.state, "game-name")).toBe("done");
    expect(result.events.filter((event) => event.type === "effect.resolved")
      .map((event) => event.payload.templateId)).toEqual(["react"]);
    expect(result.state.pendingDecision).toBeNull();
  });

  it("rejects the whole move when settle exceeds the iteration cap", () => {
    const current = state();
    current.project.ruleConfig = { maxAutomaticIterations: 2 };
    addRule(current, "always", l(true), { kind: "noop" });
    const before = clone(current);
    const result = apply(current, setMove());

    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(result.state.attributes).toEqual(before.attributes);
    expect(result.state.sequence.nextMoveSequence).toBe(before.sequence.nextMoveSequence + 1);
    expect(result.state.turnEvents).toEqual(result.events);
    expect(current).toEqual(before);
  });

  it("settles a cancelled move", () => {
    const current = state();
    addTemplate(current, "cancel", { kind: "replaceEvent", effect: null }, trigger("attribute.set", "when"));
    addRule(current, "after-cancel", attributeIs("round", 2), setAttribute("round", l(4)));
    const result = apply(current, setMove());

    expect(result.events.some((event) => event.type === "move.cancelled")).toBe(true);
    expect(result.events.some((event) => event.type === "move.applied")).toBe(false);
    expect(value(result.state)).toBe(4);
  });

  it("expires a modifier after its one event", () => {
    const current = state();
    addTemplate(current, "temporary", {
      kind: "startModifier", modifier: {
        id: "temporary-modifier", sourceId: l("card"), ruleId: "temporary-rule", ruleSourceId: "source",
        scope: { kind: "all" }, duration: { kind: "event", eventType: "attribute.changed" }, value: l(false),
      },
    }, trigger("attribute.set", "when"));
    const result = apply(current, setMove());

    expect(result.state.modifiers).toEqual([]);
    expect(result.events.map((event) => event.type)).toEqual(expect.arrayContaining([
      "modifier.started", "attribute.changed", "modifier.ended",
    ]));
    expect(result.events.findIndex((event) => event.type === "modifier.ended"))
      .toBeGreaterThan(result.events.findIndex((event) => event.type === "attribute.changed"));
  });

  it("suspends and resumes a settle prompt without rolling back the committed move", () => {
    const current = state();
    addRule(current, "ask-settle", {
      kind: "and", args: [attributeIs("round", 3), attributeIs("game-name", "Café")],
    }, prompt("Settle choice", "settled", setAttribute("game-name", { kind: "answer", path: ["value"] })));
    const original = setMove();
    const first = apply(current, original);

    expect(first.state.pendingDecision?.prompt).toBe("Settle choice");
    expect(first.state.pendingDecision?.continuation?.stage).toBe("settle");
    expect(first.state.pendingDecision?.continuation?.move).toBeNull();
    expect(first.state.pendingDecision?.continuation?.originalState.attributes)
      .toEqual(first.state.attributes);
    expect(first.state.sequence.nextMoveSequence).toBe(current.sequence.nextMoveSequence + 1);

    const answer = first.state.pendingDecision!.options[0]!;
    const second = apply(first.state, answer);
    const events = [...first.events, ...second.events];
    expect(second.state.pendingDecision).toBeNull();
    expect(value(second.state)).toBe(3);
    expect(value(second.state, "game-name")).toBe("settled");
    expect(events.map((event) => event.sequence)).toEqual(Array.from({ length: events.length }, (_, index) => index + 1));
    expect(replayMoves(current, [original, answer], events)).toEqual({ state: second.state, events });
  });

  it("treats a required settle decline as a rejected answer, not a move rollback", () => {
    const current = state();
    addRule(current, "ask-settle", {
      kind: "and", args: [attributeIs("round", 3), attributeIs("game-name", "Café")],
    }, prompt("Settle choice", "settled", setAttribute("game-name", l("settled"))));
    const first = apply(current, setMove());
    const declined = apply(first.state, decline());

    expect(declined.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(declined.state.pendingDecision?.continuation?.stage).toBe("settle");
    expect(declined.state.pendingDecision?.continuation?.entries.at(-1)?.kind).toBe("rejected");
    expect(value(declined.state)).toBe(3);
    expect(value(declined.state, "game-name")).toBe("Café");

    const answer = declined.state.pendingDecision!.options[0]!;
    const resumed = apply(declined.state, answer);
    expect(value(resumed.state)).toBe(3);
    expect(value(resumed.state, "game-name")).toBe("settled");
    expect(resumed.state.pendingDecision).toBeNull();
  });

  it("rejects a plain move when its settle run fails", () => {
    const current = state();
    addRule(current, "bad-settle", attributeIs("round", 3), setAttribute("round", l(1.5)));
    const before = clone(current);
    const result = apply(current, setMove());

    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(result.state.attributes).toEqual(before.attributes);
    expect(result.state.modifiers).toEqual(before.modifiers);
    expect(result.state.pendingDecision).toBeNull();
    expect(current).toEqual(before);
  });

  it("rejects only the answer when settle fails after a resumed move", () => {
    const current = state();
    addTemplate(current, "ask-move", prompt(
      "Move choice", "chosen", { kind: "noop" },
    ), trigger("attribute.set", "when"));
    addRule(current, "bad-settle", attributeIs("round", 3), setAttribute("round", l(1.5)));
    const first = apply(current, setMove());
    expect(first.state.pendingDecision?.continuation?.stage).toBe("move");

    const answer = first.state.pendingDecision!.options[0]!;
    const second = apply(first.state, answer);
    expect(second.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(second.state.pendingDecision?.continuation?.stage).toBe("move");
    expect(second.state.pendingDecision?.continuation?.entries.at(-1)?.kind).toBe("rejected");
    expect(value(second.state)).toBe(2);
    expect([...first.events, ...second.events].map((event) => event.sequence))
      .toEqual(Array.from({ length: first.events.length + second.events.length }, (_, index) => index + 1));
  });

  it("drives prompts in both stages with contiguous replay equality", () => {
    const current = state();
    addTemplate(current, "ask-move", prompt(
      "Move choice", "move-choice", setAttribute("game-name", l("move-prompted")),
    ), trigger("attribute.set", "when"));
    addRule(current, "ask-settle", {
      kind: "and", args: [attributeIs("round", 3), attributeIs("game-name", "move-prompted")],
    }, prompt("Settle choice", "settle-choice", setAttribute("game-name", {
      kind: "answer", path: ["value"],
    })));

    const original = setMove();
    const initial = apply(current, original);
    let currentState = initial.state;
    let events = initial.events;
    const answers: Move[] = [];
    const prompts: Array<string | null> = [];
    for (let index = 0; index < 4 && currentState.pendingDecision !== null; index += 1) {
      prompts.push(currentState.pendingDecision.prompt);
      const answer = currentState.pendingDecision.options[0]!;
      answers.push(answer);
      const result = apply(currentState, answer);
      currentState = result.state;
      events = [...events, ...result.events];
    }

    expect(prompts).toEqual(["Move choice", "Settle choice"]);
    expect(currentState.pendingDecision).toBeNull();
    expect(value(currentState)).toBe(3);
    expect(value(currentState, "game-name")).toBe("settle-choice");
    expect(events.map((event) => event.sequence)).toEqual(Array.from({ length: events.length }, (_, index) => index + 1));
    expect(replayMoves(current, [original, ...answers], events)).toEqual({ state: currentState, events });
  });
});
