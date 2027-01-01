import { describe, expect, it } from "vitest";

import { apply } from "../src/apply.js";
import { initializeGame } from "../src/index.js";
import { legalMoves } from "../src/legal.js";
import { replayMoves } from "../src/replay.js";
import type {
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  GameState,
  JsonObject,
  JsonValue,
  Move,
  TriggerDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function state(): GameState {
  const result = expressionState();
  delete result.project.scoring;
  result.project.phases = [];
  result.phasePointer = null;
  return result;
}

function setMove(value: JsonValue = 3, id = "set", actor = "s1"): Move {
  return {
    id,
    type: "attribute.set",
    actor,
    payload: { holder: { kind: "game" }, attributeId: "game-round", value },
  };
}

function template(
  id: string,
  trigger: TriggerDefinition,
  compiled: EffectNode = { kind: "noop" },
  sourceId = "source",
  parameters: JsonObject = {},
): EffectTemplateDefinition {
  return {
    id,
    name: id,
    textPattern: "",
    parameters,
    workspace: {},
    compiled,
    sourceId,
    trigger,
  };
}

function setName(value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value };
}

function setSourceData(value: Expression): EffectNode {
  return {
    kind: "setAttribute",
    holder: { kind: "component", componentId: { kind: "sourceComponent" } },
    attributeId: "data",
    value,
  };
}

function trigger(eventType: string, timing: "when" | "after" = "when", order = 0, optional = false): TriggerDefinition {
  return { eventType, timing, order, optional };
}

function name(stateValue: GameState): JsonValue {
  return stateValue.attributes.find((attribute) => attribute.id === "game-name")?.value ?? null;
}

function round(stateValue: GameState): JsonValue {
  return stateValue.attributes.find((attribute) => attribute.id === "game-round")?.value ?? null;
}

function nameChanges(events: ReturnType<typeof apply>["events"]): JsonValue[] {
  return events
    .filter((event) => event.type === "attribute.changed" && event.payload.attributeId === "game-name")
    .map((event) => event.payload.value ?? null);
}

function addComponentSource(stateValue: GameState): void {
  stateValue.project.rulebook.sources.push({
    id: "component-source", title: "Cards", version: "1", kind: "component",
  });
}

