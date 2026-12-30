import { describe, expect, it } from "vitest";

import { CollectedReads, evaluateExpression, viewFor } from "../src/index.js";
import { modifierValue, startModifier } from "../src/modifiers.js";
import { setDerivedMemoEnabled } from "../src/derived-memo.js";
import { setComponentIndexEnabled } from "../src/component-index.js";
import { setExpressionCacheEnabled } from "../src/expression-cache.js";
import { createRun } from "../src/runtime.js";
import { updateScores } from "../src/scoring.js";
import type {
  ComponentInstance,
  CoreActionDefinition,
  DerivedValueDefinition,
  EffectNode,
  Expression,
  GameState,
  JsonValue,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function component(id: string, zoneId: string, value: number): ComponentInstance {
  return {
    id,
    definitionId: "piece",
    zoneId,
    position: 0,
    cell: null,
    state: null,
    owner: null,
    attributes: [{
      id: `${id}-data`, definitionId: "data", name: "Data", type: "number", value,
    }],
    childZoneIds: [],
  };
}

function derived(
  id: string,
  formula: Expression,
  perSeat = false,
): DerivedValueDefinition {
  return {
    id,
    name: id,
    sourceId: "source",
    formula,
    ...(perSeat ? { perSeat: true } : {}),
  };
}

function fixture(): GameState {
  const state = copy(expressionState());
  state.zones.find((zone) => zone.id === "hand::s1")!.componentIds = ["s1-a", "s1-b"];
  state.zones.find((zone) => zone.id === "hand::s2")!.componentIds = ["s2-a"];
  state.components.push(
    component("s1-a", "hand::s1", 2),
    component("s1-b", "hand::s1", 3),
    component("s2-a", "hand::s2", 100),
  );
  const hiddenDefinition = copy(state.project.zoneDefinitions[0]!);
  hiddenDefinition.id = "hidden-def";
  hiddenDefinition.visibility = "hidden-from-all";
  state.project.zoneDefinitions.push(hiddenDefinition);
  state.zones.push({
    id: "hidden",
    definitionId: "hidden-def",
    seatId: null,
    componentIds: ["secret"],
  });
  const secret = component("secret", "hidden", 50);
  secret.state = "active";
  state.components.push(secret);
  return state;
}

function handTotal(): Expression {
  return {
    kind: "sum",
    of: { kind: "components", zoneId: l("hand::s1") },
    by: { kind: "attribute", holder: { kind: "item" }, attributeId: "data" },
  };
}

function perSeatHandTotal(): Expression {
  return {
    kind: "sum",
    of: {
      kind: "components",
      zoneId: {
        kind: "perSeatZone",
        zoneId: l("hand"),
        seatId: { kind: "item" },
      },
    },
    by: { kind: "attribute", holder: { kind: "item" }, attributeId: "data" },
  };
}

function actionDefinition(
  moves: CoreActionDefinition["moves"],
  costEffect?: EffectNode,
): CoreActionDefinition {
  return {
    id: "act",
    name: "act",
    condition: l(true),
    cost: l(costEffect === undefined ? 0 : 1),
    sourceId: "source",
    moves,
    budgetExempt: false,
    ...(costEffect === undefined ? {} : { costEffect }),
  };
}

function scoreEvents(state: GameState) {
  const run = createRun("settle", state, null, []);
  updateScores(run);
  return run.events.filter((event) => event.type === "score.changed");
}

describe("view derived values and hidden reads", () => {
  it("shows a hand total only to its owner and its count to everyone", () => {
    const state = fixture();
    state.project.derivedValues = [
      derived("handTotal", handTotal()),
      derived("handCount", {
        kind: "count",
        of: { kind: "components", zoneId: l("hand::s1") },
      }),
      derived("handZoneCount", { kind: "zoneCount", zoneId: l("hand::s1") }),
    ];

    const owner = viewFor(state, "s1");
    const other = viewFor(state, "s2");
    expect(owner.derivedValues).toMatchObject({
      handTotal: 5,
      handCount: 2,
      handZoneCount: 2,
    });
    expect(other.derivedValues?.handTotal).toBeUndefined();
    expect(other.derivedValues).toMatchObject({ handCount: 2, handZoneCount: 2 });
  });

  it("keeps hidden nested reads unchanged with every performance cache disabled", () => {
    const state = fixture();
    state.project.derivedValues = [
      derived("total", handTotal()),
      derived("nested", { kind: "derived", derivedValueId: "total" }),
    ];
    const owner = viewFor(state, "s1");
    const other = viewFor(state, "s2");
    expect(owner.derivedValues?.nested).toBe(5);
    expect(other.derivedValues?.nested).toBeUndefined();
    setDerivedMemoEnabled(false);
    setComponentIndexEnabled(false);
    setExpressionCacheEnabled(false);
    try {
      expect(viewFor(state, "s1")).toEqual(owner);
      expect(viewFor(state, "s2")).toEqual(other);
    } finally {
      setDerivedMemoEnabled(true);
      setComponentIndexEnabled(true);
      setExpressionCacheEnabled(true);
    }
  });

  it("tracks nested values, by clauses, failures, and per-seat keys", () => {
    const state = fixture();
    state.project.derivedValues = [
      derived("total", handTotal()),
      derived("nested", { kind: "derived", derivedValueId: "total" }),
      derived("broken", { kind: "div", args: [l(1), l(0)] }),
      derived("byRead", {
        kind: "filter",
        of: { kind: "components", zoneId: l("zone") },
        by: {
          kind: "eq",
          args: [
            { kind: "componentState", componentId: l("secret") },
            l("active"),
          ],
        },
      }),
      derived("seatCount", {
        kind: "zoneCount",
        zoneId: {
          kind: "perSeatZone",
          zoneId: l("hand"),
          seatId: { kind: "item" },
        },
      }, true),
    ];

    const owner = viewFor(state, "s1");
    const other = viewFor(state, "s2");
    expect(owner.derivedValues?.nested).toBe(5);
    expect(other.derivedValues?.nested).toBeUndefined();
    expect(owner.derivedValues?.byRead).toBeUndefined();
    expect(other.derivedValues?.byRead).toBeUndefined();
    expect(owner.derivedValues?.broken).toBeUndefined();
    expect(other.derivedValues?.broken).toBeUndefined();
    expect(owner.derivedValues).toMatchObject({
      "seatCount::s1": 2,
      "seatCount::s2": 1,
    });
    expect(other.derivedValues).toMatchObject({
      "seatCount::s1": 2,
      "seatCount::s2": 1,
    });
  });

  it("passes read tracking through hasLegalMove", () => {
    const state = fixture();
    state.project.phases = [];
    state.phasePointer = null;
    state.project.coreActions = [{
      id: "act",
      name: "act",
      condition: {
        kind: "eq",
        args: [
          { kind: "components", zoneId: l("hand::s1") },
          l([]),
        ],
      },
      cost: l(0),
      sourceId: "source",
      moves: [{
        type: "attribute.set",
        payload: {
          holder: l({ kind: "game" }),
          attributeId: l("game-round"),
          value: l(3),
        },
      }],
      budgetExempt: false,
    }];
    const reads = new CollectedReads();
    const result = evaluateExpression(
      { kind: "hasLegalMove", seatId: l("s1") },
      { state, reads },
    );
    expect(result).toBe(false);
    expect([...reads.zones]).toContain("hand::s1");
  });

  it("lists hidden zone counts and final fields without sharing references", () => {
    const state = fixture();
    state.status = "ended";
    state.endReason = "done";
    state.ranking = ["s1", "s2"];
    state.ranks = { s1: 1, s2: 2 };
    state.results = { s1: "win", s2: "loss" };
    state.project.derivedValues = [
      derived("publicText", { kind: "literal", value: { text: "hello" } }),
    ];
    const before = copy(state);
    const view = viewFor(state, "s1");

    expect(view.hiddenZones).toEqual([
      { zoneId: "hand::s2", definitionId: "hand-def", seatId: "s2", count: 1 },
      { zoneId: "hidden", definitionId: "hidden-def", seatId: null, count: 1 },
    ]);
    expect(JSON.stringify(view.hiddenZones)).not.toContain("s2-a");
    expect(JSON.stringify(view.hiddenZones)).not.toContain("secret");
    expect(view).toMatchObject({
      status: "ended",
      endReason: "done",
      ranking: ["s1", "s2"],
      ranks: { s1: 1, s2: 2 },
      results: { s1: "win", s2: "loss" },
    });

    (view.derivedValues!.publicText as { text: string }).text = "changed";
    view.ranking!.push("changed");
    view.ranks!.s1 = 9;
    view.results!.s1 = "loss";
    view.hiddenZones![0]!.count = 99;
    expect(state).toEqual(before);
  });
});

describe("score event visibility", () => {
  it("is shown to exactly the seats that can see everything the score depends on", () => {
    const state = fixture();
    state.project.phases = [];
    state.phasePointer = null;
    state.project.scoring = {
      sourceId: "source",
      score: { kind: "zoneCount", zoneId: l("zone") },
      endReason: "done",
    };
    expect(scoreEvents(state).every((event) => event.visibility === "public")).toBe(true);

    // The total of a hand: only its owner may know it, in the view and in the log.
    state.project.scoring.score = handTotal();
    const scored = createRun("settle", state, null, []);
    updateScores(scored);
    expect(scoreEvents(state).map((event) => [event.visibility, event.viewers]))
      .toEqual([["owner-only", ["s1"]], ["owner-only", ["s1"]]]);
    expect(Object.keys(viewFor(scored.state, "s1").scores ?? {})).toHaveLength(2);
    expect(viewFor(scored.state, "s2").scores).toEqual({});

    state.project.scoring.score = {
      kind: "attribute", holder: { kind: "component", componentId: l("secret") }, attributeId: "data",
    };
    expect(scoreEvents(state).every((event) => event.visibility === "hidden-from-all")).toBe(true);

    state.status = "ended";
    expect(scoreEvents(state).every((event) => event.visibility === "public")).toBe(true);
  });
});

describe("reviewer read-tracking regressions", () => {
  it("tracks literal component IDs in hasLegalMove move payloads", () => {
    const state = fixture();
    state.project.phases = [];
    state.phasePointer = null;
    state.project.coreActions = [actionDefinition([{
      type: "attribute.set",
      payload: {
        holder: l({ kind: "component", componentId: "s2-a" }),
        attributeId: l("data"),
        value: l(1),
      },
    }])];
    state.project.derivedValues = [
      derived("legal", { kind: "hasLegalMove", seatId: l("s1") }),
    ];
    const reads = new CollectedReads();
    evaluateExpression(
      { kind: "hasLegalMove", seatId: l("s1") },
      { state, reads },
    );
    expect([...reads.zones]).toContain("hand::s2");
    expect(viewFor(state, "s1").derivedValues?.legal).toBeUndefined();
    expect(typeof viewFor(state, "s2").derivedValues?.legal).toBe("boolean");
  });

  it("tracks literal component holders in hasLegalMove cost effects", () => {
    const state = fixture();
    state.project.phases = [];
    state.phasePointer = null;
    const costEffect: EffectNode = {
      kind: "setAttribute",
      holder: { kind: "component", componentId: l("secret") },
      attributeId: "data",
      value: l(1),
    };
    state.project.coreActions = [actionDefinition([{
      type: "attribute.set",
      payload: {
        holder: l({ kind: "game" }),
        attributeId: l("game-round"),
        value: l(3),
      },
    }], costEffect)];
    state.project.derivedValues = [
      derived("legal", { kind: "hasLegalMove", seatId: l("s1") }),
    ];
    const reads = new CollectedReads();
    evaluateExpression(
      { kind: "hasLegalMove", seatId: l("s1") },
      { state, reads },
    );
    expect(reads.zones.has("hidden")).toBe(true);
    expect(viewFor(state, "s1").derivedValues?.legal).toBeUndefined();
  });

  it("tracks cards and zones named by cost effects", () => {
    const costs: EffectNode[] = [
      { kind: "moveComponent", componentId: l("secret"), toZoneId: l("hidden"), position: "top", cell: null },
      { kind: "shuffle", zoneId: l("hidden") },
    ];
    for (const cost of costs) {
      const state = fixture();
      state.project.phases = [];
      state.phasePointer = null;
      state.project.coreActions = [actionDefinition([{ type: "custom.play", payload: {} }], cost)];
      const reads = new CollectedReads();
      evaluateExpression({ kind: "hasLegalMove", seatId: l("s1") }, { state, reads });
      expect(reads.zones.has("hidden")).toBe(true);
    }
  });

  it("remembers hidden events and the subject of a zone scope, but not a named zone", () => {
    const run = createRun("move", fixture(), null, []);
    const none = { moveId: null, clauseId: null, effectId: null, parentSequence: null };
    const template = {
      id: "from-event", sourceId: l("card"), ruleId: "modifiedValue", ruleSourceId: "source",
      scope: { kind: "all" as const }, duration: { kind: "events" as const, count: 100 },
      value: { kind: "eventPayload" as const, path: ["value"] },
    };
    const event = {
      sequence: 1, actor: null, type: "test", cause: none, payload: { value: 5 },
      visibility: "owner-only" as const, viewers: ["s1"],
    };
    startModifier(run, template, { sourceComponentId: null, event, parameters: {}, cause: none });
    expect(run.state.modifiers.at(-1)?.readAudiences).toEqual([{ visibility: "owner-only", viewers: ["s1"] }]);
    run.state.project.derivedValues = [derived("modifiedValue", l(0))];
    expect(viewFor(run.state, "s1").derivedValues?.modifiedValue).toBe(5);
    expect(viewFor(run.state, "s2").derivedValues?.modifiedValue).toBeUndefined();

    const publicZone = run.state.components.find((component) => component.id === "card")!.zoneId;
    startModifier(run, {
      ...template, id: "named-zone", ruleId: "scoped", value: l(true), sourceZoneId: l("zone-def"),
      scope: { kind: "zone", zoneId: l("hidden") },
    }, { sourceComponentId: null, event: null, parameters: {}, cause: none });
    expect(run.state.modifiers.at(-1)?.readZoneIds).toEqual([publicZone]);
    const reads = new CollectedReads();
    modifierValue(run.state, "scoped", { componentId: "secret" }, reads);
    expect([...reads.zones]).toContain("hidden");
  });

  it("records modifier read zones and hides dependent values and scores", () => {
    const run = createRun("move", fixture(), null, []);
    const state = run.state;
    startModifier(run, {
      id: "hidden-value",
      sourceId: l("s1-a"),
      ruleId: "modifiedValue",
      ruleSourceId: "source",
      scope: { kind: "all" },
      duration: { kind: "events", count: 100 },
      value: l(7),
    }, {
      sourceComponentId: null,
      event: null,
      parameters: {},
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
    });
    expect(state.modifiers[0]?.readZoneIds).toEqual(["hand::s1"]);
    state.project.derivedValues = [derived("modifiedValue", l(0))];
    state.project.scoring = {
      sourceId: "source",
      score: { kind: "derived", derivedValueId: "modifiedValue" },
      endReason: "done",
    };

    expect(viewFor(state, "s1").derivedValues?.modifiedValue).toBe(7);
    expect(viewFor(state, "s2").derivedValues?.modifiedValue).toBeUndefined();
    expect(scoreEvents(state).every((event) => event.visibility === "owner-only" && !event.viewers.includes("s2"))).toBe(true);
  });

  it("keeps the audience of a read event but not its payload", () => {
    const viewers = ["s1"];
    const reads = new CollectedReads();
    reads.event({ visibility: "owner-only", viewers, payload: "hidden" } as { visibility: "owner-only"; viewers: string[] });
    viewers.push("s2");
    expect(reads.events).toEqual([{ visibility: "owner-only", viewers: ["s1"] }]);
  });

  it("tracks hidden event payloads only when eventCount reads them", () => {
    const state = fixture();
    state.turnEvents = [{
      sequence: 1,
      actor: "s2",
      type: "custom",
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      payload: { secret: "hidden" },
      visibility: "hidden-from-all",
      viewers: [],
    }];
    state.project.derivedValues = [
      derived("payloadCount", {
        kind: "eventCount",
        eventType: "custom",
        condition: {
          kind: "eq",
          args: [{ kind: "eventPayload", path: ["secret"] }, l("hidden")],
        },
      }),
      derived("plainCount", { kind: "eventCount", eventType: "custom" }),
    ];

    const view = viewFor(state, "s1");
    expect(view.derivedValues?.payloadCount).toBeUndefined();
    expect(view.derivedValues?.plainCount).toBe(1);
  });

  it("redacts live rankings unless every score read is visible", () => {
    const state = fixture();
    state.ranking = ["s1", "s2"];
    state.ranks = { s1: 1, s2: 2 };
    state.results = { s1: "win", s2: "loss" };
    state.project.scoring = {
      sourceId: "source",
      score: perSeatHandTotal(),
      endReason: "done",
    };

    expect(viewFor(state, "s1").ranking).toEqual([]);
    expect(viewFor(state, "s1").scores).toEqual({});
    expect(viewFor(state, "s1").ranks).toEqual({});
    expect(viewFor(state, "s1").results).toEqual({});
    expect(viewFor(state, "s2").ranking).toEqual([]);

    state.project.scoring.score = l(0);
    expect(viewFor(state, "s1").ranking).toEqual(state.ranking);

    state.status = "ended";
    expect(viewFor(state, "s2")).toMatchObject({
      ranking: state.ranking,
      ranks: state.ranks,
      results: state.results,
    });
  });
});
