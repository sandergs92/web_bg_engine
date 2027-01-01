import { describe, expect, it } from "vitest";

import { apply, redactEventsFor, replayMoves, validateRuleDefinitions } from "../src/index.js";
import { runEffect } from "../src/effects.js";
import type { EffectScope } from "../src/effects.js";
import { createRun } from "../src/runtime.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  CoreActionDefinition,
  EffectNode,
  EffectTemplateDefinition,
  EventCause,
  Expression,
  GameState,
  JsonValue,
  Move,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const none: EventCause = { moveId: null, clauseId: null, effectId: null, parentSequence: null };

function fixture(): GameState {
  const state = copy(expressionState());
  state.project.coreActions = [];
  state.project.derivedValues = [];
  state.project.effectTemplates = [];
  state.project.phases = [];
  delete state.project.scoring;
  state.phasePointer = null;
  state.pendingDecision = null;
  state.openWindows = [];
  state.modifiers = [];
  state.turnEvents = [];
  return state;
}

function scope(): EffectScope {
  return { sourceComponentId: null, event: null, parameters: {}, cause: none };
}

function template(
  id: string,
  value: number,
  compiled?: EffectNode,
  trigger?: EffectTemplateDefinition["trigger"],
): EffectTemplateDefinition {
  return {
    id,
    name: id,
    textPattern: "",
    sourceId: "source",
    workspace: {},
    parameters: { value },
    compiled: compiled ?? {
      kind: "setAttribute",
      holder: { kind: "game" },
      attributeId: "round",
      value: { kind: "parameter", name: "value" },
    },
    ...(trigger === undefined ? {} : { trigger }),
  };
}

function references(state: GameState): void {
  const definition = state.project.componentDefinitions[0]!;
  definition.clauses = [
    {
      id: "clause-one", sourceText: "one", effectTemplateId: "clause-one",
      parameters: { value: 1 }, status: "mapped",
    },
    {
      id: "clause-two", sourceText: "two", effectTemplateId: "clause-two",
      parameters: { value: 2 }, status: "mapped",
    },
  ];
  definition.icons = [
    { id: "icon", name: "icon", effectTemplateId: "icon", actionId: null, parameters: { value: 3 } },
    {
      id: "triggered-icon", name: "triggered", effectTemplateId: "triggered",
      actionId: null, parameters: { value: 99 },
    },
  ];
  definition.keywords = ["keyword"];
}

function runComponentEffect(state: GameState, componentId = "card") {
  const run = createRun("move", state, null, []);
  runEffect(run, { kind: "componentEffect", componentId: l(componentId) }, scope());
  return run;
}

function actionWithEffect(effectTemplateId?: string): CoreActionDefinition {
  return {
    id: "act", name: "Act", condition: l(true), cost: l(0), sourceId: "source",
    ...(effectTemplateId === undefined ? {} : { effectTemplateId }),
    budgetExempt: false,
    moves: [{ type: "custom.play", payload: {} }],
  };
}

