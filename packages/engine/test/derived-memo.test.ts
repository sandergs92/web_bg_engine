import { afterEach, describe, expect, it } from "vitest";

import {
  CollectedReads,
  evaluateExpression,
  setImmutabilityGuard,
  viewFor,
} from "../src/index.js";
import {
  DerivedMemo,
  derivedMemoKey,
} from "../src/derived-memo.js";
import { runEffect } from "../src/effects.js";
import { createRun } from "../src/runtime.js";
import type {
  EffectNode,
  Expression,
  GameState,
  JsonValue,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const derived = (id: string, formula: Expression) => ({
  id,
  name: id,
  sourceId: "source",
  formula,
});
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function evaluate(
  state: GameState,
  id: string,
  memo: DerivedMemo,
  reads = new CollectedReads(),
): JsonValue {
  return evaluateExpression(
    { kind: "derived", derivedValueId: id },
    { state, reads, derivedMemo: memo },
  );
}

afterEach(() => setImmutabilityGuard(true));

describe("named value memo", () => {
  it("replays reads and freezes stored arrays with the guard on", () => {
    const state = expressionState();
    state.project.derivedValues = [derived("cards", {
      kind: "components",
      zoneId: l("zone"),
    })];
    const memo = new DerivedMemo();
    const firstReads = new CollectedReads();
    const first = evaluate(state, "cards", memo, firstReads) as string[];
    const secondReads = new CollectedReads();
    const second = evaluate(state, "cards", memo, secondReads) as string[];

    expect(second).toEqual(first);
    expect([...secondReads.zones]).toEqual([...firstReads.zones]);
    expect(Object.isFrozen(second)).toBe(true);
    expect(() => second.push("not-allowed")).toThrow(TypeError);
  });

  it("stores modifier results and their reads", () => {
    const state = expressionState();
    state.project.derivedValues = [derived("modified", l(0))];
    state.modifiers = [{
      id: "modifier",
      sourceId: "card",
      ruleId: "modified",
      scope: { kind: "all" },
      duration: { kind: "events", count: 1 },
      value: 7,
      startSequence: 0,
    }];
    const memo = new DerivedMemo();
    expect(evaluate(state, "modified", memo)).toBe(7);
    const entry = memo.get(derivedMemoKey("modified", null));
    expect(entry?.value).toBe(7);
    expect([...entry!.reads.zones]).toContain("zone");

    const reads = new CollectedReads();
    expect(evaluate(state, "modified", memo, reads)).toBe(7);
    expect([...reads.zones]).toContain("zone");
  });

  it("does not store an evaluation that throws", () => {
    const state = expressionState();
    state.project.derivedValues = [derived("broken", {
      kind: "div",
      args: [l(1), l(0)],
    })];
    const memo = new DerivedMemo();
    expect(() => evaluate(state, "broken", memo)).toThrow(/nonzero/);
    state.project.derivedValues[0]!.formula = l(7);
    expect(evaluate(state, "broken", memo)).toBe(7);
  });

  it("keeps a nested value hidden after an owner requested it first", () => {
    const state = expressionState();
    const secret = copy(state.components[0]!);
    secret.id = "secret-card";
    secret.zoneId = "hand::s1";
    state.components.push(secret);
    state.zones.find((zone) => zone.id === "hand::s1")!.componentIds.push(secret.id);
    state.project.derivedValues = [
      derived("handCards", { kind: "components", zoneId: l("hand::s1") }),
      derived("nested", { kind: "derived", derivedValueId: "handCards" }),
    ];

    const owner = viewFor(state, "s1");
    const other = viewFor(state, "s2");
    expect(owner.derivedValues?.nested).toEqual(["secret-card"]);
    expect(other.derivedValues?.nested).toBeUndefined();
  });

  it("does not reuse a working-state value after an effect changes its zone", () => {
    const state = expressionState();
    state.attributes.push(
      { id: "before", definitionId: "before", name: "Before", type: "number", value: 0 },
      { id: "after", definitionId: "after", name: "After", type: "number", value: 0 },
    );
    state.zones.push({
      id: "target",
      definitionId: "zone-def",
      seatId: null,
      componentIds: [],
    });
    state.project.derivedValues = [derived("count", {
      kind: "zoneCount",
      zoneId: l("zone"),
    })];
    const before: Expression = { kind: "derived", derivedValueId: "count" };
    const nodes: EffectNode[] = [
      {
        kind: "setAttribute",
        holder: { kind: "game" },
        attributeId: "before",
        value: before,
      },
      {
        kind: "moveComponent",
        componentId: l("card"),
        toZoneId: l("target"),
        position: "top",
        cell: null,
      },
      {
        kind: "setAttribute",
        holder: { kind: "game" },
        attributeId: "after",
        value: before,
      },
    ];
    const run = createRun("move", state, null, []);
    runEffect(run, { kind: "sequence", nodes }, {
      sourceComponentId: null,
      event: null,
      parameters: {},
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
    });

    expect(run.state.attributes.find((attribute) => attribute.id === "before")?.value).toBe(2);
    expect(run.state.attributes.find((attribute) => attribute.id === "after")?.value).toBe(1);
  });
});
