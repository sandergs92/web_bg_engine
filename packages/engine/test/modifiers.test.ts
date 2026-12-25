import { describe, expect, it } from "vitest";
import { runEffect } from "../src/effects.js";
import type { EffectScope } from "../src/effects.js";
import { endModifier, expireModifiers, startModifier } from "../src/modifiers.js";
import { createRun, emit } from "../src/runtime.js";
import type { Run } from "../src/runtime.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  EventCause,
  Expression,
  GameState,
  JsonValue,
  ModifierTemplate,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function cause(): EventCause {
  return {
    moveId: "move", clauseId: "clause", effectId: "effect", parentSequence: 4,
    rule: { kind: "effectTemplate", id: "effect-template" }, componentId: "card",
  };
}

function scope(actor: string | null = "s2"): EffectScope {
  return {
    sourceComponentId: "card",
    event: actor === null ? null : {
      sequence: 0, actor, type: "trigger", cause: cause(), payload: {},
      visibility: "public", viewers: [],
    },
    parameters: {}, cause: cause(),
  };
}

function template(overrides: Partial<ModifierTemplate> = {}): ModifierTemplate {
  return {
    id: "m", sourceId: l("card"), ruleId: "rule", ruleSourceId: "source",
    scope: { kind: "all" }, duration: { kind: "events", count: 20 }, value: l(true),
    ...overrides,
  };
}

function makeRun(state: GameState = expressionState()): Run {
  return createRun("move", state, null, []);
}

function testEvent(run: Run, type = "test"): void {
  emit(run, {
    type, actor: null,
    cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
    payload: {},
  });
}

describe("modifiers", () => {
  it("captures source, every scoped ID and value when the modifier starts", () => {
    const run = makeRun();
    const effectScope = scope();
    startModifier(run, template({
      sourceId: { kind: "sourceComponent" },
      scope: { kind: "seat", seatId: { kind: "eventActor" } },
      value: { kind: "attribute", holder: { kind: "game" }, attributeId: "game-name" },
    }), effectScope);
    startModifier(run, template({
      id: "component", scope: { kind: "component", componentId: { kind: "sourceComponent" } },
    }), effectScope);
    startModifier(run, template({
      id: "zone", scope: { kind: "zone", zoneId: { kind: "componentZone", componentId: l("card") } },
    }), effectScope);

    effectScope.event!.actor = "s1";
    effectScope.sourceComponentId = "pawn";
    run.state.components.find((component) => component.id === "card")!.zoneId = "hand::s1";
    run.state.attributes.find((attribute) => attribute.definitionId === "game-name")!.value = "changed";
    expect(run.state.modifiers.map((modifier) => [modifier.sourceId, modifier.scope, modifier.value])).toEqual([
      ["card", { kind: "seat", seatId: "s2" }, "Café"],
      ["card", { kind: "component", componentId: "card" }, true],
      ["card", { kind: "zone", zoneId: "zone" }, true],
    ]);
  });

  it("expires a source modifier only after its source leaves the captured zone", () => {
    const run = makeRun();
    const effectScope = scope();
    startModifier(run, template({
      duration: { kind: "source" }, sourceZoneId: l("zone"),
    }), effectScope);
    expect(expireModifiers(run)).toBe(false);
    run.state.components.find((component) => component.id === "card")!.zoneId = "hand::s1";
    expect(expireModifiers(run)).toBe(true);
    expect(run.state.modifiers).toEqual([]);
    expect(run.events.at(-1)).toMatchObject({
      type: "modifier.ended", actor: null,
      cause: { rule: { kind: "modifier", id: "m" } },
      payload: { modifierId: "m:1", ruleId: "rule", sourceId: "card" },
    });
  });

  it("ignores an event of the requested type from before the start", () => {
    const run = makeRun();
    testEvent(run, "ping");
    startModifier(run, template({ duration: { kind: "event", eventType: "ping" } }), scope());
    expect(expireModifiers(run)).toBe(false);
    testEvent(run, "ping");
    expect(expireModifiers(run)).toBe(true);
  });

  it("counts only events after the start for an events duration", () => {
    const run = makeRun();
    startModifier(run, template({ duration: { kind: "events", count: 2 } }), scope());
    expect(expireModifiers(run)).toBe(false);
    testEvent(run);
    expect(expireModifiers(run)).toBe(false);
    testEvent(run);
    expect(expireModifiers(run)).toBe(true);
  });

  it("uses the sequence boundary without expiring at the boundary itself", () => {
    const run = makeRun();
    const endSequence = run.state.sequence.nextEventSequence + 1;
    startModifier(run, template({ duration: { kind: "sequence", endSequence } }), scope());
    expect(run.state.sequence.nextEventSequence).toBe(endSequence);
    expect(expireModifiers(run)).toBe(false);
    testEvent(run);
    expect(expireModifiers(run)).toBe(true);
  });

  it("supports multiple instances and ends by instance or template ID", () => {
    const run = makeRun();
    const effectScope = scope();
    const authored = template();
    startModifier(run, authored, effectScope);
    startModifier(run, authored, effectScope);
    expect(run.state.modifiers.map((modifier) => modifier.id)).toEqual(["m:1", "m:2"]);

    endModifier(run, "m:1", effectScope);
    expect(run.state.modifiers.map((modifier) => modifier.id)).toEqual(["m:2"]);
    startModifier(run, authored, effectScope);
    endModifier(run, "m", effectScope);
    expect(run.state.modifiers).toEqual([]);
    expect(run.events.filter((event) => event.type === "modifier.ended").map((event) => event.payload.modifierId))
      .toEqual(["m:1", "m:2", "m:4"]);
    for (const event of run.events) {
      expect(event.cause).toEqual(effectScope.cause);
      expect(event.actor).toBe("s2");
    }
  });

  it("wires startModifier and endModifier effect nodes", () => {
    const run = makeRun();
    const effectScope = scope();
    runEffect(run, { kind: "startModifier", modifier: template() }, effectScope);
    runEffect(run, { kind: "endModifier", modifierId: l("m:1") }, effectScope);
    expect(run.state.modifiers).toEqual([]);
    expect(run.events.map((event) => event.type)).toEqual(["modifier.started", "modifier.ended"]);
  });

  it("throws before emitting when a source duration starts outside its zone", () => {
    const run = makeRun();
    run.state.components.find((component) => component.id === "pawn")!.zoneId = "hand::s1";
    const before = clone(run.state);
    expect(() => startModifier(run, template({
      sourceId: l("pawn"), duration: { kind: "source" }, sourceZoneId: l("zone"),
    }), scope())).toThrow(/not in source zone/);
    expect(run.state).toEqual(before);
    expect(run.events).toEqual([]);
  });

  it("does not change state or emit events when ending nothing or expiring nothing", () => {
    const run = makeRun();
    startModifier(run, template(), scope());
    const before = clone(run.state);
    const eventCount = run.events.length;
    endModifier(run, "missing", scope());
    expect(expireModifiers(run)).toBe(false);
    expect(run.state).toEqual(before);
    expect(run.events).toHaveLength(eventCount);
  });
});
