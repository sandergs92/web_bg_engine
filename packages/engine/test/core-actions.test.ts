import { describe, expect, it } from "vitest";
import { activeSeats, availableActions, matchAction } from "../src/core-actions.js";
import type {
  CoreActionDefinition,
  Expression,
  GameEvent,
  GameState,
  JsonObject,
  JsonValue,
  Move,
  PhaseDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const item = (): Expression => ({ kind: "item" });
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const action = (
  id: string,
  overrides: Partial<CoreActionDefinition> = {},
): CoreActionDefinition => ({
  id,
  name: id,
  condition: l(true),
  cost: l(0),
  sourceId: "source",
  moves: [{ type: "play", payload: { value: l(id) } }],
  budgetExempt: false,
  ...overrides,
});
const phase = (overrides: Partial<PhaseDefinition> = {}): PhaseDefinition => ({
  id: "phase",
  name: "Phase",
  parentId: null,
  active: l(["s1", "s2"]),
  legalMoveIds: [],
  endCondition: null,
  sourceId: "source",
  kind: "end",
  nextPhaseId: null,
  ...overrides,
});
const stateWith = (
  actions: CoreActionDefinition[],
  phaseOverrides: Partial<PhaseDefinition> = {},
): GameState => {
  const state = expressionState();
  state.project.coreActions = actions;
  state.project.phases = [phase({
    legalMoveIds: actions.map((candidate) => candidate.id),
    ...phaseOverrides,
  })];
  state.phasePointer = "phase";
  return state;
};
const event = (type: string, payload: JsonObject = {}, actor = "s1"): GameEvent => ({
  sequence: 1,
  actor,
  type,
  payload,
  visibility: "public",
  viewers: [],
  cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
});
const taken = (budgetExempt = false): GameEvent =>
  event("action.taken", { actionId: "action", budgetExempt });
const entered = (phaseId = "phase"): GameEvent =>
  event("phase.entered", { phaseId, kind: "end", nextPhaseId: null });

describe("core action availability", () => {
  it("generates static and generated moves with action IDs and the considered seat", () => {
    const state = stateWith([action("a", {
      moves: [{ type: "static", payload: { actor: { kind: "eventActor" } } }],
      generatedMoves: {
        of: l(["x", "y"]),
        move: { type: "generated", payload: { value: item() } },
      },
    }), action("empty", { moves: [], generatedMoves: { of: l([]), move: { type: "none", payload: {} } } })]);
    const available = availableActions(state, "s1");
    expect(available).toHaveLength(1);
    expect(available[0]!.moves.map((move) => [move.id, move.type, move.payload])).toEqual([
      ["a:0", "static", { actor: "s1" }],
      ["a:generated:0", "generated", { value: "x" }],
      ["a:generated:1", "generated", { value: "y" }],
    ]);
    state.project.coreActions[0]!.generatedMoves!.of = l("not an array");
    expect(() => availableActions(state, "s1")).toThrow(/array/);
  });

  it("requires an active seat and returns active seats in seat order", () => {
    const state = stateWith([action("a")], { active: l(["s1", "s2"]) });
    expect(activeSeats(state)).toEqual(["s2", "s1"]);
    expect(availableActions(state, "s1")).toHaveLength(1);
    expect(availableActions(state, "s2")).toHaveLength(1);
    state.project.phases[0]!.active = l("s2");
    expect(activeSeats(state)).toEqual(["s2"]);
    expect(availableActions(state, "s1")).toEqual([]);
    state.project.phases[0]!.active = l(null);
    expect(activeSeats(state)).toEqual([]);
  });

  it("rejects invalid activeSeat results and unknown seats", () => {
    for (const active of [l(1), l({ seat: "s1" }), l(["s1", 1]), l("missing"), l(["missing"])]) {
      const state = stateWith([action("a")], { active });
      expect(() => activeSeats(state)).toThrow();
    }
    expect(() => availableActions(stateWith([action("a")]), "missing")).toThrow(/seat/);
  });

  it("uses only the current phase's own legalMoveIds", () => {
    const state = stateWith([action("listed"), action("unlisted")], { legalMoveIds: ["listed"] });
    expect(availableActions(state, "s1").map((entry) => entry.action.id)).toEqual(["listed"]);
    state.project.phases = [
      phase({ id: "parent", legalMoveIds: ["listed"] }),
      phase({ id: "child", parentId: "parent", legalMoveIds: [] }),
    ];
    state.phasePointer = "child";
    expect(availableActions(state, "s1")).toEqual([]);
  });

  it("checks boolean conditions and omits false conditions", () => {
    const state = stateWith([
      action("yes", { condition: l(true) }),
      action("no", { condition: l(false) }),
    ]);
    expect(availableActions(state, "s1").map((entry) => entry.action.id)).toEqual(["yes"]);
    expect(() => availableActions(stateWith([action("bad", { condition: l(1) })]), "s1"))
      .toThrow(/boolean/);
  });

  it("enforces every cost rule", () => {
    for (const [cost, expected] of [[null, 0], [0, 0], [3, 3]] as const) {
      const state = stateWith([action("paid", {
        cost: l(cost),
        ...(cost === 3 ? { costEffect: { kind: "noop" as const } } : {}),
      })]);
      expect(availableActions(state, "s1")[0]?.cost).toBe(expected);
    }
    expect(availableActions(stateWith([action("unpaid", { cost: l(2) })]), "s1")).toEqual([]);
    for (const cost of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, "1", true, {}, []]) {
      expect(() => availableActions(stateWith([action("bad", { cost: l(cost) })]), "s1")).toThrow();
    }
  });

  it("applies budgets, exemptions, zero budgets, and the last phase entry", () => {
    const state = stateWith([action("normal"), action("exempt", { budgetExempt: true })], { actionBudget: 1 });
    state.turnEvents = [taken()];
    expect(availableActions(state, "s1").map((entry) => entry.action.id)).toEqual(["exempt"]);
    state.turnEvents = [taken(true)];
    expect(availableActions(state, "s1")).toHaveLength(2);
    state.project.phases[0]!.actionBudget = 0;
    state.turnEvents = [];
    expect(availableActions(state, "s1").map((entry) => entry.action.id)).toEqual(["exempt"]);
    state.project.phases[0]!.actionBudget = 1;
    state.turnEvents = [taken(), entered(), taken(), entered(), taken(true)];
    expect(availableActions(state, "s1")).toHaveLength(2);
    state.turnEvents.push(taken());
    expect(availableActions(state, "s1").map((entry) => entry.action.id)).toEqual(["exempt"]);
  });

  it("allows every action and seat without phases, but none after the game ends", () => {
    const state = stateWith([action("a"), action("b")]);
    state.project.phases = [];
    state.phasePointer = null;
    state.turnEvents = [taken()];
    expect(activeSeats(state)).toEqual(["s2", "s1"]);
    expect(availableActions(state, "s1").map((entry) => entry.action.id)).toEqual(["a", "b"]);
    expect(availableActions(state, "s2")).toHaveLength(2);
    const offered = availableActions(state, "s1")[0]!.moves[0]!;
    state.status = "ended";
    expect(availableActions(state, "s1")).toEqual([]);
    expect(matchAction(state, offered)).toBeNull();
  });
});