describe("componentEffect", () => {
  it("runs clauses, icons and keywords in order with parameters and trigger causes", () => {
    const state = fixture();
    references(state);
    state.project.effectTemplates = [
      template("clause-one", 0),
      template("clause-two", 0),
      template("icon", 0),
      template("keyword", 4),
      template("triggered", 99, undefined, {
        eventType: "any", timing: "after", optional: false, order: 0,
      }),
    ];
    const run = runComponentEffect(state);
    const changed = run.events.filter((event) => event.type === "attribute.changed");
    expect(changed.map((event) => event.payload.value)).toEqual([1, 2, 3, 4]);
    expect(changed.map((event) => event.cause.clauseId)).toEqual([
      "clause-one", "clause-two", null, null,
    ]);
    expect(changed.map((event) => event.cause.effectId)).toEqual([
      "clause-one", "clause-two", "icon", "keyword",
    ]);
    for (const event of changed) {
      expect(event.cause.componentId).toBe("card");
      expect(event.cause.rule).toEqual({ kind: "effectTemplate", id: event.cause.effectId });
    }
    expect(run.events.some((event) => event.payload.value === 99)).toBe(false);
  });

  it("does nothing without an untriggered reference and exposes the piece as source", () => {
    const empty = fixture();
    const before = copy(empty);
    const run = runComponentEffect(empty);
    expect(run.state).toEqual(before);
    expect(run.events).toEqual([]);
    expect(run.iterations).toBe(0);

    const state = fixture();
    state.project.componentDefinitions[0]!.keywords = ["source"];
    state.project.effectTemplates = [template("source", 0, {
      kind: "setAttribute",
      holder: { kind: "game" },
      attributeId: "game-name",
      value: { kind: "sourceComponent" },
    })];
    const sourced = runComponentEffect(state);
    expect(sourced.events.find((event) => event.type === "attribute.changed")?.payload.value)
      .toBe("card");
  });

  it("redacts a hidden piece cause but keeps a public top piece cause", () => {
    const state = fixture();
    const zone = state.project.zoneDefinitions[0]!;
    zone.visibility = "owner-only";
    zone.owner = "s1";
    zone.topVisible = true;
    state.project.componentDefinitions[0]!.keywords = ["effect"];
    state.components.find((component) => component.id === "pawn")!.attributes.push({
      id: "pawn-data", definitionId: "data", name: "Data", type: "json", value: {},
    });
    state.project.effectTemplates = [template("effect", 0, {
      kind: "setAttribute",
      holder: { kind: "component", componentId: { kind: "sourceComponent" } },
      attributeId: "data",
      value: l(1),
    })];

    const lower = runComponentEffect(state, "card");
    const lowerEvent = lower.events.find((event) => event.type === "attribute.changed")!;
    expect(lowerEvent.visibility).toBe("owner-only");
    expect(lowerEvent.cause.componentId).toBe("card");
    expect(redactEventsFor(lower.events, lower.state, "s2")
      .filter((event) => event.type === "attribute.changed")).toEqual([]);
    const ownerEvent = redactEventsFor(lower.events, lower.state, "s1")
      .find((event) => event.type === "attribute.changed")!;
    expect(ownerEvent.cause.componentId).toBe("card");

    const top = runComponentEffect(state, "pawn");
    const topEvent = top.events.find((event) => event.type === "attribute.changed")!;
    expect(topEvent.visibility).toBe("public");
    const projected = redactEventsFor(top.events, top.state, "s2")
      .find((event) => event.type === "attribute.changed")!;
    expect(projected.cause.componentId).toBe("pawn");
  });

  it("runs through a core action and exactly replays the event stream", () => {
    const state = fixture();
    state.project.componentDefinitions[0]!.keywords = ["effect"];
    state.project.effectTemplates = [
      template("effect", 7),
      template("starter", 0, { kind: "componentEffect", componentId: l("card") }),
    ];
    state.project.coreActions = [actionWithEffect("starter")];
    const move: Move = { id: "play", type: "custom.play", actor: "s1", payload: {} };
    const result = apply(state, move);
    expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
    expect(result.state.attributes.find((attribute) => attribute.definitionId === "round")?.value)
      .toBe(7);
    const changed = result.events.find((event) => event.type === "attribute.changed")!;
    expect(changed.cause).toMatchObject({
      clauseId: null, effectId: "effect", componentId: "card",
      rule: { kind: "effectTemplate", id: "effect" },
    });
    expect(replayMoves(state, [move], result.events)).toEqual(result);
  });

  it("rejects hasLegalMove reached through a componentEffect cost", () => {
    const state = fixture();
    state.project.componentDefinitions[0]!.keywords = ["effect"];
    const effectTemplate = template("effect", 0, {
      kind: "if",
      condition: { kind: "hasLegalMove", seatId: l("s1") },
      then: { kind: "noop" },
    });
    state.project.effectTemplates = [effectTemplate];
    const action = actionWithEffect(undefined);
    delete action.effectTemplateId;
    action.costEffect = { kind: "componentEffect", componentId: l("piece") };
    state.project.coreActions = [action];
    expect(() => validateRuleDefinitions(state.project, state.seats))
      .toThrow(/cannot reach hasLegalMove/);
  });

  it("ends a self-running card at the iteration limit with a plain refusal and replay", () => {
    const state = fixture();
    state.project.ruleConfig = { maxAutomaticIterations: 3 };
    state.project.componentDefinitions[0]!.keywords = ["self"];
    state.project.effectTemplates = [
      template("self", 0, { kind: "componentEffect", componentId: l("card") }),
      template("starter", 0, { kind: "componentEffect", componentId: l("card") }),
    ];
    state.project.coreActions = [actionWithEffect("starter")];
    const move: Move = { id: "play-self", type: "custom.play", actor: "s1", payload: {} };
    const result = apply(state, move);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({
      type: "move.rejected", payload: { moveType: "custom.play", reason: "resolver refused" },
    });
    expect(result.state.attributes.find((attribute) => attribute.definitionId === "round")?.value)
      .toBe(2);
    expect(replayMoves(state, [move], result.events)).toEqual(result);
  });
});

describe("componentEffect reference validation regressions", () => {
  it("rejects missing clause and icon template IDs", () => {
    for (const kind of ["clause", "icon"] as const) {
      const state = fixture();
      const definition = state.project.componentDefinitions[0]!;
      definition.clauses = [];
      definition.icons = [];
      if (kind === "clause") {
        definition.clauses = [{
          id: "bad-clause", sourceText: "bad", effectTemplateId: "missing",
          parameters: {}, status: "mapped",
        }];
      } else {
        definition.icons = [{
          id: "bad-icon", name: "bad", effectTemplateId: "missing",
          actionId: null, parameters: {},
        }];
      }
      state.project.effectTemplates = [template("starter", 0, {
        kind: "componentEffect", componentId: l("piece"),
      })];
      expect(() => validateRuleDefinitions(state.project, state.seats))
        .toThrow(/Unknown effect template "missing"/);
    }
  });
});
