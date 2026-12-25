import { describe, expect, it } from "vitest";
import { hasLegalMove } from "../src/core-actions.js";
import { evaluateExpression, validateRuleDefinitions } from "../src/index.js";
import type {
  CoreActionDefinition,
  EffectNode,
  Expression,
  GameState,
  JsonValue,
  PhaseDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const legal = (seatId: Expression = l("s1")): Expression => ({ kind: "hasLegalMove", seatId });
const ref = (id: string): Expression => ({ kind: "derived", derivedValueId: id });
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const noop: EffectNode = { kind: "noop" };

function action(
  id: string,
  overrides: Partial<CoreActionDefinition> = {},
): CoreActionDefinition {
  return {
    id,
    name: id,
    condition: l(true),
    cost: l(0),
    sourceId: "source",
    moves: [{ type: "custom.play", payload: { value: l(id) } }],
    budgetExempt: false,
    ...overrides,
  };
}

function stateWith(
  actions: CoreActionDefinition[],
  phaseOverrides: Partial<PhaseDefinition> = {},
  withPhases = true,
): GameState {
  const state = expressionState();
  state.project.coreActions = actions;
  if (!withPhases) {
    state.project.phases = [];
    state.phasePointer = null;
    return state;
  }
  state.project.phases = [{
    ...state.project.phases[0]!,
    active: l(["s1", "s2"]),
    legalMoveIds: actions.map((candidate) => candidate.id),
    ...phaseOverrides,
  }];
  state.phasePointer = "phase";
  return state;
}

function evaluate(state: GameState, expression: Expression = legal()): JsonValue {
  return evaluateExpression(expression, { state });
}

function validate(state: GameState): void {
  validateRuleDefinitions(state.project, state.seats);
}

function addScore(state: GameState, value: number): void {
  if (!state.project.attributes.some((attribute) => attribute.id === "score")) {
    state.project.attributes.push({
      id: "score", name: "Score", type: "number", defaultValue: 0,
    });
  }
  state.attributes.push({
    id: "game-score", definitionId: "score", name: "Score", type: "number", value,
  });
  state.seats.find((seat) => seat.id === "s1")!.attributes.push({
    id: "seat-score", definitionId: "score", name: "Score", type: "number", value: 0,
  });
}

function transferCost(amount: number): EffectNode {
  return {
    kind: "transferAttribute",
    fromHolder: { kind: "game" },
    fromAttributeId: "score",
    toHolder: { kind: "seat", seatId: l("s1") },
    toAttributeId: "score",
    amount: l(amount),
  };
}

function setRound(actionId = "primitive"): CoreActionDefinition {
  return action(actionId, {
    moves: [{
      type: "attribute.set",
      payload: {
        holder: l({ kind: "game" }),
        attributeId: l("game-round"),
        value: l(4),
      },
    }],
  });
}

describe("hasLegalMove expression", () => {
  it("returns true for a payable primitive and a custom move", () => {
    expect(evaluate(stateWith([setRound()]))).toBe(true);
    expect(evaluate(stateWith([action("custom")]))).toBe(true);
  });

  it("returns false for an inactive seat, an exhausted budget, and an unaffordable cost", () => {
    const inactive = stateWith([action("action")], { active: l("s2") });
    expect(evaluate(inactive)).toBe(false);
    expect(evaluate(inactive, legal(l("s2")))).toBe(true);

    const exhausted = stateWith([action("action")], { actionBudget: 0 });
    expect(evaluate(exhausted)).toBe(false);

    const poor = stateWith([action("action", { cost: l(2), costEffect: transferCost(2) })]);
    addScore(poor, 1);
    expect(evaluate(poor)).toBe(false);

    const rich = stateWith([action("action", { cost: l(2), costEffect: transferCost(2) })]);
    addScore(rich, 5);
    expect(evaluate(rich)).toBe(true);
  });

  it("returns false when the primitive resolver refuses a move", () => {
    const state = stateWith([action("bad", {
      moves: [{
        type: "attribute.set",
        payload: {
          holder: l({ kind: "game" }),
          attributeId: l("missing"),
          value: l(4),
        },
      }],
    })]);
    expect(evaluate(state)).toBe(false);
  });

  it("works without phases and inside a derived value", () => {
    const withoutPhases = stateWith([action("action")], {}, false);
    expect(evaluate(withoutPhases, legal(l("s1")))).toBe(true);
    expect(evaluate(withoutPhases, legal(l("s2")))).toBe(true);

    const derived = stateWith([action("action")]);
    derived.project.derivedValues = [{
      id: "can-play", name: "Can play", formula: legal(), sourceId: "source",
    }];
    expect(evaluate(derived, ref("can-play"))).toBe(true);
    expect(() => validate(derived)).not.toThrow();
  });

  it("counts a suspended cost as payable", () => {
    const state = stateWith([action("action", {
      cost: l(1),
      costEffect: {
        kind: "prompt",
        seatId: l("s1"),
        prompt: "Pay",
        required: true,
        options: [{ type: "choice", payload: { value: l("pay") } }],
        then: transferCost(1),
      },
    })]);
    addScore(state, 5);
    expect(evaluate(state)).toBe(true);
  });

  it("passes through condition and move-generation errors", () => {
    const badCondition = stateWith([action("action", {
      condition: { kind: "div", args: [l(1), l(0)] },
    })]);
    expect(() => evaluate(badCondition)).toThrow(/nonzero/);

    const badGenerated = stateWith([action("action", {
      generatedMoves: { of: l("not an array"), move: { type: "generated", payload: {} } },
    })]);
    expect(() => evaluate(badGenerated)).toThrow(/array/);
  });

  it("throws the runtime cycle guard on a hand-built cyclic state", () => {
    const state = stateWith([action("action", { condition: legal() })]);
    expect(() => evaluate(state)).toThrow(/cycle/);
  });

  it("does not change state or append events", () => {
    const state = stateWith([action("action", { cost: l(1), costEffect: transferCost(1) })]);
    addScore(state, 5);
    const before = copy(state);
    expect(hasLegalMove(state, "s1", [])).toBe(true);
    expect(state).toEqual(before);
    expect(state.turnEvents).toEqual(before.turnEvents);
  });
});

describe("hasLegalMove validation", () => {
  it("rejects direct use in every forbidden core-action field", () => {
    const cases: Array<[string, (state: GameState) => void]> = [
      ["condition", (state) => { state.project.coreActions[0]!.condition = legal(); }],
      ["cost", (state) => { state.project.coreActions[0]!.cost = legal(); }],
      ["costEffect", (state) => {
        state.project.coreActions[0]!.costEffect = {
          kind: "setAttribute", holder: { kind: "component", componentId: l("piece") }, attributeId: "data", value: legal(),
        };
      }],
      ["moves", (state) => { state.project.coreActions[0]!.moves[0]!.payload.value = legal(); }],
      ["generatedMoves", (state) => {
        state.project.coreActions[0]!.generatedMoves = {
          of: l(["x"]),
          move: { type: "generated", payload: { value: legal() } },
        };
      }],
    ];
    for (const [field, edit] of cases) {
      const state = stateWith([action("action")]);
      edit(state);
      expect(() => validate(state), field).toThrow(/action.*hasLegalMove/);
    }
  });

  it("rejects phase active use and an indirect chain through two derived values", () => {
    const phase = stateWith([action("action")], { active: legal() });
    expect(() => validate(phase)).toThrow(/phase.*hasLegalMove/);

    const indirect = stateWith([action("action", { condition: ref("first") })]);
    indirect.project.derivedValues = [
      { id: "first", name: "First", formula: ref("second"), sourceId: "source" },
      { id: "second", name: "Second", formula: legal(), sourceId: "source" },
    ];
    expect(() => validate(indirect)).toThrow(/action.*hasLegalMove/);
  });

  it("finds use through templates in a cost effect, in validation and at runtime", () => {
    const state = stateWith([action("looping", {
      cost: l(1), costEffect: { kind: "template", effectTemplateId: "outer" },
    })]);
    const template = (id: string, compiled: EffectNode) => ({
      id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled, sourceId: "source",
    });
    state.project.effectTemplates = [
      template("outer", { kind: "template", effectTemplateId: "inner" }),
      template("inner", { kind: "if", condition: legal(l("s2")), then: noop }),
    ];
    expect(() => validate(state)).toThrow(/Core action "looping" cannot reach hasLegalMove/);
    expect(() => evaluate(state)).toThrow(/cycle/);
  });

  it("finds use through a derived zone link", () => {
    const state = stateWith([action("adjacent", {
      condition: { kind: "eq", args: [{ kind: "adjacentZones", zoneId: l("zone") }, l([])] },
    })]);
    state.project.derivedValues = [{ id: "open", name: "Open", sourceId: "source", formula: legal() }];
    expect(() => validate(state)).not.toThrow();
    state.project.zoneDefinitions[0]!.adjacency = [{
      id: "link", zoneId: "zone-def", targetZoneId: "hand-def", kind: "derived", derivedValueId: "open",
    }];
    expect(() => validate(state)).toThrow(/Core action "adjacent" cannot reach hasLegalMove/);
    expect(() => evaluate(state)).toThrow(/cycle/);
  });

  it("treats a failing cost as an unavailable move, as apply does", () => {
    const failing: EffectNode = {
      kind: "if", condition: { kind: "eq", args: [{ kind: "div", args: [l(1), l(0)] }, l(1)] }, then: noop,
    };
    expect(evaluate(stateWith([action("broken", { cost: l(1), costEffect: failing })]))).toBe(false);
  });

  it("validates seatId references", () => {
    const state = stateWith([action("action")]);
    state.project.derivedValues = [{
      id: "bad", name: "Bad", formula: legal(l("missing")), sourceId: "source",
    }];
    expect(() => validate(state)).toThrow(/Unknown ID "missing"/);
  });

  it("allows use in effects, triggers, standing rules, end conditions, scoring, and other derived values", () => {
    const state = stateWith([action("action")]);
    state.project.derivedValues = [{
      id: "legal-derived", name: "Legal", formula: legal(), sourceId: "source",
    }];
    state.project.effectTemplates = [{
      id: "effect", name: "Effect", textPattern: "", parameters: {}, workspace: {},
      compiled: { kind: "if", condition: legal(), then: noop, else: noop },
      sourceId: "source",
      trigger: {
        eventType: "custom", timing: "after", optional: false, order: 0, condition: legal(),
      },
    }];
    state.project.coreActions[0]!.effectTemplateId = "effect";
    state.project.standingRules = [{
      id: "standing", name: "Standing", condition: ref("legal-derived"),
      effectTemplateId: "effect", sourceId: "source",
    }];
    state.project.phases[0]!.endCondition = legal();
    state.project.scoring = {
      ...state.project.scoring!, score: legal(), result: legal(),
    };
    expect(() => validate(state)).not.toThrow();
  });
});
