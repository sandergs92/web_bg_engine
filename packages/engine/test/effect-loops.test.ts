import { describe, expect, it } from "vitest";
import { runEffect } from "../src/effects.js";
import type { EffectScope } from "../src/effects.js";
import { createRun } from "../src/runtime.js";
import { answerDecision, executeRun, rejectRuntimeMove } from "../src/transaction.js";
import type { RunBody } from "../src/transaction.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  ContinuationEntry,
  EffectNode,
  Expression,
  GameState,
  JsonValue,
  Move,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const item = (depth?: number): Expression => ({ kind: "item", ...(depth === undefined ? {} : { depth }) });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const original: Move = { id: "original", type: "custom", actor: "s1", payload: {} };
const cause = { moveId: "authored", clauseId: "clause", effectId: "loop", parentSequence: null };

const topCard: Expression = {
  kind: "at",
  of: { kind: "components", zoneId: l("zone") },
  index: {
    kind: "sub",
    args: [{ kind: "count", of: { kind: "components", zoneId: l("zone") } }, l(1)],
  },
};

function scope(): EffectScope {
  return { sourceComponentId: null, event: null, parameters: {}, cause };
}

function withoutScoring(state: GameState): GameState {
  delete state.project.scoring;
  return state;
}

function execute(state: GameState, node: EffectNode, effectScope = scope()) {
  const run = createRun("move", state, null, []);
  runEffect(run, node, effectScope);
  return run;
}

function bodyFor(node: EffectNode): RunBody {
  const effectScope = scope();
  return (run) => runEffect(run, node, effectScope);
}

function moveToHand(componentId: Expression): EffectNode {
  return {
    kind: "moveComponent", componentId, toZoneId: l("hand::s1"), position: "top", cell: null,
  };
}

function gameValue(state: GameState, definitionId = "round"): JsonValue {
  return state.attributes.find((attribute) => attribute.definitionId === definitionId)!.value;
}

function zoneIds(state: GameState, id: string): string[] {
  return state.zones.find((zone) => zone.id === id)!.componentIds;
}

