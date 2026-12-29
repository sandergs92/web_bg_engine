import { describe, expect, it } from "vitest";

import { apply, redactEventsFor, replayMoves } from "../src/index.js";
import { endModifier, expireModifiers, startModifier } from "../src/modifiers.js";
import { createRun } from "../src/runtime.js";
import { runSetup } from "../src/transaction.js";
import type {
  EffectNode,
  GameEvent,
  GameState,
  JsonValue,
  Move,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue) => ({ kind: "literal", value }) as const;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function event(type: string, payload: GameEvent["payload"]): GameEvent {
  return {
    sequence: 1,
    actor: "s1",
    type,
    cause: { moveId: "move", clauseId: null, effectId: null, parentSequence: null },
    payload,
    visibility: "public",
    viewers: [],
  };
}

function runtimeState(): GameState {
  const state = clone(expressionState());
  state.project.phases = [];
  state.phasePointer = null;
  state.project.coreActions = [];
  state.project.standingRules = [];
  state.project.effectTemplates = [];
  delete state.project.scoring;
  state.project.derivedValues = [];
  state.turnEvents = [];
  state.status = "playing";
  state.endReason = null;
  return state;
}

function setMove(
  id: string, holder: JsonValue, attributeId: string, value: JsonValue,
): Move {
  return { id, type: "attribute.set", actor: "s1", payload: { holder, attributeId, value } };
}

function gameAttribute(state: GameState, id: string, value: JsonValue, type: "number" | "boolean" | "string" = "number"): void {
  state.attributes.push({ id, definitionId: id, name: id, type, value });
}

function seatPoints(state: GameState): void {
  for (const seat of state.seats) {
    seat.attributes.push({
      id: `points-${seat.id}`,
      definitionId: "points",
      name: "Points",
      type: "number",
      value: seat.id === "s1" ? 1 : 2,
    });
  }
}

const publicCases: Array<{ type: string; payload: GameEvent["payload"]; expected?: GameEvent["payload"] }> = [
  { type: "game.initialized", payload: { layoutId: "layout", seed: 123 }, expected: { layoutId: "layout" } },
  { type: "move.applied", payload: { moveType: "attribute.set" } },
  { type: "move.rejected", payload: { moveType: "attribute.set", reason: "no" } },
  { type: "move.cancelled", payload: { moveId: "move", cancelled: true, replacementEffectId: null } },
  { type: "move.replaced", payload: { moveId: "move", cancelled: false, replacementEffectId: "effect" } },
  { type: "window.opened", payload: { windowId: "w", windowName: "attribute.set", timing: "when", moveType: "attribute.set" } },
  { type: "window.closed", payload: { windowId: "w", windowName: "attribute.set", timing: "when", moveType: "attribute.set" } },
  { type: "effect.queued", payload: { effectId: "e", clauseId: null, templateId: "t", optional: false, order: 0, answer: null } },
  { type: "effect.resolved", payload: { effectId: "e", clauseId: null, templateId: "t", optional: false, order: 0, answer: "forced" } },
  { type: "action.taken", payload: { actionId: "a", budgetExempt: false } },
  { type: "phase.requested", payload: { phaseId: "p", nextPhaseId: "q" } },
  { type: "phase.exited", payload: { phaseId: "p", kind: "phase", nextPhaseId: "q" } },
  { type: "phase.entered", payload: { phaseId: "q", kind: "phase", nextPhaseId: null } },
  { type: "turn.changed", payload: { previous: 1, turn: 2 } },
  { type: "standingRule.checked", payload: { ruleId: "r", matched: true, iteration: 1 } },
  { type: "modifier.started", payload: { modifierId: "m", ruleId: "r", sourceId: "card" } },
  { type: "modifier.ended", payload: { modifierId: "m", ruleId: "r", sourceId: "card" } },
  { type: "derived.changed", payload: { derivedValueId: "d", seatId: null, value: 3 } },
  { type: "score.changed", payload: { seatId: "s1", previous: null, value: 3 } },
  { type: "game.ended", payload: { reason: "done", ranking: ["s1", "s2"], ranks: { s1: 1, s2: 2 }, results: { s1: "win", s2: "loss" } } },
  { type: "component.moved", payload: { componentId: "card", fromZoneId: "zone", toZoneId: "zone", position: 0, cell: null } },
  { type: "component.stateChanged", payload: { componentId: "card", previous: null, state: "up" } },
  { type: "component.rolled", payload: { componentId: "card", previous: "up", state: "down", value: null } },
  { type: "attribute.changed", payload: { holder: { kind: "game" }, attributeId: "a", definitionId: "a", value: "ok" } },
  { type: "attribute.transferred", payload: { fromHolder: { kind: "game" }, fromAttributeId: "a", toHolder: { kind: "game" }, toAttributeId: "b", definitionId: "a", amount: 1, fromValue: 2, toValue: 3 } },
  { type: "zone.shuffled", payload: { zoneId: "zone", order: ["card", "pawn"] } },
];

