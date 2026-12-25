import { describe, expect, it } from "vitest";
import { runEffect } from "../src/effects.js";
import type { EffectScope } from "../src/effects.js";
import { enterPhase, findTransition } from "../src/phases.js";
import { GameOver, createRun } from "../src/runtime.js";
import type { Run } from "../src/runtime.js";
import { validateRuleDefinitions } from "../src/rules-schema.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  EffectNode,
  EffectTemplateDefinition,
  EventCause,
  Expression,
  GameEvent,
  GameState,
  JsonObject,
  JsonValue,
  PhaseDefinition,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function phase(
  id: string,
  parentId: string | null,
  nextPhaseId: string | null,
  overrides: Partial<PhaseDefinition> = {},
): PhaseDefinition {
  return {
    id, name: id, parentId, active: l("s1"), legalMoveIds: ["act"],
    endCondition: null, sourceId: "source", kind: "step", nextPhaseId,
    ...overrides,
  };
}

function stateWith(phases: PhaseDefinition[], pointer: string | null = phases[0]?.id ?? null): GameState {
  const state = expressionState();
  state.project.phases = phases;
  state.phasePointer = pointer;
  state.turn = 1;
  state.turnEvents = [];
  state.modifiers = [];
  state.project.effectTemplates = [];
  return state;
}

function makeRun(state: GameState): Run {
  return createRun("settle", state, null, []);
}

function event(type: string, payload: JsonObject = {}): GameEvent {
  return {
    sequence: 1, actor: "s1", type, payload, visibility: "public", viewers: [],
    cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
  };
}

function entered(phaseId: string, kind = "step"): GameEvent {
  return event("phase.entered", { phaseId, kind, nextPhaseId: null });
}

function template(
  id: string,
  compiled: EffectNode,
  timing: "when" | "after" = "when",
  condition?: Expression,
): EffectTemplateDefinition {
  return {
    id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled, sourceId: "source",
    trigger: {
      eventType: "phase", timing, optional: false, order: 0,
      ...(condition === undefined ? {} : { condition }),
    },
  };
}

function effectScope(): EffectScope {
  const cause: EventCause = {
    moveId: "move", clauseId: "clause", effectId: "effect", parentSequence: 4,
    rule: { kind: "effectTemplate", id: "effect" },
  };
  return { sourceComponentId: null, event: null, parameters: {}, cause };
}

