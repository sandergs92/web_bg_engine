import { describe, expect, it } from "vitest";

import { apply } from "../src/apply.js";
import { redactEventsFor, replayMoves, validateRuleDefinitions, viewFor } from "../src/index.js";
import type {
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  GameState,
  JsonValue,
  Move,
  TriggerDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });

function state(): GameState {
  const result = expressionState();
  result.project.phases = [];
  result.phasePointer = null;
  delete result.project.scoring;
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

function trigger(
  order: number | Expression = 0,
  equalOrder: "ask" | "any" = "ask",
  timing: "when" | "after" = "when",
): TriggerDefinition {
  return { eventType: "attribute.set", timing, optional: false, order, equalOrder };
}

function template(
  id: string,
  triggerValue: TriggerDefinition,
  compiled: EffectNode = { kind: "noop" },
  sourceId = "source",
): EffectTemplateDefinition {
  return {
    id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled,
    sourceId, trigger: triggerValue,
  };
}

function setName(value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value };
}

function addComponentSource(stateValue: GameState): void {
  stateValue.project.rulebook.sources.push({
    id: "component-source", title: "Cards", version: "1", kind: "component",
  });
}

function resolvedTemplates(events: ReturnType<typeof apply>["events"]): JsonValue[] {
  return events.filter((event) => event.type === "effect.resolved")
    .map((event) => event.payload.templateId ?? null);
}

function resolvedComponents(events: ReturnType<typeof apply>["events"]): JsonValue[] {
  return events.filter((event) => event.type === "effect.resolved")
    .map((event) => event.cause.componentId ?? null);
}

