import { describe, expect, it } from "vitest";
import { expressionContext, runEffect } from "../src/effects.js";
import type { EffectScope } from "../src/effects.js";
import { createRun, emit } from "../src/runtime.js";
import type { Run } from "../src/runtime.js";
import { answerDecision, executeRun } from "../src/transaction.js";
import type { RunBody } from "../src/transaction.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  Attribute,
  CoreActionMove,
  EffectNode,
  EntityId,
  EventCause,
  Expression,
  GameState,
  JsonValue,
  Move,
  SeatId,
  ZoneType,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const item = (depth?: number): Expression => ({ kind: "item", ...(depth === undefined ? {} : { depth }) });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const original: Move = { id: "original", type: "custom", actor: "s1", payload: {} };

function baseCause(): EventCause {
  return {
    moveId: "authored", clauseId: "clause", effectId: "outer", parentSequence: 7,
    rule: { kind: "effectTemplate", id: "authored-rule" }, componentId: "card",
  };
}

function scope(actor: SeatId | null = "s2"): EffectScope {
  return {
    sourceComponentId: "card",
    event: actor === null ? null : {
      sequence: 1, actor, type: "test", cause: baseCause(), payload: {}, visibility: "public", viewers: [],
    },
    parameters: {}, cause: baseCause(),
  };
}

function makeRun(state: GameState = expressionState()): Run {
  return createRun("move", state, null, []);
}

function execute(state: GameState, node: EffectNode, effectScope = scope()): Run {
  const run = makeRun(state);
  runEffect(run, node, effectScope);
  return run;
}

function attribute(id: string, definitionId: string, type: Attribute["type"], value: JsonValue): Attribute {
  return { id, definitionId, name: definitionId, type, value };
}

function addComponent(state: GameState, id: EntityId, zoneId: EntityId): void {
  state.components.push({
    id, definitionId: "piece", zoneId, position: 0, cell: null,
    state: null, owner: null, attributes: [], childZoneIds: [],
  });
}

function addZone(state: GameState, id: EntityId, type: ZoneType, members: EntityId[] = []): void {
  const definition = state.project.zoneDefinitions[0]!;
  state.project.zoneDefinitions.push({ ...definition, id, type });
  state.zones.push({ id, definitionId: id, seatId: null, componentIds: [...members] });
  members.forEach((componentId, position) => {
    const component = state.components.find((candidate) => candidate.id === componentId)!;
    component.zoneId = id;
    component.position = position;
    component.cell = type === "grid" ? { row: 0, column: 0 } : null;
  });
}

function stackState(): GameState {
  const state = expressionState();
  addComponent(state, "token", "zone");
  state.zones.find((zone) => zone.id === "zone")!.componentIds = ["card", "pawn", "token"];
  state.components.forEach((component) => {
    component.position = state.zones.find((zone) => zone.id === "zone")!.componentIds.indexOf(component.id);
  });
  return state;
}

function setGame(value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: "round", value };
}

function promptBody(node: EffectNode): RunBody {
  const effectScope = scope("s2");
  return (run) => runEffect(run, node, effectScope);
}