describe("phase entry and exit", () => {
  it("enters first children in authored order and re-enters an active ancestor", () => {
    const phases = [
      phase("root", null, "a", { kind: "round", legalMoveIds: [] }),
      phase("a", "root", "b", { legalMoveIds: [] }),
      phase("b", "a", "root", { legalMoveIds: [] }),
      phase("other", "root", "end", { legalMoveIds: [] }),
      phase("end", "other", null, { kind: "end", legalMoveIds: [] }),
    ];
    const run = makeRun(stateWith(phases, null));
    enterPhase(run, "root");
    expect(run.state.phasePointer).toBe("b");
    expect(run.events.filter((event) => event.type === "phase.entered")
      .map((event) => event.payload.phaseId)).toEqual(["root", "a", "b"]);

    const beforeExit = run.events.length;
    enterPhase(run, "a");
    const exited = run.events.slice(beforeExit).filter((event) => event.type === "phase.exited");
    expect(exited.map((event) => event.payload.phaseId)).toEqual(["b", "a"]);
    expect(exited.map((event) => event.cause.rule)).toEqual([
      { kind: "phase", id: "b" }, { kind: "phase", id: "a" },
    ]);
    expect(run.events.slice(beforeExit).filter((event) => event.type === "phase.entered")
      .map((event) => event.payload.phaseId)).toEqual(["a", "b"]);
    expect(run.state.phasePointer).toBe("b");
  });

  it("leaves the ended phase even when the next one is inside it", () => {
    const phases = [
      phase("root", null, "child", { endCondition: l(true) }),
      phase("middle", "root", "child"),
      phase("child", "root", "middle"),
    ];
    const run = makeRun(stateWith(phases, "middle"));
    const transition = findTransition(run)!;
    expect(transition).toEqual({ nextPhaseId: "child", endedPhaseId: "root" });
    enterPhase(run, transition.nextPhaseId, transition.endedPhaseId);
    const steps = run.events.filter((entry) => entry.type.startsWith("phase."))
      .map((entry) => `${entry.type} ${String(entry.payload.phaseId)}`);
    expect(steps).toEqual([
      "phase.exited middle", "phase.exited root", "phase.entered root", "phase.entered child",
    ]);

    const requested = makeRun(stateWith([
      phase("root", null, "child"), phase("child", "root", "root"),
    ], "root"));
    runEffect(requested, { kind: "endPhase" }, effectScope());
    expect(findTransition(requested)).toEqual({ nextPhaseId: "child", endedPhaseId: "root" });
  });

  it("keeps the first turn at one and starts later turn events with turn.changed", () => {
    const phases = [
      phase("root", null, "turn1", { kind: "round", legalMoveIds: [] }),
      phase("turn1", "root", "turn2", { kind: "turn" }),
      phase("step", "turn1", "turn2"),
      phase("turn2", "root", "end", { kind: "turn" }),
      phase("end", "turn2", null, { kind: "end", legalMoveIds: [] }),
    ];
    const run = makeRun(stateWith(phases, null));
    enterPhase(run, "turn1");
    expect(run.state.turn).toBe(1);
    expect(run.events.some((event) => event.type === "turn.changed")).toBe(false);

    expect(() => enterPhase(run, "turn2")).toThrow(GameOver);
    expect(run.state.turn).toBe(2);
    expect(run.state.turnEvents?.[0]).toMatchObject({
      type: "turn.changed", payload: { previous: 1, turn: 2 },
    });
    const change = run.events.findIndex((event) => event.type === "turn.changed");
    const window = run.events.findIndex((event, index) => index > change && event.type === "window.opened");
    expect(change).toBeGreaterThanOrEqual(0);
    expect(window).toBeGreaterThan(change);
    expect(run.events[change]?.cause.rule).toEqual({ kind: "phase", id: "turn2" });
  });

  it("opens phase windows with the phase id and kind in both timings", () => {
    const phases = [
      phase("root", null, "end", { kind: "round", legalMoveIds: [] }),
      phase("end", "root", null, { kind: "end", legalMoveIds: [] }),
    ];
    const state = stateWith(phases, null);
    const matches = {
      kind: "and", args: [
        { kind: "eq", args: [{ kind: "eventPayload", path: ["phaseId"] }, l("root")] },
        { kind: "eq", args: [{ kind: "eventPayload", path: ["kind"] }, l("round")] },
      ],
    } satisfies Expression;
    state.project.effectTemplates = [
      template("before", { kind: "noop" }, "when", matches),
      template("after", { kind: "noop" }, "after", matches),
    ];
    const run = makeRun(state);
    expect(() => enterPhase(run, "root")).toThrow(GameOver);
    expect(run.events.filter((event) => event.type === "effect.resolved")
      .map((event) => event.payload.templateId)).toEqual(["before", "after"]);
    expect(run.events.filter((event) => event.type === "window.opened"))
      .toHaveLength(4);
  });
});

describe("phase transitions", () => {
  it("uses the outermost true end condition and requires booleans", () => {
    const phases = [
      phase("root", null, "outer", { endCondition: l(true), legalMoveIds: [] }),
      phase("child", "root", "inner", { endCondition: l(true), legalMoveIds: [] }),
      phase("outer", "root", "end"), phase("inner", "child", "end"),
      phase("end", "inner", null, { kind: "end", legalMoveIds: [] }),
    ];
    const run = makeRun(stateWith(phases, "child"));
    expect(findTransition(run)?.nextPhaseId).toBe("outer");
    phases[0]!.endCondition = l(false);
    expect(findTransition(run)?.nextPhaseId).toBe("inner");
    phases[1]!.endCondition = l(1);
    expect(() => findTransition(run)).toThrow(/endCondition must be boolean/);
  });

  it("uses budget, zero budget, modified budget, and automatic leaf phases", () => {
    const phases = [
      phase("current", null, "next", { actionBudget: 1 }),
      phase("next", "current", "end"),
      phase("end", "next", null, { kind: "end", legalMoveIds: [] }),
    ];
    const state = stateWith(phases);
    state.turnEvents = [entered("current"), event("action.taken", { actionId: "act", budgetExempt: false })];
    const run = makeRun(state);
    expect(findTransition(run)?.nextPhaseId).toBe("next");

    const zero = makeRun(stateWith(phases));
    zero.state.project.phases[0]!.actionBudget = 0;
    zero.state.project.phases[0]!.active = null;
    expect(findTransition(zero)?.nextPhaseId).toBe("next");

    const modified = makeRun(stateWith(phases));
    modified.state.turnEvents = [entered("current"), event("action.taken", { actionId: "act", budgetExempt: false })];
    modified.state.modifiers = [{
      id: "budget-mod", sourceId: "card", ruleId: "current", scope: { kind: "all" },
      duration: { kind: "events", count: 100 }, value: 2, startSequence: 0,
    }];
    expect(findTransition(modified)).toBeNull();
    modified.state.modifiers[0]!.value = 1;
    expect(findTransition(modified)?.nextPhaseId).toBe("next");

    const automatic = makeRun(stateWith([
      phase("root", null, "leaf", { kind: "round", legalMoveIds: [] }),
      phase("leaf", "root", "next", { legalMoveIds: [] }),
      phase("next", "root", "end"),
      phase("end", "next", null, { kind: "end", legalMoveIds: [] }),
    ], "leaf"));
    expect(findTransition(automatic)?.nextPhaseId).toBe("next");
    automatic.state.project.phases[1]!.legalMoveIds = ["act"];
    expect(findTransition(automatic)).toBeNull();
    automatic.state.project.phases[1]!.kind = "end";
    expect(findTransition(automatic)).toBeNull();
  });

  it("does not clear a request when finding it", () => {
    const run = makeRun(stateWith([
      phase("current", null, "next"),
      phase("next", "current", null, { kind: "end", legalMoveIds: [] }),
    ]));
    run.state.phaseRequest = { nextPhaseId: "next" };
    expect(findTransition(run)?.nextPhaseId).toBe("next");
    expect(run.state.phaseRequest).toEqual({ nextPhaseId: "next" });
  });
});

