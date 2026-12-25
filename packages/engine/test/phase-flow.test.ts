import { describe, expect, it } from "vitest";

import { apply } from "../src/apply.js";
import { availableActions } from "../src/core-actions.js";
import { legalMoves } from "../src/legal.js";
import { enterPhase } from "../src/phases.js";
import { replayMoves } from "../src/replay.js";
import { createRun } from "../src/runtime.js";
import type {
  CoreActionDefinition,
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  GameState,
  JsonValue,
  Move,
  PhaseDefinition,
  TriggerDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function phase(id: string, nextPhaseId: string | null, overrides: Partial<PhaseDefinition> = {}): PhaseDefinition {
  return {
    id, name: id, parentId: null, active: l(["s1", "s2"]), legalMoveIds: ["act"],
    endCondition: l(false), sourceId: "source", kind: "phase", nextPhaseId,
    ...overrides,
  };
}

function action(overrides: Partial<CoreActionDefinition> = {}): CoreActionDefinition {
  return {
    id: "act", name: "act", condition: l(true), cost: l(0), sourceId: "source",
    moves: [{
      type: "attribute.set",
      payload: { holder: l({ kind: "game" }), attributeId: l("game-round"), value: l(3) },
    }],
    budgetExempt: false,
    ...overrides,
  };
}

function template(
  id: string, compiled: EffectNode, trigger?: TriggerDefinition,
): EffectTemplateDefinition {
  return {
    id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled, sourceId: "source",
    ...(trigger === undefined ? {} : { trigger }),
  };
}

function setGame(attributeId: string, value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId, value };
}

function attributeIs(attributeId: string, expected: JsonValue): Expression {
  return { kind: "eq", args: [
    { kind: "attribute", holder: { kind: "game" }, attributeId }, l(expected),
  ] };
}

function phaseIs(phaseId: string): Expression {
  return { kind: "eq", args: [{ kind: "eventPayload", path: ["phaseId"] }, l(phaseId)] };
}

function phaseTrigger(phaseId: string, timing: "when" | "after"): TriggerDefinition {
  return { eventType: "phase", timing, optional: false, order: 0, condition: phaseIs(phaseId) };
}

function baseState(): GameState {
  const state = expressionState();
  state.project.coreActions = [action()];
  state.project.effectTemplates = [];
  state.project.standingRules = [];
  state.project.phases = [
    phase("current", "end"),
    phase("end", null, { kind: "end", legalMoveIds: [], active: l(null) }),
  ];
  state.phasePointer = "current";
  state.turn = 1;
  state.turnEvents = [];
  state.status = "playing";
  state.endReason = null;
  state.ranking = [];
  return state;
}

function startedAt(state: GameState, phaseId: string): GameState {
  const run = createRun("setup", state, null, []);
  enterPhase(run, phaseId);
  return run.state;
}

function offered(state: GameState, seatId = "s1"): Move {
  const entry = availableActions(state, seatId).find((candidate) => candidate.action.id === "act");
  if (entry === undefined || entry.moves[0] === undefined) throw new Error(`No action for ${seatId}.`);
  return entry.moves[0];
}

function value(state: GameState, attributeId: string): JsonValue {
  return state.attributes.find((attribute) => attribute.id === attributeId)?.value ?? null;
}

