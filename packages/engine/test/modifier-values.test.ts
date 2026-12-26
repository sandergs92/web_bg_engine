import { describe, expect, it } from "vitest";
import { apply } from "../src/apply.js";
import { availableActions } from "../src/core-actions.js";
import { evaluateExpression } from "../src/derived.js";
import { modifierValue } from "../src/modifier-values.js";
import { createRun } from "../src/runtime.js";
import { openWindow } from "../src/windows.js";
import type {
  CoreActionDefinition,
  EffectTemplateDefinition,
  Expression,
  GameEvent,
  GameState,
  JsonValue,
  ModifierInstance,
  ModifierScope,
  Move,
  PhaseDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function modifier(
  ruleId: string,
  value: JsonValue,
  scope: ModifierScope = { kind: "all" },
  startSequence?: number,
): ModifierInstance {
  return {
    id: `${ruleId}-modifier`, sourceId: "card", ruleId, scope, value,
    duration: { kind: "events", count: 100 },
    ...(startSequence === undefined ? {} : { startSequence }),
  };
}

function action(id: string, overrides: Partial<CoreActionDefinition> = {}): CoreActionDefinition {
  return {
    id, name: id, condition: l(true), cost: l(0), sourceId: "source",
    moves: [{ type: "custom.play", payload: { value: l(id) } }], budgetExempt: false,
    ...overrides,
  };
}

function actionState(
  actions: CoreActionDefinition[],
  phaseOverrides: Partial<PhaseDefinition> = {},
): GameState {
  const state = expressionState();
  state.project.coreActions = actions;
  state.project.phases = [{
    ...state.project.phases[0]!, active: l(["s1", "s2"]),
    legalMoveIds: actions.map((candidate) => candidate.id), kind: "phase",
    ...phaseOverrides,
  }];
  state.phasePointer = "phase";
  return state;
}

function taken(budgetExempt = false): GameEvent {
  return {
    sequence: 1, actor: "s1", type: "action.taken",
    payload: { actionId: "normal", budgetExempt }, visibility: "public", viewers: [],
    cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
  };
}

function derived(state: GameState, id: string, seatId?: string): JsonValue {
  return evaluateExpression({
    kind: "derived", derivedValueId: id,
    ...(seatId === undefined ? {} : { seatId: l(seatId) }),
  }, { state });
}

function template(id: string, sourceId = "source"): EffectTemplateDefinition {
  return {
    id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled: { kind: "noop" },
    sourceId, trigger: { eventType: "attribute.set", timing: "when", order: 0, optional: false },
  };
}

function windowState(value: JsonValue): GameState {
  const state = expressionState();
  state.project.phases = [];
  state.phasePointer = null;
  state.project.effectTemplates = [template("effect")];
  state.modifiers = [modifier("effect", value)];
  return state;
}

function setMove(): Move {
  return {
    id: "set", type: "attribute.set", actor: "s1",
    payload: { holder: { kind: "game" }, attributeId: "game-round", value: 4 },
  };
}

describe("modifier values", () => {
  it("uses the highest start sequence and list order for legacy instances", () => {
    const state = expressionState();
    state.modifiers = [
      modifier("rule", "highest", { kind: "all" }, 20),
      modifier("rule", "lowest", { kind: "all" }, 10),
    ];
    expect(modifierValue(state, "rule", {})).toBe("highest");
    state.modifiers = [modifier("rule", "first"), modifier("rule", "second")];
    expect(modifierValue(state, "rule", {})).toBe("second");
  });

  it("matches seat scope and follows a component through zones", () => {
    const state = expressionState();
    state.modifiers = [
      modifier("seat-rule", 5, { kind: "seat", seatId: "s1" }),
      modifier("zone-rule", 6, { kind: "zone", zoneId: "zone" }),
    ];
    expect(modifierValue(state, "seat-rule", { seatId: "s1" })).toBe(5);
    expect(modifierValue(state, "seat-rule", { seatId: "s2" })).toBeUndefined();
    expect(modifierValue(state, "zone-rule", { componentId: "card" })).toBe(6);
    state.components.find((component) => component.id === "card")!.zoneId = "hand::s1";
    expect(modifierValue(state, "zone-rule", { componentId: "card" })).toBeUndefined();
  });

  it("raises a per-seat hand limit only for the matching seat", () => {
    const state = expressionState();
    state.project.derivedValues = [{
      id: "handLimit", name: "Hand limit", sourceId: "source", perSeat: true,
      formula: {
        kind: "zoneCount",
        zoneId: { kind: "perSeatZone", zoneId: l("hand"), seatId: { kind: "item" } },
      },
    }];
    state.modifiers = [modifier("handLimit", 5, { kind: "seat", seatId: "s1" })];
    expect(derived(state, "handLimit", "s1")).toBe(5);
    expect(derived(state, "handLimit", "s2")).toBe(0);
  });

  it("clones a derived modifier result", () => {
    const state = expressionState();
    state.project.derivedValues = [{
      id: "object", name: "Object", sourceId: "source", formula: l({ original: true }),
    }];
    state.modifiers = [modifier("object", { nested: [1] })];
    const first = derived(state, "object") as { nested: number[] };
    expect(first).toEqual({ nested: [1] });
    expect(derived(state, "object")).toBe(first);
  });

  it("replaces core action conditions in both directions", () => {
    const enabled = actionState([action("action", { condition: l(false) })]);
    enabled.modifiers = [modifier("action", true)];
    expect(availableActions(enabled, "s1")).toHaveLength(1);
    const disabled = actionState([action("action")]);
    disabled.modifiers = [modifier("action", false)];
    expect(availableActions(disabled, "s1")).toEqual([]);
    const object = actionState([action("action", { condition: l(false) })]);
    object.modifiers = [modifier("action", { condition: true, budgetExempt: true })];
    expect(availableActions(object, "s1")[0]?.budgetExempt).toBe(true);
  });

  it("exempts one action from an exhausted budget", () => {
    const state = actionState([action("normal"), action("free", { budgetExempt: true })], { actionBudget: 0 });
    state.modifiers = [modifier("normal", { budgetExempt: true })];
    const available = availableActions(state, "s1");
    expect(available.map((entry) => entry.action.id)).toEqual(["normal", "free"]);
    expect(available[0]?.budgetExempt).toBe(true);
    const result = apply(state, available[0]!.moves[0]!);
    expect(result.events.find((event) => event.type === "action.taken")?.payload.budgetExempt).toBe(true);
  });

  it("raises the current phase budget, including when none was authored", () => {
    const state = actionState([action("normal")], { actionBudget: 1 });
    state.turnEvents = [taken()];
    state.modifiers = [modifier("phase", 2)];
    expect(availableActions(state, "s1")).toHaveLength(1);
    state.modifiers = [modifier("phase", 1)];
    expect(availableActions(state, "s1")).toEqual([]);
    delete state.project.phases[0]!.actionBudget;
    state.modifiers = [modifier("phase", 0)];
    expect(availableActions(state, "s1")).toEqual([]);
    state.modifiers = [modifier("phase", 2)];
    expect(availableActions(state, "s1")).toHaveLength(1);
  });

  it("rejects wrong action and phase modifier values with the rule name", () => {
    const actionValues: JsonValue[] = ["bad", 1, null, [], { condition: "yes" }, { extra: true }];
    for (const value of actionValues) {
      const state = actionState([action("action")]);
      state.modifiers = [modifier("action", value)];
      expect(() => availableActions(state, "s1")).toThrow(/action/);
    }
    const phaseValues: JsonValue[] = [true, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "2"];
    for (const value of phaseValues) {
      const state = actionState([action("action")], { actionBudget: 1 });
      state.modifiers = [modifier("phase", value)];
      expect(() => availableActions(state, "s1")).toThrow(/phase/);
    }
  });

  it("suppresses only false template modifiers and rejects other value types", () => {
    const suppressed = apply(windowState(false), setMove());
    expect(suppressed.events.some((event) => event.type === "effect.queued")).toBe(false);
    const allowed = apply(windowState(true), setMove());
    expect(allowed.events.some((event) => event.type === "effect.queued")).toBe(true);

    const state = windowState(1);
    const run = createRun("move", state, null, []);
    const event: GameEvent = {
      sequence: 0, actor: "s1", type: "attribute.set", payload: {}, visibility: "public", viewers: [],
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
    };
    expect(() => openWindow(run, "when", {
      type: "attribute.set", isPhase: false, event, cause: event.cause,
    })).toThrow(/effect/);
  });

  it("uses the source component owner as the template controller subject", () => {
    const state = windowState(false);
    state.project.rulebook.sources.push({ id: "cards", title: "Cards", version: "1", kind: "component" });
    state.project.componentDefinitions[0]!.clauses.push({
      id: "clause", sourceText: "clause", effectTemplateId: "effect", parameters: {}, status: "mapped",
    });
    state.project.effectTemplates = [template("effect", "cards")];
    state.modifiers = [modifier("effect", false, { kind: "seat", seatId: "s1" })];
    state.components = state.components.filter((component) => component.id === "card");
    const result = apply(state, { ...setMove(), actor: "s2" });
    expect(result.events.some((event) => event.type === "effect.queued")).toBe(false);
  });

  it("leaves state untouched when no modifier applies", () => {
    const state = actionState([action("action")]);
    const before = clone(state);
    expect(availableActions(state, "s1")).toHaveLength(1);
    expect(state).toEqual(before);
  });
});