describe("timing windows and trigger queues", () => {
  it("opens when before the move and after after it, while legacy projects stay unchanged", () => {
    const legacy = apply(state(), setMove(4));
    expect(legacy.events.map((event) => event.type)).toEqual(["move.applied", "attribute.changed"]);

    const current = state();
    current.project.effectTemplates.push(
      template("before", trigger("attribute.set"), setName(l("before"))),
      template("after", trigger("attribute.set", "after"), setName(l("after"))),
    );
    const result = apply(current, setMove(4));
    expect(result.events.map((event) => event.type)).toEqual([
      "window.opened", "effect.queued", "attribute.changed", "effect.resolved", "window.closed",
      "move.applied", "attribute.changed", "window.opened", "effect.queued", "attribute.changed",
      "effect.resolved", "window.closed",
    ]);
    expect(nameChanges(result.events)).toEqual(["before", "after"]);
    const applied = result.events.find((event) => event.type === "move.applied")!;
    const primitive = result.events.find((event) => event.type === "attribute.changed" && event.payload.attributeId === "game-round")!;
    expect(nameChanges(result.events)).toEqual(["before", "after"]);
    expect(result.events.find((event) => event.type === "attribute.changed" && event.payload.value === "before")!.sequence)
      .toBeLessThan(applied.sequence);
    expect(result.events.find((event) => event.type === "attribute.changed" && event.payload.value === "after")!.sequence)
      .toBeGreaterThan(primitive.sequence);
    expect(result.state.openWindows).toEqual([]);
    expect(round(result.state)).toBe(4);
  });

  it("evaluates eventPayload conditions and matches any moves", () => {
    const current = state();
    const conditional = template("conditional", trigger("attribute.set"));
    conditional.trigger!.condition = {
      kind: "eq", args: [{ kind: "eventPayload", path: ["value"] }, l(3)],
    };
    current.project.effectTemplates.push(
      { ...conditional, compiled: setName(l("matched")) },
      template("any", trigger("any", "after"), setName(l("any"))),
    );
    const matched = apply(current, setMove(3));
    expect(nameChanges(matched.events)).toEqual(["matched", "any"]);
    const missed = apply(current, setMove(4));
    expect(nameChanges(missed.events)).toEqual(["any"]);

    const invalid = state();
    const bad = template("bad", trigger("attribute.set"));
    bad.trigger!.condition = l(1);
    invalid.project.effectTemplates.push({ ...bad, compiled: setName(l("bad")) });
    expect(apply(invalid, setMove()).events[0]?.type).toBe("move.rejected");
  });

  it("uses authored order and never asks for a single forced effect", () => {
    const current = state();
    current.project.effectTemplates.push(
      template("second", trigger("attribute.set", "when", 2), setName(l("second"))),
      template("first", trigger("attribute.set", "when", 1), setName(l("first"))),
    );
    const result = apply(current, setMove());
    expect(nameChanges(result.events)).toEqual(["first", "second"]);
    expect(result.events.filter((event) => event.type === "effect.resolved").map((event) => event.payload.templateId))
      .toEqual(["first", "second"]);
    expect(result.events.some((event) => event.type === "decision.prompted")).toBe(false);
    expect(result.state.pendingDecision).toBeNull();
    expect(result.events.find((event) => event.type === "effect.resolved")?.payload.answer).toBe("forced");
  });

  it("chooses ordering ties through apply and replays the prompted game exactly", () => {
    const initial = state();
    initial.project.effectTemplates.push(
      template("a", trigger("attribute.set"), setName(l("a"))),
      template("b", trigger("attribute.set"), setName(l("b"))),
    );
    const original = setMove(3, "original");
    const first = apply(initial, original);
    expect(first.state.pendingDecision).toMatchObject({
      seatId: "s1", prompt: "Choose the next effect", required: true,
    });
    expect(first.state.pendingDecision?.options.map((option) => option.type)).toEqual(["effect.choose", "effect.choose"]);
    expect(first.state.pendingDecision?.options.map((option) => option.label)).toEqual(["a", "b"]);
    expect(first.state.openWindows[0]?.queuedEffects).toHaveLength(2);
    const choice = first.state.pendingDecision!.options.find((option) => option.payload.templateId === "b")!;
    const second = apply(first.state, choice);
    const events = [...first.events, ...second.events];
    expect(events.filter((event) => event.type === "effect.resolved").map((event) => event.payload.templateId))
      .toEqual(["b", "a"]);
    expect(second.state.pendingDecision).toBeNull();
    const replayed = replayMoves(initial, [original, choice], events);
    expect(replayed.state).toEqual(second.state);
    expect(replayed.events).toEqual(events);
  });

  it("accepts and declines optional effects without running a decline", () => {
    const current = state();
    current.project.effectTemplates.push(template(
      "optional", trigger("attribute.set", "when", 0, true), setName(l("accepted")),
    ));
    const original = setMove();
    const first = apply(current, original);
    expect(first.state.pendingDecision).toMatchObject({
      seatId: "s1", prompt: "optional", required: false,
    });
    const accept = first.state.pendingDecision!.options[0]!;
    expect(accept).toMatchObject({ type: "effect.accept", label: "Use this effect", payload: { effectId: expect.any(String) } });
    expect(first.state.openWindows[0]?.queuedEffects.map((effect) => effect.id)).toEqual([accept.payload.effectId]);
    const accepted = apply(first.state, accept);
    expect(name(accepted.state)).toBe("accepted");
    expect(accepted.events.find((event) => event.type === "effect.resolved")?.payload.answer).toBe("accepted");

    const acceptedEvents = [...first.events, ...accepted.events];
    expect(replayMoves(current, [original, accept], acceptedEvents)).toEqual({
      state: accepted.state, events: acceptedEvents,
    });
    const declineMove: Move = { id: "decline", type: "decision.decline", actor: "s1", payload: {} };
    const declined = apply(first.state, declineMove);
    expect(name(declined.state)).toBe("Café");
    expect(round(declined.state)).toBe(3);
    expect(declined.events.find((event) => event.type === "effect.resolved")?.payload.answer).toBe("declined");
    expect(nameChanges(declined.events)).toEqual([]);
    const declinedEvents = [...first.events, ...declined.events];
    expect(replayMoves(current, [original, declineMove], declinedEvents)).toEqual({
      state: declined.state, events: declinedEvents,
    });
  });

  it("triggers a shared clause once per component with overrides and full causes", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.clauses.push({
      id: "shared", sourceText: "shared", effectTemplateId: "card-effect",
      parameters: { label: "clause" }, status: "mapped",
    });
    current.project.effectTemplates.push(template(
      "card-effect", trigger("attribute.set"), setSourceData({ kind: "parameter", name: "label" }),
      "component-source", { label: "default" },
    ));
    current.components.find((component) => component.id === "pawn")!.attributes.push({
      id: "pawn-data", definitionId: "data", name: "data", type: "json", value: {},
    });
    const first = apply(current, setMove(3, "move"));
    expect(first.state.pendingDecision?.options).toHaveLength(2);
    const choice = first.state.pendingDecision!.options.find((option) => option.payload.componentId === "card")!;
    const result = apply(first.state, choice);
    const events = [...first.events, ...result.events];
    const queued = events.filter((event) => event.type === "effect.queued");
    expect(queued.map((event) => event.cause.componentId)).toEqual(["card", "pawn"]);
    const changes = events.filter((event) => event.type === "attribute.changed" && event.payload.definitionId === "data");
    expect(changes.map((event) => event.payload.value)).toEqual(["clause", "clause"]);
    for (const event of changes) {
      expect(event.cause).toMatchObject({
        moveId: "move", clauseId: "shared", effectId: "card-effect",
        rule: { kind: "effectTemplate", id: "card-effect" },
      });
      expect(["card", "pawn"]).toContain(event.cause.componentId);
    }
  });

  it("does not collect component triggers from a zone hidden from all", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.clauses.push({
      id: "shared", sourceText: "shared", effectTemplateId: "card-effect",
      parameters: {}, status: "mapped",
    });
    current.project.effectTemplates.push(template(
      "card-effect", trigger("attribute.set"), setName(l("wrong")), "component-source",
    ));
    current.project.zoneDefinitions.find((zone) => zone.id === "zone-def")!.visibility = "hidden-from-all";
    const result = apply(current, setMove());
    expect(result.events.some((event) => event.type === "effect.queued" || event.type === "effect.resolved")).toBe(false);
    expect(name(result.state)).toBe("Café");
  });

  it("runs a rulebook template once and rolls back a failing effect with the move", () => {
    const current = state();
    current.project.effectTemplates.push(template("rule", trigger("attribute.set"), setName(l("rule"))));
    const result = apply(current, setMove());
    expect(result.events.filter((event) => event.type === "effect.queued")).toHaveLength(1);
    expect(result.events.find((event) => event.type === "effect.resolved")?.cause).toMatchObject({
      rule: { kind: "effectTemplate", id: "rule" }, componentId: null,
    });

    const failing = state();
    failing.project.effectTemplates.push(template(
      "failing", trigger("attribute.set"),
      { kind: "setAttribute", holder: { kind: "game" }, attributeId: "round", value: l(1.5) },
    ));
    const before = clone(failing);
    const rejected = apply(failing, setMove());
    expect(rejected.events).toHaveLength(1);
    expect(rejected.events[0]?.type).toBe("move.rejected");
    expect(round(rejected.state)).toBe(2);
    expect(name(rejected.state)).toBe("Café");
    expect(rejected.state.openWindows).toEqual([]);
    expect(failing).toEqual(before);
  });

  it("keeps owner-only effect bookkeeping with the zone owner", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.clauses.push({
      id: "shared", sourceText: "shared", effectTemplateId: "card-effect",
      parameters: {}, status: "mapped",
    });
    current.project.effectTemplates.push(template(
      "card-effect", trigger("attribute.set"), { kind: "noop" }, "component-source",
    ));
    const table = current.zones.find((zone) => zone.id === "zone")!;
    const hand = current.zones.find((zone) => zone.id === "hand::s2")!;
    table.componentIds = [];
    hand.componentIds = ["card"];
    current.components = current.components.filter((component) => component.id === "card");
    current.components.find((component) => component.id === "card")!.zoneId = hand.id;
    const result = apply(current, setMove());
    const bookkeeping = result.events.filter((event) => event.type === "effect.queued" || event.type === "effect.resolved");
    expect(bookkeeping).toHaveLength(2);
    for (const event of bookkeeping) expect(event).toMatchObject({ visibility: "owner-only", viewers: ["s2"] });
    expect(result.events.filter((event) => event.type === "window.opened" || event.type === "window.closed")
      .every((event) => event.visibility === "public")).toBe(true);
  });

  it("offers an effect without a name in the question about the order", () => {
    const current = state();
    current.project.effectTemplates.push(
      { ...template("nameless", trigger("attribute.set")), name: " " },
      template("named", trigger("attribute.set")),
    );
    const asked = apply(current, setMove());
    const options = legalMoves(asked.state, "s1");
    expect(options.map((option) => option.label)).toEqual(["Unnamed effect", "named"]);
    expect(apply(asked.state, options[0]!).events[0]?.type).toBe("decision.answered");
  });

  it("asks for an order without naming a card in another hand", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.keywords.push("card-effect");
    current.project.effectTemplates.push(template(
      "card-effect", trigger("attribute.set"), { kind: "noop" }, "component-source",
    ));
    current.zones.find((zone) => zone.id === "zone")!.componentIds = ["pawn"];
    current.zones.find((zone) => zone.id === "hand::s2")!.componentIds = ["card"];
    current.components.find((component) => component.id === "card")!.zoneId = "hand::s2";

    const asked = apply(current, setMove(3, "set", "s1"));
    const pending = asked.state.pendingDecision!;
    expect(pending.prompt).toBe("Choose the next effect");
    const named = pending.options.map((option) => option.payload.componentId);
    expect(pending.seatId).toBe("s1");
    expect(new Set(named)).toEqual(new Set(["pawn", null]));
    expect(new Set(pending.options.map((option) => option.payload.effectId)).size).toBe(2);
  });

  it("collects icon and keyword references with icon parameter overrides", () => {
    const current = state();
    addComponentSource(current);
    current.components = current.components.filter((component) => component.id === "card");
    current.zones.find((zone) => zone.id === "zone")!.componentIds = ["card"];
    const definition = current.project.componentDefinitions[0]!;
    definition.icons.push({
      id: "icon", name: "Icon", effectTemplateId: "card-effect", actionId: null,
      parameters: { label: "icon" },
    });
    definition.keywords.push("card-effect");
    current.project.effectTemplates.push(template(
      "card-effect", trigger("attribute.set"), { kind: "noop" }, "component-source", { label: "default" },
    ));
    const first = apply(current, setMove());
    expect(first.state.pendingDecision?.options).toHaveLength(2);
    expect(first.state.openWindows[0]?.queuedEffects.map((effect) => effect.parameters)).toEqual([
      { label: "icon" }, { label: "default" },
    ]);
    const result = apply(first.state, first.state.pendingDecision!.options[0]!);
    const events = [...first.events, ...result.events];
    expect(events.filter((event) => event.type === "effect.resolved")).toHaveLength(2);
  });

  it("resolves a queued component effect after its source moves", () => {
    const current = state();
    addComponentSource(current);
    current.components = current.components.filter((component) => component.id === "card");
    current.zones.find((zone) => zone.id === "zone")!.componentIds = ["card"];
    current.project.componentDefinitions[0]!.clauses.push({
      id: "shared", sourceText: "shared", effectTemplateId: "reader",
      parameters: {}, status: "mapped",
    });
    current.project.effectTemplates.push(
      template("mover", trigger("attribute.set", "when", 0), {
        kind: "moveComponent", componentId: l("card"), toZoneId: l("hand::s1"), position: null, cell: null,
      }),
      template("reader", trigger("attribute.set", "when", 1), setSourceData(l("read")), "component-source"),
    );
    const result = apply(current, setMove());
    expect(result.state.pendingDecision).toBeNull();
    expect(result.state.components[0]?.zoneId).toBe("hand::s1");
    expect(result.state.components[0]?.attributes.find((attribute) => attribute.definitionId === "data")?.value).toBe("read");
    expect(result.events.filter((event) => event.type === "effect.resolved").map((event) => event.payload.templateId))
      .toEqual(["mover", "reader"]);
    expect(result.events.find((event) => event.type === "effect.resolved" && event.payload.templateId === "reader"))
      .toMatchObject({ visibility: "owner-only", viewers: ["s1"] });
  });

  it("treats a legacy pending option as legal when its when window suspends", () => {
    const current = state();
    current.project.effectTemplates.push(template(
      "optional", trigger("attribute.set", "when", 0, true), setName(l("accepted")),
    ));
    current.pendingDecision = {
      id: "legacy", kind: "prompt", seatId: "s1", moveId: null,
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      options: [setMove()], prompt: "legacy",
    };
    expect(legalMoves(current, "s1").map((move) => move.id)).toEqual(["set"]);
  });

  it("rejects malformed and illegal moves before any window opens", () => {
    const current = state();
    current.project.effectTemplates.push(template(
      "optional", trigger("attribute.set", "when", 0, true), setName(l("accepted")),
    ));
    const malformed: Move = { id: "bad", type: "attribute.set", actor: "s1", payload: {} };
    const illegal = setMove(1.5, "illegal");
    for (const move of [malformed, illegal]) {
      const result = apply(current, move);
      expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
      expect(result.state.pendingDecision).toBeNull();
    }
    current.pendingDecision = {
      id: "legacy", kind: "prompt", seatId: "s1", moveId: null,
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      options: [malformed, illegal, setMove()], prompt: "legacy",
    };
    expect(legalMoves(current, "s1").map((move) => move.id)).toEqual(["set"]);
  });

  function twoPieces(args: Expression[]): GameState {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.keywords = ["card-effect"];
    current.components = ["first", "second"].map((id, position) => ({
      ...current.components[0]!,
      id,
      position,
      attributes: [],
    }));
    current.zones[0]!.componentIds = ["first", "second"];
    const own: Expression = { kind: "eq", args: [{ kind: "sourceComponent" }, l("first")] };
    current.project.effectTemplates.push(template("card-effect", {
      ...trigger("attribute.set"),
      condition: { kind: "and", args: [...args, own] },
    }, { kind: "noop" }, "component-source"));
    return current;
  }

  it("refuses a shared part that is not yes or no, as for a single piece", () => {
    const result = apply(twoPieces([l(1), l(false)]), setMove());
    expect(result.events.some((event) => event.type === "move.rejected")).toBe(true);
  });

  it("asks a modifier of the template before the condition", () => {
    const current = twoPieces([l(false)]);
    current.modifiers = [{
      id: "switch",
      sourceId: "first",
      ruleId: "card-effect",
      scope: { kind: "all" },
      duration: { kind: "events", count: 5 },
      value: 1,
      startSequence: 0,
    }];
    const result = apply(current, setMove());
    expect(result.events.some((event) => event.type === "move.rejected")).toBe(true);
  });

  it("asks a leading shared condition once for thirty pieces", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.keywords = ["card-effect"];
    current.components = Array.from({ length: 30 }, (_, index) => ({
      ...current.components[0]!,
      id: `piece-${index}`,
      position: index,
      attributes: [],
    }));
    current.zones[0]!.componentIds = current.components.map((component) => component.id);
    let reads = 0;
    const gameName = current.attributes.find((attribute) => attribute.id === "game-name")!;
    Object.defineProperty(gameName, "value", {
      configurable: true,
      get: () => {
        reads += 1;
        return "Café";
      },
    });
    current.project.effectTemplates.push(template("card-effect", {
      ...trigger("attribute.set"),
      condition: {
        kind: "and",
        args: [
          {
            kind: "eq",
            args: [
              { kind: "attribute", holder: { kind: "game" }, attributeId: "game-name" },
              l("Café"),
            ],
          },
          l(false),
          { kind: "eq", args: [{ kind: "sourceComponent" }, l("piece")] },
        ],
      },
    }, { kind: "noop" }, "component-source"));
    const result = apply(current, setMove());
    // One read can come from JSON cloning; the condition itself is asked once.
    expect(reads).toBeLessThanOrEqual(2);
    expect(result.events.some((event) => event.type === "effect.queued")).toBe(false);
  });

  it("does not hide an error raised only for a piece", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.keywords = ["card-effect"];
    current.components = current.components.map((component) => ({
      ...component,
      attributes: [],
    }));
    current.project.effectTemplates.push(template("card-effect", {
      ...trigger("attribute.set"),
      condition: {
        kind: "and",
        args: [
          l(true),
          {
            kind: "attribute",
            holder: { kind: "component", componentId: { kind: "sourceComponent" } },
            attributeId: "data",
          },
        ],
      },
    }, { kind: "noop" }, "component-source"));
    const result = apply(current, setMove());
    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
  });

  it("does not hoist a shared part placed after a piece-dependent part", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.keywords = ["card-effect"];
    current.components = current.components.map((component) => ({
      ...component,
      attributes: [],
    }));
    current.project.effectTemplates.push(template("card-effect", {
      ...trigger("attribute.set"),
      condition: {
        kind: "and",
        args: [
          {
            kind: "attribute",
            holder: { kind: "component", componentId: { kind: "sourceComponent" } },
            attributeId: "data",
          },
          l(false),
        ],
      },
    }, { kind: "noop" }, "component-source"));
    const result = apply(current, setMove());
    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
  });

  it("collects clause, icon and keyword references", () => {
    const current = state();
    addComponentSource(current);
    current.components = current.components.filter((component) => component.id === "card");
    current.zones.find((zone) => zone.id === "zone")!.componentIds = ["card"];
    const definition = current.project.componentDefinitions[0]!;
    definition.clauses.push({
      id: "shared",
      sourceText: "shared",
      effectTemplateId: "card-effect",
      parameters: { label: "clause" },
      status: "mapped",
    });
    definition.icons.push({
      id: "icon",
      name: "Icon",
      effectTemplateId: "card-effect",
      actionId: null,
      parameters: { label: "icon" },
    });
    definition.keywords.push("card-effect");
    current.project.effectTemplates.push(template(
      "card-effect",
      trigger("attribute.set"),
      { kind: "noop" },
      "component-source",
      { label: "default" },
    ));
    const first = apply(current, setMove());
    const queued = first.state.openWindows[0]?.queuedEffects ?? [];
    expect(queued.map((effect) => effect.parameters)).toEqual([
      { label: "clause" },
      { label: "icon" },
      { label: "default" },
    ]);
    expect(queued.map((effect) => effect.clauseId)).toEqual(["shared", null, null]);
  });

  it("does not reuse references from a changed project in a new game", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.keywords = ["card-effect"];
    current.project.effectTemplates.push(template(
      "card-effect",
      trigger("attribute.set"),
      { kind: "noop" },
      "component-source",
    ));
    current.project.layouts[0]!.components = current.components;
    current.project.attributes = [
      { id: "game-round", name: "Round", type: "number", defaultValue: 2 },
      { id: "game-name", name: "Name", type: "string", defaultValue: "Café" },
    ];
    const first = initializeGame(current.project, "layout", current.seats, 42, { setup: false });
    const firstResult = apply(first.state, setMove());
    expect(firstResult.events.some((event) => event.type === "effect.queued")).toBe(true);
    current.project.componentDefinitions = current.project.componentDefinitions.map(
      (definition, index) => index === 0 ? { ...definition, keywords: [] } : definition,
    );
    const second = initializeGame(current.project, "layout", current.seats, 43, { setup: false });
    const secondResult = apply(second.state, setMove());
    expect(secondResult.events.some((event) => event.type === "effect.queued")).toBe(false);
  });
});