describe("phase flow in the settle run", () => {
  it("runs a full two-seat turn cycle with budgets and phase-triggered active seats", () => {
    const state = baseState();
    state.attributes.push({
      id: "next-seat", definitionId: "next-seat", name: "Next seat", type: "string", value: "s1",
    });
    const activeNext: Expression = {
      kind: "attribute", holder: { kind: "game" }, attributeId: "next-seat",
    };
    state.project.phases = [
      phase("s1", "s2", { kind: "turn", active: activeNext, actionBudget: 1, endCondition: null }),
      phase("s2", "s1", { kind: "turn", active: activeNext, actionBudget: 1, endCondition: null }),
      phase("end", null, { kind: "end", legalMoveIds: [], active: l(null) }),
    ];
    state.project.coreActions = [action({
      moves: [{
        type: "attribute.set",
        payload: { holder: l({ kind: "game" }), attributeId: l("game-name"), value: { kind: "eventActor" } },
      }],
    })];
    state.phasePointer = null;
    const initial = startedAt(state, "s1");
    for (const [phaseId, seatId] of [["s1", "s1"], ["s2", "s2"]] as const) {
      initial.project.effectTemplates.push(template(
        `next-${phaseId}`, setGame("next-seat", l(seatId)), phaseTrigger(phaseId, "after"),
      ));
    }

    const first = apply(initial, offered(initial, "s1"));
    expect(first.state.phasePointer).toBe("s2");
    expect(first.state.turn).toBe(2);
    expect(value(first.state, "next-seat")).toBe("s2");
    expect(value(first.state, "game-name")).toBe("s1");
    expect(availableActions(first.state, "s1")).toHaveLength(0);
    expect(availableActions(first.state, "s2")).toHaveLength(1);

    const second = apply(first.state, offered(first.state, "s2"));
    expect(second.state.phasePointer).toBe("s1");
    expect(second.state.turn).toBe(3);
    expect(value(second.state, "next-seat")).toBe("s1");
    expect(value(second.state, "game-name")).toBe("s2");
    expect(second.events.filter((event) => event.type === "turn.changed").map((event) => event.payload)).toEqual([
      { previous: 2, turn: 3 },
    ]);
  });

  it("runs standing rules before automatic phase changes", () => {
    const state = baseState();
    state.project.phases = [
      phase("start", "auto", { endCondition: l(true) }),
      phase("auto", "done", { legalMoveIds: [], endCondition: null }),
      phase("done", "end"),
      phase("end", null, { kind: "end", legalMoveIds: [], active: l(null) }),
    ];
    state.phasePointer = "start";
    state.project.standingRules = [{
      id: "before", name: "before", sourceId: "source", effectTemplateId: "before-effect",
      condition: { kind: "and", args: [attributeIs("round", 3), attributeIs("game-name", "Café")] },
    }];
    state.project.effectTemplates = [template("before-effect", setGame("game-name", l("done")))];

    const result = apply(state, offered(state));
    expect(result.state.phasePointer).toBe("done");
    expect(value(result.state, "game-name")).toBe("done");
    const standing = result.events.findIndex((event) => event.type === "standingRule.checked");
    const exited = result.events.findIndex((event) =>
      event.type === "phase.exited" && event.payload.phaseId === "start");
    const automatic = result.events.findIndex((event) =>
      event.type === "phase.entered" && event.payload.phaseId === "auto");
    const done = result.events.findIndex((event) =>
      event.type === "phase.entered" && event.payload.phaseId === "done");
    expect(standing).toBeGreaterThanOrEqual(0);
    expect(standing).toBeLessThan(exited);
    expect(exited).toBeLessThan(automatic);
    expect(automatic).toBeLessThan(done);
  });

  it("rejects a move when an automatic phase loop exceeds the iteration cap", () => {
    const state = baseState();
    state.project.ruleConfig = { maxAutomaticIterations: 2 };
    state.project.phases = [
      phase("start", "auto", { endCondition: l(true) }),
      phase("auto", "start", { legalMoveIds: [], endCondition: null }),
      phase("end", null, { kind: "end", legalMoveIds: [], active: l(null) }),
    ];
    state.phasePointer = "start";
    const before = clone(state);
    const result = apply(state, offered(state));

    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(result.state.attributes).toEqual(before.attributes);
    expect(result.state.phasePointer).toBe("start");
    expect(result.state.status).toBe("playing");
    expect(result.state.pendingDecision).toBeNull();
    expect(result.state.sequence.nextMoveSequence).toBe(before.sequence.nextMoveSequence + 1);
    expect(state).toEqual(before);
  });

  it("suspends for a phase-window prompt and resumes with replay equality", () => {
    const state = baseState();
    state.project.phases = [
      phase("current", "next", { endCondition: l(true) }),
      phase("next", "end"),
      phase("end", null, { kind: "end", legalMoveIds: [], active: l(null) }),
    ];
    state.project.effectTemplates = [template("phase-prompt", {
      kind: "prompt", seatId: l("s1"), prompt: "Phase choice", required: true,
      options: [{ type: "custom.choice", payload: { value: l("ok") } }],
      then: setGame("game-name", { kind: "answer", path: ["value"] }),
    }, phaseTrigger("next", "when"))];
    const original = offered(state);
    const first = apply(state, original);

    expect(first.state.pendingDecision?.prompt).toBe("Phase choice");
    expect(first.state.pendingDecision?.continuation?.stage).toBe("settle");
    const answer = first.state.pendingDecision!.options[0]!;
    const second = apply(first.state, answer);
    const events = [...first.events, ...second.events];
    expect(second.state.pendingDecision).toBeNull();
    expect(second.state.phasePointer).toBe("next");
    expect(value(second.state, "game-name")).toBe("ok");
    expect(events.map((event) => event.sequence)).toEqual(
      Array.from({ length: events.length }, (_, index) => index + 1),
    );
    expect(replayMoves(state, [original, answer], events)).toEqual({ state: second.state, events });
  });
});