describe("rule event public schemas", () => {
  it.each(publicCases)("projects $type and rejects a tampered payload", ({ type, payload, expected }) => {
    const state = expressionState();
    const projected = redactEventsFor([event(type, payload)], state, "s1");
    expect(projected).toHaveLength(1);
    expect(projected[0]?.payload).toEqual(expected ?? payload);

    const tampered = clone(payload);
    const first = Object.keys(tampered)[0]!;
    tampered[first] = { tampered: true };
    expect(redactEventsFor([event(type, tampered)], state, "s1")).toEqual([]);
  });

  it("shows prompt events to the prompted seat only", () => {
    const prompted = event("decision.prompted", { decisionId: "d", seatId: "s1", prompt: "Choose", required: true });
    expect(redactEventsFor([prompted], expressionState(), "s1")).toEqual([]);
    prompted.visibility = "owner-only";
    prompted.viewers = ["s1"];
    expect(redactEventsFor([prompted], expressionState(), "s1")).toHaveLength(1);
    expect(redactEventsFor([prompted], expressionState(), "s2")).toEqual([]);
  });

  it("restricts modifier events to those who can see their source", () => {
    const state = runtimeState();
    state.zones.find((zone) => zone.id === "zone")!.componentIds = ["pawn"];
    state.zones.find((zone) => zone.id === "hand::s1")!.componentIds = ["card"];
    state.components.find((component) => component.id === "card")!.zoneId = "hand::s1";
    const run = createRun("move", state, null, []);
    const scope = {
      sourceComponentId: null, event: null, parameters: {},
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
    };
    for (const sourceId of ["card", "pawn"]) {
      startModifier(run, {
        id: `from-${sourceId}`, sourceId: l(sourceId), ruleId: "rule", ruleSourceId: "source",
        scope: { kind: "all" }, duration: { kind: "events", count: 100 }, value: l(true),
      }, scope);
      endModifier(run, `from-${sourceId}`, scope);
    }
    expect(run.events.map((entry) => [entry.type, entry.visibility, entry.viewers])).toEqual([
      ["modifier.started", "owner-only", ["s1"]], ["modifier.ended", "owner-only", ["s1"]],
      ["modifier.started", "public", []], ["modifier.ended", "public", []],
    ]);
    startModifier(run, {
      id: "on-hand", sourceId: l("pawn"), ruleId: "rule", ruleSourceId: "source",
      scope: { kind: "zone", zoneId: l("hand::s1") },
      duration: { kind: "event", eventType: "modifier.started" }, value: l(true),
    }, scope);
    startModifier(run, {
      id: "later", sourceId: l("pawn"), ruleId: "rule", ruleSourceId: "source",
      scope: { kind: "all" }, duration: { kind: "events", count: 100 }, value: l(true),
    }, scope);
    expireModifiers(run);
    expect(run.events.filter((entry) => String(entry.payload.modifierId).startsWith("on-hand"))
      .map((entry) => [entry.type, entry.visibility, entry.viewers])).toEqual([
      ["modifier.started", "owner-only", ["s1"]], ["modifier.ended", "owner-only", ["s1"]],
    ]);
    expect(redactEventsFor(run.events, run.state, "s1")).toHaveLength(7);
    expect(JSON.stringify(redactEventsFor(run.events, run.state, "s2"))).not.toContain("card");
  });

  it("omits unknown public event types", () => {
    expect(redactEventsFor([event("not.in.the.contract", { value: 1 })], expressionState(), "s1")).toEqual([]);
  });

  it("keeps cause component IDs only when the current zone is visible", () => {
    const state = expressionState();
    const visible = event("action.taken", { actionId: "a", budgetExempt: false });
    visible.cause.componentId = "card";
    expect(redactEventsFor([visible], state, "s1")[0]?.cause.componentId).toBe("card");

    const hidden = clone(state);
    const definition = clone(hidden.project.zoneDefinitions[0]!);
    definition.id = "hidden-def";
    definition.visibility = "hidden-from-all";
    hidden.project.zoneDefinitions.push(definition);
    hidden.zones.find((zone) => zone.id === "zone")!.componentIds = ["pawn"];
    hidden.zones.push({ id: "hidden", definitionId: "hidden-def", seatId: null, componentIds: ["card"] });
    hidden.components.find((component) => component.id === "card")!.zoneId = "hidden";
    const moved = event("component.moved", {
      componentId: "card", fromZoneId: "zone", toZoneId: "hidden", position: null, cell: null,
    });
    moved.cause.componentId = "card";
    const projected = redactEventsFor([moved], hidden, "s1")[0]!;
    expect(projected.payload.componentId).toBe("card");
    expect(projected.cause.componentId).toBeUndefined();
  });

  it("keeps the authoritative seed but removes it from every projected view", () => {
    const state = expressionState();
    const initialized = event("game.initialized", { layoutId: "layout", seed: 123 });
    expect(initialized.payload.seed).toBe(123);
    for (const seat of ["s1", "s2"]) {
      const projected = redactEventsFor([initialized], state, seat);
      expect(projected).toHaveLength(1);
      expect(projected[0]?.payload).toEqual({ layoutId: "layout" });
      expect(projected[0]?.payload).not.toHaveProperty("seed");
    }
    const privateInitialization = { ...initialized, visibility: "owner-only" as const, viewers: ["s1"] };
    expect(redactEventsFor([privateInitialization], state, "s1")[0]?.payload).not.toHaveProperty("seed");
    expect(redactEventsFor([privateInitialization], state, "s2")).toEqual([]);
  });
});