describe("endPhase effects", () => {
  it("uses the current phase default, named targets, and last request wins", () => {
    const phases = [
      phase("current", null, "own"),
      phase("own", "current", "end"), phase("named", "current", "end"),
      phase("end", "own", null, { kind: "end", legalMoveIds: [] }),
    ];
    const plain = makeRun(stateWith(phases));
    runEffect(plain, { kind: "endPhase" }, effectScope());
    expect(plain.state.phaseRequest).toEqual({ nextPhaseId: "own" });
    expect(plain.events[0]).toMatchObject({
      type: "phase.requested", payload: { phaseId: "current", nextPhaseId: "own" },
    });
    expect(plain.events[0]?.cause).toEqual(effectScope().cause);

    const last = makeRun(stateWith(phases));
    runEffect(last, { kind: "sequence", nodes: [
      { kind: "endPhase" }, { kind: "endPhase", nextPhaseId: "named" },
    ] }, effectScope());
    expect(last.state.phaseRequest).toEqual({ nextPhaseId: "named" });
    expect(last.events.map((event) => event.payload.nextPhaseId)).toEqual(["own", "named"]);

    expect(() => runEffect(makeRun(stateWith(phases, null)), { kind: "endPhase" }, effectScope()))
      .toThrow(/current phase/);
    const noNext = makeRun(stateWith([phase("current", null, null)]));
    expect(() => runEffect(noNext, { kind: "endPhase" }, effectScope())).toThrow(/nextPhaseId/);
  });

  it("stops before children when a phase-entry effect requests a change", () => {
    const phases = [
      phase("root", null, "child", { kind: "round", legalMoveIds: [] }),
      phase("child", "root", "end"), phase("named", "root", "end"),
      phase("end", "child", null, { kind: "end", legalMoveIds: [] }),
    ];
    const state = stateWith(phases, null);
    const matches = {
      kind: "eq", args: [{ kind: "eventPayload", path: ["phaseId"] }, l("root")],
    } satisfies Expression;
    state.project.effectTemplates = [
      template("request", { kind: "endPhase", nextPhaseId: "named" }, "when", matches),
      template("after", { kind: "noop" }, "after", matches),
    ];
    const run = makeRun(state);
    enterPhase(run, "root");
    expect(run.state.phasePointer).toBe("root");
    expect(run.state.phaseRequest).toEqual({ nextPhaseId: "named" });
    expect(run.events.filter((event) => event.type === "phase.entered")
      .map((event) => event.payload.phaseId)).toEqual(["root"]);
    expect(run.events.filter((event) => event.type === "effect.resolved")
      .map((event) => event.payload.templateId)).toEqual(["request", "after"]);
    expect(run.events.find((event) => event.type === "phase.requested")?.cause.rule)
      .toEqual({ kind: "effectTemplate", id: "request" });
  });
});

describe("endPhase validation", () => {
  it("accepts known phases and rejects unknown or null targets", () => {
    const state = expressionState();
    state.project.effectTemplates = [template("request", { kind: "endPhase", nextPhaseId: "phase" })];
    expect(() => validateRuleDefinitions(state.project, state.seats)).not.toThrow();
    state.project.effectTemplates[0]!.compiled = { kind: "endPhase", nextPhaseId: "missing" };
    expect(() => validateRuleDefinitions(state.project, state.seats)).toThrow(/Unknown phase/);
    state.project.effectTemplates[0]!.compiled = { kind: "endPhase", nextPhaseId: null } as unknown as EffectNode;
    expect(() => validateRuleDefinitions(state.project, state.seats)).toThrow(/Unknown phase/);
    expect(copy(state.project.effectTemplates[0]!.compiled)).toEqual({ kind: "endPhase", nextPhaseId: null });
  });
});