describe("effect interpreter", () => {
  it("reads current run data, preserves legacy causes, and runs noop, sequence and if", () => {
    const run = makeRun();
    const effectScope = scope();
    effectScope.item = { kind: "component", id: "card" };
    effectScope.parameters = { amount: 2 };
    const first = expressionContext(run, effectScope);
    expect(first.state).toBe(run.state);
    expect(first.answer).toBeNull();
    expect(first.item).toEqual({ kind: "component", id: "card" });
    run.state = { ...run.state, turn: 9 };
    run.answer = { value: 4 };
    expect(expressionContext(run, effectScope)).toMatchObject({ state: run.state, answer: { value: 4 } });

    const legacy = baseCause();
    delete legacy.rule;
    delete legacy.componentId;
    const emitted = emit(run, { type: "test", actor: null, cause: legacy, payload: {} });
    expect(emitted.cause).toEqual(legacy);
    expect(emitted.cause).not.toHaveProperty("rule");
    expect(emitted.cause).not.toHaveProperty("componentId");

    const before = clone(run.state);
    runEffect(run, { kind: "noop" }, effectScope);
    expect(run.state).toEqual(before);
    runEffect(run, { kind: "sequence", nodes: [
      setGame(l(3)),
      setGame({ kind: "add", args: [
        { kind: "attribute", holder: { kind: "game" }, attributeId: "round" }, l(1),
      ] }),
      { kind: "if", condition: l(true), then: { kind: "noop" }, else: setGame(l(99)) },
      { kind: "if", condition: l(false), then: setGame(l(99)) },
    ] }, effectScope);
    expect(run.state.attributes.find((entry) => entry.definitionId === "round")?.value).toBe(4);
    expect(run.events.filter((event) => event.type === "attribute.changed").map((event) => event.payload.value)).toEqual([3, 4]);
    expect(() => runEffect(run, { kind: "if", condition: l(1), then: { kind: "noop" } }, effectScope))
      .toThrow(/condition must be boolean/);
  });

  it("places stack components at null, top, bottom, indexes and expression positions", () => {
    type Position = Extract<EffectNode, { kind: "moveComponent" }>["position"];
    const cases: Array<[Position, EntityId[], boolean]> = [
      [null, ["card", "token", "pawn"], true],
      ["top", ["card", "token", "pawn"], true],
      ["bottom", ["pawn", "card", "token"], false],
      [2, ["card", "token", "pawn"], false],
      [l("top"), ["card", "token", "pawn"], true],
      [l(0), ["pawn", "card", "token"], false],
    ];
    for (const [position, expected, isTop] of cases) {
      const run = execute(stackState(), {
        kind: "moveComponent", componentId: l("pawn"), toZoneId: l("zone"),
        position, cell: null,
      } as EffectNode);
      const zone = run.state.zones.find((candidate) => candidate.id === "zone")!;
      expect(zone.componentIds).toEqual(expected);
      expect(run.state.components.find((component) => component.id === "pawn")?.position).toBe(expected.indexOf("pawn"));
      if (isTop) expect(zone.componentIds.at(-1)).toBe("pawn");
      expect(run.events[0]?.cause).toEqual(baseCause());
    }
    const noop = execute(stackState(), {
      kind: "moveComponent", componentId: l("pawn"), toZoneId: l("zone"), position: 1, cell: null,
    });
    expect(noop.events).toEqual([]);
    expect(noop.state.zones.find((zone) => zone.id === "zone")?.componentIds).toEqual(["card", "pawn", "token"]);
  });

  it("handles pool and grid targets and ignores moves that are already in place", () => {
    const pool = stackState();
    addZone(pool, "pool", "pool");
    const pooled = execute(pool, {
      kind: "moveComponent", componentId: l("card"), toZoneId: l("pool"), position: "bottom", cell: null,
    });
    expect(pooled.state.zones.find((zone) => zone.id === "pool")?.componentIds).toEqual(["card"]);
    expect(pooled.events[0]?.payload.position).toBeNull();

    const grid = stackState();
    addZone(grid, "grid", "grid");
    const placed = execute(grid, {
      kind: "moveComponent", componentId: l("pawn"), toZoneId: l("grid"),
      position: "top", cell: l({ row: 1, column: 2 }),
    });
    expect(placed.state.components.find((component) => component.id === "pawn")).toMatchObject({
      zoneId: "grid", cell: { row: 1, column: 2 }, position: 0,
    });
    expect(() => execute(grid, {
      kind: "moveComponent", componentId: l("pawn"), toZoneId: l("grid"), position: null, cell: null,
    })).toThrow(/non-null cell/);

    const samePool = expressionState();
    samePool.project.zoneDefinitions.find((zone) => zone.id === "zone-def")!.type = "pool";
    const poolNoop = execute(samePool, {
      kind: "moveComponent", componentId: l("card"), toZoneId: l("zone"), position: null, cell: null,
    });
    expect(poolNoop.events).toEqual([]);
  });

  it("uses rules authority across hands and keeps the scope cause off primitive move IDs", () => {
    const state = expressionState();
    state.zones.find((zone) => zone.id === "zone")!.componentIds = ["pawn"];
    state.zones.find((zone) => zone.id === "hand::s2")!.componentIds = ["card"];
    state.components.find((component) => component.id === "card")!.zoneId = "hand::s2";
    const effectScope = scope("s1");
    effectScope.cause.moveId = null;
    const run = execute(state, {
      kind: "moveComponent", componentId: l("card"), toZoneId: l("zone"), position: "top", cell: null,
    }, effectScope);
    expect(run.state.components.find((component) => component.id === "card")?.zoneId).toBe("zone");
    expect(run.events[0]).toMatchObject({ actor: "s1", type: "component.moved" });
    expect(run.events[0]?.cause).toEqual(effectScope.cause);
    expect(run.events[0]?.cause.moveId).toBeNull();
  });

  it("translates definition IDs for game, seat, component and item holders", () => {
    const state = expressionState();
    state.attributes.find((entry) => entry.definitionId === "round")!.id = "game-round-instance";
    state.seats.find((seat) => seat.id === "s1")!.attributes.push(attribute("seat-score-instance", "score", "number", 1));
    state.components.find((component) => component.id === "card")!.attributes.push(
      attribute("component-score-instance", "score", "number", 2),
    );
    const effectScope = scope();
    effectScope.item = { kind: "component", id: "card" };
    effectScope.outerItems = [{ kind: "seat", id: "s1" }];
    const run = execute(state, { kind: "sequence", nodes: [
      setGame(l(3)),
      { kind: "setAttribute", holder: { kind: "seat", seatId: l("s1") }, attributeId: "score", value: l(4) },
      { kind: "setAttribute", holder: { kind: "component", componentId: l("card") }, attributeId: "score", value: l(5) },
      { kind: "setAttribute", holder: { kind: "item" }, attributeId: "score", value: l(6) },
      { kind: "setAttribute", holder: { kind: "item", depth: 1 }, attributeId: "score", value: l(7) },
    ] }, effectScope);
    expect(run.state.attributes.find((entry) => entry.definitionId === "round")?.value).toBe(3);
    expect(run.state.seats.find((seat) => seat.id === "s1")?.attributes[0]?.value).toBe(7);
    expect(run.state.components.find((component) => component.id === "card")?.attributes.find((entry) => entry.definitionId === "score")?.value).toBe(6);
    expect(run.events.map((event) => event.payload.attributeId)).toEqual([
      "game-round-instance", "seat-score-instance", "component-score-instance",
      "component-score-instance", "seat-score-instance",
    ]);

    const noopRun = makeRun();
    const before = clone(noopRun.state);
    runEffect(noopRun, setGame(l(2)), scope());
    expect(noopRun.state).toEqual(before);
    expect(noopRun.events).toEqual([]);
    expect(() => execute(state, setGame(l(3)))).not.toThrow();
    expect(() => execute(state, {
      kind: "setAttribute", holder: { kind: "game" }, attributeId: "missing", value: l(3),
    })).toThrow(/Unknown attribute definition/);
    const ambiguous = expressionState();
    ambiguous.attributes.push(attribute("round-2", "round", "number", 4));
    expect(() => execute(ambiguous, setGame(l(3)))).toThrow(/Ambiguous attribute definition/);
    const valueItem = scope();
    valueItem.item = { kind: "value", value: 1 };
    expect(() => execute(state, {
      kind: "setAttribute", holder: { kind: "item" }, attributeId: "score", value: l(1),
    }, valueItem)).toThrow(/requires a component or seat item/);
  });

  it("never mistakes a real error for a change without effect", () => {
    const misleading = "already at the requested position";
    expect(() => execute(stackState(), {
      kind: "moveComponent", componentId: l(misleading), toZoneId: l("zone"), position: null, cell: null,
    })).toThrow(/Unknown component/);
    const state = expressionState();
    state.attributes.find((entry) => entry.definitionId === "round")!.id = "is already set to the requested value";
    expect(() => execute(state, setGame(l("text")))).toThrow(/^attribute\.set value for /);
    const broken = expressionState();
    broken.zones.find((zone) => zone.id === "zone")!.componentIds = ["missing"];
    expect(() => execute(broken, { kind: "shuffle", zoneId: l("zone") })).toThrow(/Unknown component/);
    expect(() => execute(state, {
      kind: "setAttribute", attributeId: "data", value: l(1),
      holder: { kind: "bogus", componentId: l("card") },
    } as unknown as EffectNode)).toThrow(/Unknown attribute holder kind/);
  });

  it("transfers between translated attributes and throws when funds are insufficient", () => {
    const state = expressionState();
    state.components.find((component) => component.id === "card")!.attributes.push(
      attribute("card-points-instance", "points", "number", 5),
    );
    state.seats.find((seat) => seat.id === "s1")!.attributes.push(
      attribute("seat-points-instance", "points", "number", 2),
    );
    const effectScope = scope();
    effectScope.item = { kind: "component", id: "card" };
    effectScope.outerItems = [{ kind: "seat", id: "s1" }];
    const node: EffectNode = {
      kind: "transferAttribute", fromHolder: { kind: "item" }, fromAttributeId: "points",
      toHolder: { kind: "item", depth: 1 }, toAttributeId: "points", amount: l(2),
    };
    const run = execute(state, node, effectScope);
    expect(run.state.components.find((component) => component.id === "card")?.attributes.find((entry) => entry.definitionId === "points")?.value).toBe(3);
    expect(run.state.seats.find((seat) => seat.id === "s1")?.attributes.find((entry) => entry.definitionId === "points")?.value).toBe(4);
    expect(run.events[0]?.payload).toMatchObject({
      fromAttributeId: "card-points-instance", toAttributeId: "seat-points-instance", amount: 2,
    });
    const insufficient = makeRun(state);
    const before = clone(insufficient.state);
    expect(() => runEffect(insufficient, { ...node, amount: l(6) }, effectScope)).toThrow(/insufficient/);
    expect(insufficient.state).toEqual(before);
    expect(insufficient.events).toEqual([]);
  });

  it("runs templates with merged parameters, no caller items, and the caller's rule", () => {
    const state = expressionState();
    state.project.effectTemplates.push({
      id: "child", name: "Child", textPattern: "", sourceId: "source", workspace: {},
      parameters: { amount: 2, label: "default", overridden: "template" },
      compiled: { kind: "sequence", nodes: [
        setGame({ kind: "parameter", name: "amount" }),
        { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value: { kind: "parameter", name: "label" } },
        { kind: "setAttribute", holder: { kind: "component", componentId: l("card") }, attributeId: "data", value: { kind: "parameter", name: "overridden" } },
      ] },
    });
    const effectScope = scope();
    effectScope.item = { kind: "component", id: "card" };
    effectScope.outerItems = [{ kind: "seat", id: "s1" }];
    effectScope.parameters = { caller: "from caller", amount: 99 };
    const run = execute(state, {
      kind: "template", effectTemplateId: "child", parameters: { overridden: { kind: "parameter", name: "caller" } },
    }, effectScope);
    expect(run.state.attributes.find((entry) => entry.definitionId === "round")?.value).toBe(2);
    expect(run.state.attributes.find((entry) => entry.definitionId === "game-name")?.value).toBe("default");
    expect(run.state.components.find((component) => component.id === "card")?.attributes[0]?.value).toBe("from caller");
    for (const event of run.events) expect(event.cause).toEqual({ ...baseCause(), effectId: "child" });

    state.project.effectTemplates.push({
      id: "no-items", name: "No items", textPattern: "", sourceId: "source", workspace: {},
      parameters: {}, compiled: setGame(item()),
    });
    expect(() => execute(state, { kind: "template", effectTemplateId: "no-items" }, effectScope))
      .toThrow(/No item exists at depth 0/);
  });

  it("shuffles deterministically with rules authority and skips small zones", () => {
    const first = execute(expressionState(), { kind: "shuffle", zoneId: l("zone") });
    const second = execute(expressionState(), { kind: "shuffle", zoneId: l("zone") });
    expect(first.state).toEqual(second.state);
    expect(first.events).toEqual(second.events);
    expect(first.events[0]).toMatchObject({ type: "zone.shuffled", actor: "s2", cause: baseCause() });

    const small = expressionState();
    small.zones.find((zone) => zone.id === "zone")!.componentIds = ["card"];
    small.zones.find((zone) => zone.id === "hand::s1")!.componentIds = ["pawn"];
    small.components.find((component) => component.id === "pawn")!.zoneId = "hand::s1";
    const skipped = execute(small, { kind: "shuffle", zoneId: l("zone") });
    expect(skipped.events).toEqual([]);
    expect(skipped.state.generator).toEqual(small.generator);
  });

  it("suspends and resumes static and generated prompt options with primitive and custom answers", () => {
    const state = expressionState();
    state.attributes.find((entry) => entry.definitionId === "round")!.id = "game-round-instance";
    const primitive: CoreActionMove = {
      type: "attribute.set",
      payload: { holder: l({ kind: "game" }), attributeId: l("game-round-instance"), value: l(8) },
    };
    const custom: CoreActionMove = { type: "custom.static", payload: { value: l("static") } };
    const node: EffectNode = {
      kind: "prompt", seatId: l("s1"), prompt: "Choose", required: true,
      options: [primitive, custom],
      generatedOptions: { of: l(["generated"]), move: { type: "custom.generated", payload: { value: item() } } },
      then: { kind: "if",
        condition: { kind: "eq", args: [{ kind: "answer", path: ["value"] }, l("generated")] },
        then: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value: { kind: "answer", path: ["value"] } },
      },
    };
    const body = promptBody(node);
    const first = executeRun("move", state, original, [], body);
    expect(first.suspended).toBe(true);
    expect(first.run.state.pendingDecision?.options.map((option) => [option.id, option.type, option.actor])).toEqual([
      ["prompt:0", "attribute.set", "s1"], ["prompt:1", "custom.static", "s1"],
      ["prompt:generated:0", "custom.generated", "s1"],
    ]);

    const primitiveAnswer = first.run.state.pendingDecision!.options[0]!;
    const primitiveResult = answerDecision(first.run.state, primitiveAnswer, body);
    expect(primitiveResult.state.pendingDecision).toBeNull();
    expect(primitiveResult.events.map((event) => [event.type, event.actor])).toEqual([
      ["decision.answered", "s1"], ["attribute.changed", "s1"],
    ]);
    expect(primitiveResult.state.attributes.find((entry) => entry.definitionId === "round")?.value).toBe(8);
    expect(primitiveResult.state.attributes.find((entry) => entry.definitionId === "game-name")?.value).toBe("Café");

    const customAnswer = first.run.state.pendingDecision!.options[2]!;
    const customResult = answerDecision(first.run.state, customAnswer, body);
    expect(customResult.state.pendingDecision).toBeNull();
    expect(customResult.state.attributes.find((entry) => entry.definitionId === "round")?.value).toBe(2);
    expect(customResult.state.attributes.find((entry) => entry.definitionId === "game-name")?.value).toBe("generated");
    expect(customResult.events.map((event) => event.type)).toEqual(["decision.answered", "attribute.changed"]);
    expect(answerDecision(clone(first.run.state), customAnswer, body)).toEqual(customResult);
  });

  it("skips then after an optional decline and reports unavailable effect kinds", () => {
    const node: EffectNode = {
      kind: "prompt", seatId: l("s1"), prompt: "Optional", required: false,
      options: [{ type: "custom", payload: {} }],
      then: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value: l("wrong") },
    };
    const body = promptBody(node);
    const first = executeRun("move", expressionState(), original, [], body);
    const declined: Move = { id: "decline", type: "decision.decline", actor: "s1", payload: {} };
    const result = answerDecision(first.run.state, declined, body);
    expect(result.state.pendingDecision).toBeNull();
    expect(result.state.attributes.find((entry) => entry.definitionId === "game-name")?.value).toBe("Café");
    expect(result.events.map((event) => event.type)).toEqual(["decision.answered"]);

    const run = makeRun();
    expect(() => runEffect(run, { kind: "endGame", reason: "done" }, scope())).toThrow("endGame needs the scoring runtime.");
    for (const kind of ["repeat", "forEach", "while", "startModifier", "endModifier", "replaceEvent", "endPhase"]) {
      expect(() => runEffect(run, { kind } as unknown as EffectNode, scope())).toThrow(/not available yet/);
    }
    expect(() => runEffect(run, { kind: "mystery" } as unknown as EffectNode, scope())).toThrow(/Unknown effect kind/);
  });
});