describe("derived.changed events", () => {
  it("reports shared changes publicly with the move ID and no rule", () => {
    const state = runtimeState();
    state.project.derivedValues = [{
      id: "round", name: "Round", sourceId: "source",
      formula: { kind: "attribute", holder: { kind: "game" }, attributeId: "round" },
    }];
    const move = setMove("round-move", { kind: "game" }, "game-round", 4);
    const result = apply(state, move);
    const changes = result.events.filter((entry) => entry.type === "derived.changed");
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      payload: { derivedValueId: "round", seatId: null, value: 4 },
      visibility: "public",
      cause: { moveId: "round-move" },
    });
    expect(changes[0]?.cause.rule).toBeUndefined();
    expect(result.events.at(-1)).toBe(changes[0]);
    expect(replayMoves(state, [move], result.events)).toEqual(result);
  });

  it("reports per-seat changes only for the changed seat", () => {
    const state = runtimeState();
    seatPoints(state);
    state.project.derivedValues = [{
      id: "points", name: "Points", sourceId: "source", perSeat: true,
      formula: { kind: "attribute", holder: { kind: "item" }, attributeId: "points" },
    }];
    const result = apply(state, setMove("points-move", { kind: "seat", seatId: "s1" }, "points-s1", 3));
    const changes = result.events.filter((entry) => entry.type === "derived.changed");
    expect(changes.map((entry) => entry.payload)).toEqual([
      { derivedValueId: "points", seatId: "s1", value: 3 },
    ]);
  });

  it("hides values with hidden reads and omits unchanged values", () => {
    const state = runtimeState();
    state.project.derivedValues = [
      {
        id: "hiddenTotal", name: "Hidden total", sourceId: "source",
        formula: {
          kind: "add",
          args: [
            { kind: "attribute", holder: { kind: "game" }, attributeId: "round" },
            { kind: "sum", of: { kind: "components", zoneId: l("hand::s1") }, by: l(1) },
          ],
        },
      },
      { id: "constant", name: "Constant", sourceId: "source", formula: l(1) },
    ];
    const result = apply(state, setMove("hidden-move", { kind: "game" }, "game-round", 4));
    const changes = result.events.filter((entry) => entry.type === "derived.changed");
    expect(changes).toHaveLength(1);
    expect(changes[0]?.payload).toEqual({ derivedValueId: "hiddenTotal", seatId: null, value: 4 });
    expect(changes[0]?.visibility).toBe("hidden-from-all");
    for (const seat of ["s1", "s2"]) {
      expect(redactEventsFor(result.events, result.state, seat).some((entry) => entry.type === "derived.changed")).toBe(false);
    }
  });

  it("treats a throwing evaluation as null and orders changes before game.ended", () => {
    const state = runtimeState();
    state.project.derivedValues = [{
      id: "conditional", name: "Conditional", sourceId: "source",
      formula: {
        kind: "if",
        condition: { kind: "eq", args: [{ kind: "attribute", holder: { kind: "game" }, attributeId: "round" }, l(2)] },
        then: { kind: "div", args: [l(1), l(0)] },
        else: l(7),
      },
    }];
    state.project.standingRules = [{
      id: "finish", name: "Finish", sourceId: "source", effectTemplateId: "finish-effect",
      condition: { kind: "eq", args: [{ kind: "attribute", holder: { kind: "game" }, attributeId: "round" }, l(4)] },
    }];
    state.project.effectTemplates = [{
      id: "finish-effect", name: "Finish", textPattern: "", parameters: {}, workspace: {}, sourceId: "source",
      compiled: { kind: "endGame", reason: "done" },
    }];
    const result = apply(state, setMove("ending-move", { kind: "game" }, "game-round", 4));
    const types = result.events.map((entry) => entry.type);
    expect(types.slice(-2)).toEqual(["derived.changed", "game.ended"]);
    expect(result.events.at(-2)?.payload).toEqual({ derivedValueId: "conditional", seatId: null, value: 7 });
    expect(result.events.at(-2)?.cause.moveId).toBe("ending-move");
    expect(result.state.turnEvents).toEqual(result.events);
  });

  it("uses the state before the move when a settle run suspends", () => {
    const state = runtimeState();
    gameAttribute(state, "paused", false, "boolean");
    state.project.derivedValues = [{
      id: "round", name: "Round", sourceId: "source",
      formula: { kind: "attribute", holder: { kind: "game" }, attributeId: "round" },
    }];
    const prompt: EffectNode = {
      kind: "prompt", seatId: l("s1"), prompt: "Continue", required: true,
      options: [{ type: "custom.choose", payload: { value: l("go") } }],
    };
    state.project.standingRules = [{
      id: "pause", name: "Pause", sourceId: "source", effectTemplateId: "pause-effect",
      condition: { kind: "eq", args: [{ kind: "attribute", holder: { kind: "game" }, attributeId: "paused" }, l(false)] },
    }];
    state.project.effectTemplates = [{
      id: "pause-effect", name: "Pause", textPattern: "", parameters: {}, workspace: {}, sourceId: "source",
      compiled: {
        kind: "sequence",
        nodes: [
          prompt,
          { kind: "setAttribute", holder: { kind: "game" }, attributeId: "paused", value: l(true) },
          { kind: "setAttribute", holder: { kind: "game" }, attributeId: "round", value: l(4) },
          { kind: "endGame", reason: "done" },
        ],
      },
    }];
    const originalMove = setMove("original-move", { kind: "game" }, "game-round", 3);
    const first = apply(state, originalMove);
    expect(first.state.pendingDecision?.continuation?.stage).toBe("settle");
    const answer = first.state.pendingDecision!.options[0]!;
    const finished = apply(first.state, answer);
    const change = finished.events.find((entry) => entry.type === "derived.changed");
    expect(change?.payload).toEqual({ derivedValueId: "round", seatId: null, value: 4 });
    expect(change?.cause.moveId).toBe("original-move");
    expect(finished.events.map((entry) => entry.type).slice(-2)).toEqual(["derived.changed", "game.ended"]);
    const events = [...first.events, ...finished.events];
    expect(replayMoves(state, [originalMove, answer], events)).toEqual({ state: finished.state, events });
  });
});