describe("ending a game", () => {
  it("finishes after an end phase, rejects later moves, and replays the whole game", () => {
    const state = baseState();
    state.project.phases[0]!.endCondition = l(true);
    state.ranking = ["s2", "s1"];
    const original = offered(state);
    const result = apply(state, original);

    expect(result.state.status).toBe("ended");
    expect(result.state.endReason).toBe("done");
    expect(result.state.pendingDecision).toBeNull();
    expect(result.state.phaseRequest).toBeUndefined();
    expect(result.events.at(-1)).toMatchObject({
      type: "game.ended", payload: { reason: "done", ranking: ["s2", "s1"] },
    });
    expect(legalMoves(result.state, "s1")).toEqual([]);
    const afterEnd = { ...original, id: "after-end" };
    const rejected = apply(result.state, afterEnd);
    expect(rejected.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(rejected.events[0]?.payload.reason).toBe("Game has ended.");
    const events = [...result.events, ...rejected.events];
    expect(replayMoves(state, [original, afterEnd], events)).toEqual({
      state: rejected.state, events,
    });
  });

  it("stops an endGame sequence immediately and does not start a settle run", () => {
    const state = baseState();
    state.project.effectTemplates = [template("finish-effect", {
      kind: "sequence",
      nodes: [
        { kind: "endGame", reason: "effect-end" },
        setGame("game-name", l("not-run")),
      ],
    })];
    state.project.coreActions = [action({ effectTemplateId: "finish-effect" })];
    state.project.standingRules = [{
      id: "would-settle", name: "would settle", sourceId: "source", effectTemplateId: "settle-effect",
      condition: { kind: "and", args: [attributeIs("round", 3), attributeIs("game-name", "Café")] },
    }];
    state.project.effectTemplates.push(template("settle-effect", setGame("game-name", l("settled"))));

    const result = apply(state, offered(state));
    expect(result.state.status).toBe("ended");
    expect(result.state.endReason).toBe("effect-end");
    expect(value(result.state, "game-name")).toBe("Café");
    expect(result.events.some((event) => event.type === "standingRule.checked")).toBe(false);
    expect(result.events.at(-1)?.type).toBe("game.ended");
    expect(replayMoves(state, [offered(state)], result.events)).toEqual(result);
  });

  it("lets a cost effect end the game in the real run", () => {
    const state = baseState();
    state.project.coreActions = [action({
      cost: l(1), costEffect: { kind: "endGame", reason: "cost-end" },
    })];

    const result = apply(state, offered(state));
    expect(result.state.status).toBe("ended");
    expect(result.state.endReason).toBe("cost-end");
    expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
    expect(result.events.at(-1)?.type).toBe("game.ended");
  });

  it("ends from a standing rule", () => {
    const state = baseState();
    state.project.standingRules = [{
      id: "finish", name: "finish", sourceId: "source", effectTemplateId: "finish-effect",
      condition: l(true),
    }];
    state.project.effectTemplates = [template("finish-effect", { kind: "endGame", reason: "standing-end" })];

    const result = apply(state, offered(state));
    expect(result.state.status).toBe("ended");
    expect(result.state.endReason).toBe("standing-end");
    expect(result.events.at(-1)).toMatchObject({
      type: "game.ended", payload: { reason: "standing-end", ranking: ["s2", "s1"] },
    });
    expect(result.events.at(-1)?.cause.rule).toEqual({ kind: "standingRule", id: "finish" });
  });
});