describe("loop effects", () => {
  it("repeat draws N cards, evaluates times once, and exposes zero-based pass items", () => {
    const node: EffectNode = {
      kind: "repeat",
      times: { kind: "attribute", holder: { kind: "game" }, attributeId: "round" },
      do: { kind: "sequence", nodes: [
        { kind: "setAttribute", holder: { kind: "game" }, attributeId: "round", value: item() },
        moveToHand(topCard),
      ] },
    };
    const run = execute(expressionState(), node);
    expect(gameValue(run.state)).toBe(1);
    expect(zoneIds(run.state, "zone")).toEqual([]);
    expect(zoneIds(run.state, "hand::s1")).toEqual(["pawn", "card"]);
    expect(run.events.filter((event) => event.type === "attribute.changed").map((event) => event.payload.value)).toEqual([0, 1]);
    expect(run.iterations).toBe(2);
  });

  it("deals one card to each seat with nested repeat and forEach item depths 0 and 1", () => {
    const node: EffectNode = {
      kind: "repeat", times: l(1),
      do: { kind: "forEach", of: { kind: "seats" }, do: {
        kind: "moveComponent",
        componentId: { kind: "at", of: { kind: "components", zoneId: l("zone") }, index: item(1) },
        toZoneId: { kind: "perSeatZone", zoneId: l("hand"), seatId: item(0) },
        position: "top", cell: null,
      } },
    };
    const run = execute(expressionState(), node);
    expect(zoneIds(run.state, "zone")).toEqual([]);
    expect(zoneIds(run.state, "hand::s2")).toEqual(["card"]);
    expect(zoneIds(run.state, "hand::s1")).toEqual(["pawn"]);
    expect(run.iterations).toBe(3);
  });

  it("forEach visits the original zone items after cards change zones", () => {
    const run = execute(expressionState(), {
      kind: "forEach", of: { kind: "components", zoneId: l("zone") }, do: moveToHand(item()),
    });
    expect(zoneIds(run.state, "zone")).toEqual([]);
    expect(zoneIds(run.state, "hand::s1")).toEqual(["card", "pawn"]);
    expect(run.events.filter((event) => event.type === "component.moved")).toHaveLength(2);
  });

  it("while rechecks its condition and stops when the stack is empty", () => {
    const run = execute(expressionState(), {
      kind: "while",
      condition: { kind: "neq", args: [{ kind: "zoneCount", zoneId: l("zone") }, l(0)] },
      do: moveToHand(topCard),
    });
    expect(zoneIds(run.state, "zone")).toEqual([]);
    expect(zoneIds(run.state, "hand::s1")).toEqual(["pawn", "card"]);
    expect(run.iterations).toBe(2);
  });

  it("resumes a while prompt loop for three answers without duplicating replay events", () => {
    const node: EffectNode = {
      kind: "while",
      condition: { kind: "neq", args: [
        { kind: "attribute", holder: { kind: "game" }, attributeId: "game-name" }, l("done"),
      ] },
      do: {
        kind: "prompt", seatId: l("s1"), prompt: "Continue?", required: true,
        options: [
          { type: "custom.answer", payload: { value: l("again") } },
          { type: "custom.answer", payload: { value: l("done") } },
        ],
        then: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value: { kind: "answer", path: ["value"] } },
      },
    };
    const body = bodyFor(node);
    const first = executeRun("move", withoutScoring(expressionState()), original, [], body);
    expect(first.suspended).toBe(true);
    let current = first.run.state;
    const published = [...first.run.events];
    const entries: ContinuationEntry[] = [];
    for (const answer of ["again", "again", "done"]) {
      const option = current.pendingDecision!.options.find((candidate) => candidate.payload.value === answer)!;
      entries.push({ kind: "answer", move: option });
      const result = answerDecision(current, option, body);
      published.push(...result.events);
      current = result.state;
    }
    expect(current.pendingDecision).toBeNull();
    expect(gameValue(current, "game-name")).toBe("done");
    expect(published.map((event) => event.sequence)).toEqual(published.map((_, index) => index + 1));
    const replay = executeRun("move", withoutScoring(expressionState()), original, entries, body);
    expect(replay.suspended).toBe(false);
    expect(published).toEqual(replay.run.events);
    expect(published).toEqual(current.turnEvents);
  });

  it("reads an optional decline inside a loop through answer declined", () => {
    const node: EffectNode = {
      kind: "repeat", times: l(1), do: { kind: "sequence", nodes: [
        {
          kind: "prompt", seatId: l("s1"), prompt: "Optional", required: false,
          options: [{ type: "custom.choice", payload: { value: l("chosen") } }],
          then: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value: l("wrong") },
        },
        { kind: "setAttribute", holder: { kind: "game" }, attributeId: "round", value: {
          kind: "if",
          condition: { kind: "eq", args: [{ kind: "answer", path: ["declined"] }, l(true)] },
          then: l(1), else: l(0),
        } },
      ] },
    };
    const body = bodyFor(node);
    const first = executeRun("move", withoutScoring(expressionState()), original, [], body);
    const declined: Move = { id: "decline", type: "decision.decline", actor: "s1", payload: {} };
    const result = answerDecision(first.run.state, declined, body);
    expect(result.state.pendingDecision).toBeNull();
    expect(gameValue(result.state)).toBe(1);
    expect(gameValue(result.state, "game-name")).toBe("Café");
    expect(result.events.map((event) => event.type)).toEqual(["decision.answered", "attribute.changed"]);
  });

  it("enforces the cap in nested loops and validates repeat and while inputs", () => {
    const state = expressionState();
    state.project.ruleConfig = { maxAutomaticIterations: 2 };
    const before = clone(state);
    const nested: EffectNode = {
      kind: "repeat", times: l(2),
      do: { kind: "forEach", of: { kind: "seats" }, do: { kind: "noop" } },
    };
    let capError: unknown;
    try {
      executeRun("move", state, original, [], bodyFor(nested));
    } catch (error) {
      capError = error;
    }
    expect(capError).toBeInstanceOf(Error);
    expect(state).toEqual(before);
    const rejected = rejectRuntimeMove(state, original, (capError as Error).message);
    expect(rejected.events[0]?.type).toBe("move.rejected");
    expect(rejected.state).toEqual({
      ...before,
      sequence: {
        nextEventSequence: before.sequence.nextEventSequence + 1,
        nextMoveSequence: before.sequence.nextMoveSequence + 1,
      },
      turnEvents: rejected.events,
    });
    for (const times of [l(-1), l("2")]) {
      expect(() => execute(expressionState(), { kind: "repeat", times, do: { kind: "noop" } }))
        .toThrow(/non-negative safe integer/);
    }
    const fractionalScope = scope();
    fractionalScope.parameters = { times: 1.5 };
    expect(() => execute(expressionState(), {
      kind: "repeat", times: { kind: "parameter", name: "times" }, do: { kind: "noop" },
    }, fractionalScope)).toThrow(/non-negative safe integer/);
    expect(() => execute(expressionState(), { kind: "while", condition: l(1), do: { kind: "noop" } }))
      .toThrow(/while condition must be boolean/);
  });

  it("does not count zero-pass loops or mutate the caller's item scope", () => {
    const state = expressionState();
    state.project.ruleConfig = { maxAutomaticIterations: 1 };
    const effectScope = scope();
    effectScope.item = { kind: "value", value: "caller" };
    const before = clone(effectScope);
    const run = createRun("move", state, null, []);
    runEffect(run, { kind: "sequence", nodes: [
      { kind: "repeat", times: l(0), do: { kind: "noop" } },
      { kind: "forEach", of: l([]), do: { kind: "noop" } },
      { kind: "while", condition: l(false), do: { kind: "noop" } },
      { kind: "repeat", times: l(1), do: { kind: "noop" } },
    ] }, effectScope);
    expect(run.iterations).toBe(1);
    expect(effectScope).toEqual(before);
  });
});