describe("rule identity", () => {
  it("names the authored rule for a project using every rule kind", () => {
    const state = runtimeState();
    for (const [id, value, type] of [
      ["cost", 0, "number"], ["action-result", 0, "number"],
      ["card-result", 0, "number"], ["standing-done", false, "boolean"],
      ["setup-done", false, "boolean"],
    ] as const) gameAttribute(state, id, value, type);
    state.project.rulebook.sources.push({
      id: "card-source", title: "Card", version: "1", kind: "component",
    });
    const cardDefinition = clone(state.project.componentDefinitions[0]!);
    cardDefinition.id = "card-def";
    cardDefinition.clauses = [{
      id: "card-clause", sourceText: "Card effect", effectTemplateId: "card-effect",
      parameters: {}, status: "mapped",
    }];
    state.project.componentDefinitions.push(cardDefinition);
    state.components.find((component) => component.id === "card")!.definitionId = "card-def";
    state.project.phases = [
      {
        id: "start", name: "Start", parentId: null, active: l(["s1", "s2"]),
        legalMoveIds: ["act"], endCondition: null, sourceId: "source", kind: "phase", nextPhaseId: "end",
      },
      {
        id: "end", name: "End", parentId: null, active: null,
        legalMoveIds: [], endCondition: null, sourceId: "source", kind: "end", nextPhaseId: null,
      },
    ];
    state.phasePointer = null;
    state.project.coreActions = [{
      id: "act", name: "Act", condition: l(true), cost: l(1), sourceId: "source",
      costEffect: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "cost", value: l(1) },
      effectTemplateId: "action-effect",
      moves: [{ type: "custom.play", payload: {} }], budgetExempt: false,
    }];
    state.project.standingRules = [{
      id: "standing", name: "Standing", sourceId: "source", effectTemplateId: "standing-effect",
      condition: {
        kind: "and",
        args: [
          { kind: "eq", args: [{ kind: "attribute", holder: { kind: "game" }, attributeId: "game-name" }, l("stand")] },
          { kind: "eq", args: [{ kind: "attribute", holder: { kind: "game" }, attributeId: "standing-done" }, l(false)] },
        ],
      },
    }];
    state.project.scoring = { sourceId: "source", score: l(0), endReason: "done" };
    state.project.effectTemplates = [
      {
        id: "setup-effect", name: "Setup", textPattern: "", parameters: {}, workspace: {}, sourceId: "source",
        compiled: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "setup-done", value: l(true) },
      },
      {
        id: "modifier-effect", name: "Modifier", textPattern: "", parameters: {}, workspace: {}, sourceId: "source",
        compiled: {
          kind: "startModifier",
          modifier: {
            id: "mod-template", sourceId: l("card"), ruleId: "act", ruleSourceId: "source",
            scope: { kind: "all" }, duration: { kind: "event", eventType: "attribute.changed" }, value: l(true),
          },
        },
      },
      {
        id: "action-effect", name: "Action", textPattern: "", parameters: {}, workspace: {}, sourceId: "source",
        compiled: {
          kind: "sequence",
          nodes: [
            { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value: l("stand") },
            { kind: "setAttribute", holder: { kind: "game" }, attributeId: "action-result", value: l(1) },
            { kind: "endPhase", nextPhaseId: "end" },
          ],
        },
      },
      {
        id: "standing-effect", name: "Standing effect", textPattern: "", parameters: {}, workspace: {}, sourceId: "source",
        compiled: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "standing-done", value: l(true) },
      },
      {
        id: "card-effect", name: "Card effect", textPattern: "", parameters: {}, workspace: {}, sourceId: "card-source",
        trigger: { eventType: "custom.play", timing: "when", optional: false, order: 0 },
        compiled: { kind: "setAttribute", holder: { kind: "game" }, attributeId: "card-result", value: l(1) },
      },
    ];
    state.project.layouts[0]!.setupScript = [
      { id: "setup-step", effectTemplateId: "setup-effect", parameters: {} },
      { id: "modifier-step", effectTemplateId: "modifier-effect", parameters: {} },
    ];

    const setup = runSetup(state, "layout");
    const result = apply(setup.state, { id: "action-move", type: "custom.play", actor: "s1", payload: {} });
    const events = [...setup.events, ...result.events];
    const known = new Set<string>([
      ...state.project.coreActions.map((rule) => `coreAction:${rule.id}`),
      ...state.project.standingRules.map((rule) => `standingRule:${rule.id}`),
      ...state.project.phases.map((rule) => `phase:${rule.id}`),
      ...state.project.effectTemplates.map((rule) => `effectTemplate:${rule.id}`),
      ...state.project.layouts[0]!.setupScript.map((rule) => `setupStep:${rule.id}`),
      "modifier:mod-template",
      `scoring:${state.project.scoring.sourceId}`,
    ]);
    for (const entry of events) {
      if (entry.type.startsWith("window.") || entry.type === "game.initialized" ||
        entry.type === "move.rejected" || entry.type === "derived.changed" ||
        (entry.type === "move.applied" && entry.cause.rule === undefined)) continue;
      expect(entry.cause.rule, `${entry.type} ${entry.sequence}`).toBeDefined();
      expect(known.has(`${entry.cause.rule!.kind}:${entry.cause.rule!.id}`), `${entry.type} ${entry.sequence}`).toBe(true);
    }
    const ruleFor = (type: string, attributeId?: string) => events.find((entry) =>
      entry.type === type && (attributeId === undefined || entry.payload.attributeId === attributeId))?.cause.rule;
    expect(ruleFor("attribute.changed", "setup-done")).toEqual({ kind: "setupStep", id: "setup-step" });
    expect(ruleFor("attribute.changed", "card-result")).toEqual({ kind: "effectTemplate", id: "card-effect" });
    expect(ruleFor("attribute.changed", "cost")).toEqual({ kind: "coreAction", id: "act" });
    expect(ruleFor("attribute.changed", "standing-done")).toEqual({ kind: "standingRule", id: "standing" });
    expect(events.find((entry) => entry.type === "modifier.ended")?.cause.rule).toEqual({ kind: "modifier", id: "mod-template" });
    expect(events.find((entry) => entry.type === "phase.entered")?.cause.rule).toEqual({ kind: "phase", id: "start" });
    expect(events.find((entry) => entry.type === "score.changed")?.cause.rule).toEqual({ kind: "scoring", id: "source" });
    expect(events.find((entry) => entry.type === "game.ended")?.cause.rule).toEqual({ kind: "scoring", id: "source" });
  });
});