describe("matchAction", () => {
  it("matches content deeply in authored order and ignores move IDs", () => {
    const first = action("first", {
      moves: [{ type: "play", label: "Authored", payload: { nested: l({ a: 1, b: [2] }), other: l(true) } }],
    });
    const second = action("second", {
      moves: [{ type: "play", payload: { other: l(true), nested: l({ b: [2], a: 1 }) } }],
    });
    const state = stateWith([first, second], { active: l("s1") });
    const offered = availableActions(state, "s1")[0]!.moves[0]!;
    const reordered: Move = {
      ...offered,
      id: "forged-id",
      payload: { other: true, nested: { b: [2], a: 1 } },
    };
    expect(matchAction(state, reordered)?.action.id).toBe("first");
    expect(matchAction(state, { ...reordered, label: "Different" })?.action.id).toBe("first");
    expect(matchAction(state, { ...reordered, payload: { other: true, nested: { a: 1, b: [3] } } })).toBeNull();
    expect(matchAction(state, { ...reordered, type: "other" })).toBeNull();
    expect(matchAction(state, { ...reordered, actor: "s2" })).toBeNull();
    expect(matchAction(state, { ...reordered, actor: "missing" })).toBeNull();
  });

  it("does not mutate state or share generated results between calls", () => {
    const state = stateWith([action("a", {
      generatedMoves: { of: l([{ nested: [1] }]), move: { type: "play", payload: { value: item() } } },
    })]);
    const before = copy(state);
    const first = availableActions(state, "s1");
    const second = availableActions(state, "s1");
    expect(state).toEqual(before);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first[0]!.moves).not.toBe(second[0]!.moves);
    expect(first[0]!.moves[0]!.payload).not.toBe(second[0]!.moves[0]!.payload);
    expect(matchAction(state, first[0]!.moves[0]!)).toEqual(first[0]);
    expect(state).toEqual(before);
  });
});