describe("T2 trigger ordering", () => {
  it("validates equalOrder and rejects a non-integer expression order", () => {
    const valid = state();
    valid.project.effectTemplates.push(template("valid", trigger(l(0), "any")));
    expect(() => validateRuleDefinitions(valid.project, valid.seats)).not.toThrow();
    const invalid = state();
    const invalidTemplate = template("invalid", trigger(0));
    Object.assign(invalidTemplate.trigger!, { equalOrder: "sometimes" });
    invalid.project.effectTemplates.push(invalidTemplate);
    expect(() => validateRuleDefinitions(invalid.project, invalid.seats)).toThrow(/equalOrder/);

    const bad = state();
    bad.project.effectTemplates.push(template("bad", trigger(l(1.5))));
    const result = apply(bad, setMove());
    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
  });

  it("runs ten equal any effects in piece order without a question", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.keywords = ["card-effect"];
    current.components = Array.from({ length: 10 }, (_, index) => ({
      ...current.components[0]!,
      id: `piece-${index}`,
      position: index,
      owner: null,
      attributes: [],
    }));
    current.zones[0]!.componentIds = current.components.map((component) => component.id);
    current.project.effectTemplates.push(template(
      "card-effect",
      trigger(0, "any"),
      { kind: "noop" },
      "component-source",
    ));

    const result = apply(current, setMove());
    expect(result.state.pendingDecision).toBeNull();
    expect(result.events.some((event) => event.type === "decision.prompted")).toBe(false);
    expect(resolvedComponents(result.events)).toEqual(
      current.components.map((component) => component.id),
    );
  });

  it("runs any effects before asking only among ask effects", () => {
    const current = state();
    current.project.effectTemplates.push(
      template("ask-a", trigger(0, "ask"), setName(l("ask-a"))),
      template("any-b", trigger(0, "any"), setName(l("any-b"))),
      template("ask-b", trigger(0, "ask"), setName(l("ask-b"))),
      template("any-a", trigger(0, "any"), setName(l("any-a"))),
    );
    const first = apply(current, setMove(3, "original"));
    expect(resolvedTemplates(first.events)).toEqual(["any-b", "any-a"]);
    expect(first.state.pendingDecision?.prompt).toBe("Choose the next effect");
    expect(first.state.pendingDecision?.options.map((option) => option.label))
      .toEqual(["ask-a", "ask-b"]);
    const choice = first.state.pendingDecision!.options.find(
      (option) => option.payload.templateId === "ask-b",
    )!;
    const second = apply(first.state, choice);
    const events = [...first.events, ...second.events];
    expect(resolvedTemplates(events)).toEqual(["any-b", "any-a", "ask-b", "ask-a"]);
    expect(replayMoves(current, [setMove(3, "original"), choice], events)).toEqual({
      state: second.state,
      events,
    });
  });

  it("calculates order from the source zone seat counterclockwise from the actor", () => {
    const current = state();
    addComponentSource(current);
    current.project.componentDefinitions[0]!.keywords = ["card-effect"];
    current.project.zoneDefinitions.find((zone) => zone.id === "hand-def")!.visibility = "public";
    current.seats.push({ id: "s3", kind: "human", displayName: "Third", attributes: [] });
    current.zones.push({
      id: "hand::s3", definitionId: "hand-def", seatId: "s3", componentIds: [],
    });
    const makeComponent = (id: string, zoneId: string, position: number) => ({
      ...current.components[0]!, id, zoneId, position, owner: null, attributes: [],
    });
    current.components = [
      makeComponent("right", "hand::s3", 0),
      makeComponent("own", "hand::s1", 1),
      makeComponent("left", "hand::s2", 2),
    ];
    for (const zone of current.zones) {
      zone.componentIds = current.components
        .filter((component) => component.zoneId === zone.id)
        .map((component) => component.id);
    }
    const sourceSeat: Expression = {
      kind: "zoneSeat",
      zoneId: { kind: "componentZone", componentId: { kind: "sourceComponent" } },
    };
    const actor: Expression = { kind: "eventActor" };
    const previous: Expression = { kind: "previousSeat", seatId: actor };
    const order: Expression = {
      kind: "if",
      condition: { kind: "eq", args: [sourceSeat, actor] },
      then: l(0),
      else: {
        kind: "if",
        condition: { kind: "eq", args: [sourceSeat, previous] },
        then: l(1),
        else: l(2),
      },
    };
    current.project.effectTemplates.push(template(
      "card-effect", trigger(order, "any"), { kind: "noop" }, "component-source",
    ));
    expect(() => validateRuleDefinitions(current.project, current.seats)).not.toThrow();

    const result = apply(current, setMove(3, "ordered", "s1"));
    expect(result.state.pendingDecision).toBeNull();
    expect(resolvedComponents(result.events)).toEqual(["own", "left", "right"]);
    expect(result.events.filter((event) => event.type === "effect.queued")
      .map((event) => event.payload.order)).toEqual([2, 0, 1]);
  });

  it("resumes and replays a window with a prompt inside an expression-ordered effect", () => {
    const current = state();
    const prompted = template("prompted", trigger(l(0), "any", "after"), {
      kind: "prompt",
      seatId: l("s1"),
      prompt: "React",
      required: true,
      options: [{
        type: "attribute.set",
        payload: {
          holder: l({ kind: "game" }), attributeId: l("game-round"), value: l(4),
        },
      }],
      then: setName(l("prompted")),
    });
    current.project.effectTemplates.push(
      prompted,
      template("later", trigger(l(1), "any", "after"), setName(l("later"))),
    );
    const original = setMove(3, "original");
    const first = apply(current, original);
    expect(first.state.pendingDecision?.prompt).toBe("React");
    const answer = first.state.pendingDecision!.options[0]!;
    const second = apply(first.state, answer);
    const events = [...first.events, ...second.events];
    expect(second.state.pendingDecision).toBeNull();
    expect(resolvedTemplates(events)).toEqual(["prompted", "later"]);
    expect(replayMoves(current, [original, answer], events)).toEqual({
      state: second.state,
      events,
    });
  });

  it("records hidden order reads and keeps the whole order out of public events", () => {
    const current = state();
    current.project.zoneDefinitions.find((zone) => zone.id === "hand-def")!.type = "stack";
    const card = current.components.find((component) => component.id === "card")!;
    const pawn = current.components.find((component) => component.id === "pawn")!;
    card.zoneId = "hand::s2";
    pawn.zoneId = "hand::s2";
    current.zones.find((zone) => zone.id === "zone")!.componentIds = [];
    current.zones.find((zone) => zone.id === "hand::s2")!.componentIds = ["card", "pawn"];
    current.zones.find((zone) => zone.id === "hand::s1")!.componentIds = [];
    const seat: Expression = {
      kind: "zoneSeat",
      zoneId: { kind: "eventPayload", path: ["zoneId"] },
    };
    const hiddenOrder = (first: number): Expression => ({
      kind: "if",
      condition: { kind: "eq", args: [seat, l("s2")] },
      then: l(first),
      else: l(first === 0 ? 1 : 0),
    });
    const prompted = template("hidden-a", {
      eventType: "zone.shuffled", timing: "after", optional: false,
      order: hiddenOrder(0), equalOrder: "ask",
    }, {
      kind: "prompt",
      seatId: l("s1"),
      prompt: "Hidden order",
      required: true,
      options: [{
        type: "attribute.set",
        payload: {
          holder: l({ kind: "game" }), attributeId: l("game-round"), value: l(4),
        },
      }],
      then: setName(l("hidden-a")),
    });
    current.project.effectTemplates.push(
      prompted,
      template("hidden-b", {
        eventType: "zone.shuffled", timing: "after", optional: false,
        order: hiddenOrder(0), equalOrder: "ask",
      }, setName(l("hidden-b"))),
    );
    const shuffle: Move = {
      id: "shuffle", type: "zone.shuffle", actor: "s1", payload: { zoneId: "hand::s2" },
    };
    const first = apply(current, shuffle);
    expect(first.state.pendingDecision?.prompt).toBe("Choose the next effect");
    expect(first.state.pendingDecision?.seatId).toBe("s1");
    expect(viewFor(first.state, "s1").openWindows).toEqual([]);
    expect(viewFor(first.state, "s2").openWindows).toHaveLength(1);
    const choice = first.state.pendingDecision!.options.find(
      (option) => option.payload.templateId === "hidden-a",
    )!;
    const second = apply(first.state, choice);
    expect(second.state.pendingDecision?.prompt).toBe("Hidden order");
    expect(viewFor(second.state, "s1").pendingDecision?.prompt).toBe("Hidden order");
    expect(second.events.some((event) =>
      event.type === "decision.prompted" && event.viewers.includes("s1"))).toBe(true);
    const queued = second.state.openWindows[0]!.queuedEffects;
    expect(queued).toHaveLength(2);
    for (const effect of queued) {
      expect(effect.orderReadZoneIds).toContain("hand::s2");
      expect(effect.orderReadAudiences).toEqual([
        { visibility: "owner-only", viewers: ["s2"] },
      ]);
    }
    const answer = second.state.pendingDecision!.options[0]!;
    const third = apply(second.state, answer);
    const events = [...first.events, ...second.events, ...third.events];
    const publicEvents = redactEventsFor(events, third.state, "s1");
    expect(publicEvents.some((event) => event.type.startsWith("effect."))).toBe(false);
    expect(publicEvents.some((event) =>
      event.type === "window.opened" && event.payload.windowName === "zone.shuffled")).toBe(false);
    expect(publicEvents.some((event) =>
      event.type === "attribute.changed" && event.payload.attributeId === "game-name")).toBe(false);
    expect(replayMoves(current, [shuffle, choice, answer], events)).toEqual({
      state: third.state,
      events,
    });
  });
});
