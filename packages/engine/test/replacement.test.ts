import { describe, expect, it } from "vitest";

import { apply } from "../src/apply.js";
import { runEffect } from "../src/effects.js";
import type { EffectScope } from "../src/effects.js";
import { legalMoves } from "../src/legal.js";
import { replayMoves } from "../src/replay.js";
import { createRun } from "../src/runtime.js";
import { redactEventsFor } from "../src/view.js";
import type {
  EffectNode,
  Expression,
  GameState,
  JsonValue,
  Move,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function state(): GameState {
  const result = expressionState();
  result.project.phases = [];
  result.phasePointer = null;
  return result;
}

function setMove(value: JsonValue = 3, id = "set"): Move {
  return {
    id, type: "attribute.set", actor: "s1",
    payload: { holder: { kind: "game" }, attributeId: "game-round", value },
  };
}

function cardMove(): Move {
  return {
    id: "card", type: "component.move", actor: "s1",
    payload: { componentId: "card", toZoneId: "zone", position: null, cell: null },
  };
}

function addTemplate(
  stateValue: GameState,
  id: string,
  compiled: EffectNode,
  options: {
    eventType?: string;
    timing?: "when" | "after";
    order?: number;
    optional?: boolean;
  } = {},
): void {
  stateValue.project.effectTemplates.push({
    id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled, sourceId: "source",
    trigger: {
      eventType: options.eventType ?? "attribute.set",
      timing: options.timing ?? "when",
      order: options.order ?? 0,
      optional: options.optional ?? false,
    },
  });
}

function setName(value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value };
}

function setRound(value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: "round", value };
}

function replace(effect: EffectNode | null): EffectNode {
  return { kind: "replaceEvent", effect };
}

function name(stateValue: GameState): JsonValue {
  return stateValue.attributes.find((attribute) => attribute.id === "game-name")?.value ?? null;
}

function round(stateValue: GameState): JsonValue {
  return stateValue.attributes.find((attribute) => attribute.id === "game-round")?.value ?? null;
}

function legacyOption(stateValue: GameState): void {
  stateValue.pendingDecision = {
    id: "legacy", kind: "prompt", seatId: "s1", moveId: null,
    cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
    options: [setMove()], prompt: "legacy",
  };
}

function cardInHand(stateValue: GameState): void {
  stateValue.zones.find((zone) => zone.id === "zone")!.componentIds =
    stateValue.zones.find((zone) => zone.id === "zone")!.componentIds.filter((id) => id !== "card");
  stateValue.zones.find((zone) => zone.id === "hand::s1")!.componentIds = ["card"];
  stateValue.components.find((component) => component.id === "card")!.zoneId = "hand::s1";
}

describe("move replacement", () => {
  it("cancels after earlier effects, restoring data and random draws but keeping events", () => {
    const initial = state();
    const before = clone(initial);
    addTemplate(initial, "shuffle", { kind: "shuffle", zoneId: l("zone") }, { order: 0 });
    addTemplate(initial, "cancel", replace(null), { order: 1 });
    addTemplate(initial, "after", setName(l("after")), { timing: "after" });
    const move = setMove(4);
    const result = apply(initial, move);

    expect(result.state.attributes).toEqual(before.attributes);
    expect(result.state.components).toEqual(before.components);
    expect(result.state.zones).toEqual(before.zones);
    expect(result.state.modifiers).toEqual(before.modifiers);
    expect(result.state.generator).toEqual(before.generator);
    expect(result.state.sequence.nextMoveSequence).toBe(before.sequence.nextMoveSequence + 1);
    expect(result.state.turnEvents).toEqual(result.events);
    expect(result.events.filter((event) => event.type === "window.opened")).toHaveLength(1);
    expect(result.events.some((event) => event.type === "move.applied")).toBe(false);
    expect(result.events.find((event) => event.type === "move.cancelled")).toMatchObject({
      payload: { moveId: "set", cancelled: true, replacementEffectId: null },
      cause: { parentSequence: null, rule: { kind: "effectTemplate", id: "cancel" } },
      visibility: "public",
      viewers: [],
    });
    expect(replayMoves(initial, [move], result.events)).toEqual(result);
  });

  it("runs the replacement instead of the primitive and still opens after", () => {
    const initial = state();
    addTemplate(initial, "replace", replace({
      kind: "sequence", nodes: [setName(l("replacement")), setRound(l(7))],
    }));
    addTemplate(initial, "after", setName(l("after")), { timing: "after" });
    const move = setMove(4);
    const result = apply(initial, move);
    const replaced = result.events.find((event) => event.type === "move.replaced")!;

    expect(replaced).toMatchObject({
      payload: { moveId: "set", cancelled: false, replacementEffectId: "replace" },
      cause: { parentSequence: null, rule: { kind: "effectTemplate", id: "replace" } },
      visibility: "public",
      viewers: [],
    });
    expect(round(result.state)).toBe(7);
    expect(name(result.state)).toBe("after");
    expect(result.events.some((event) => event.type === "move.applied")).toBe(false);
    expect(result.events.some((event) => event.type === "attribute.changed" && event.payload.value === 4)).toBe(false);
    expect(result.events.find((event) => event.type === "attribute.changed" && event.payload.value === "replacement")?.cause.parentSequence)
      .toBe(replaced.sequence);
    expect(result.events.filter((event) => event.type === "window.opened")).toHaveLength(2);
    expect(replayMoves(initial, [move], result.events)).toEqual(result);
  });

  it("leaves the original move alone when an optional replacement is declined", () => {
    const initial = state();
    addTemplate(initial, "replace", replace(setName(l("wrong"))), { optional: true });
    const move = setMove();
    const first = apply(initial, move);
    expect(first.state.pendingDecision?.prompt).toBe("replace");
    const decline: Move = { id: "decline", type: "decision.decline", actor: "s1", payload: {} };
    const declined = apply(first.state, decline);
    const events = [...first.events, ...declined.events];

    expect(round(declined.state)).toBe(3);
    expect(name(declined.state)).toBe("Café");
    expect(declined.events.some((event) => event.type === "move.replaced")).toBe(false);
    expect(declined.events.some((event) => event.type === "move.applied")).toBe(true);
    expect(replayMoves(initial, [move, decline], events)).toEqual({ state: declined.state, events });
  });

  it("accepts a replacement through prompts and resumes with its stored scope", () => {
    const initial = state();
    addTemplate(initial, "replace", replace({
      kind: "prompt", seatId: l("s1"), prompt: "Replacement", required: true,
      options: [{ type: "custom.choice", payload: { value: l("chosen") } }],
      then: setName({ kind: "answer", path: ["value"] }),
    }), { optional: true });
    const move = setMove();
    const first = apply(initial, move);
    const accept = first.state.pendingDecision!.options[0]!;
    const second = apply(first.state, accept);
    expect(second.state.pendingDecision?.prompt).toBe("Replacement");
    const choice = second.state.pendingDecision!.options[0]!;
    const third = apply(second.state, choice);
    const events = [...first.events, ...second.events, ...third.events];

    expect(third.state.pendingDecision).toBeNull();
    expect(name(third.state)).toBe("chosen");
    expect(round(third.state)).toBe(2);
    expect(events.some((event) => event.type === "move.replaced")).toBe(true);
    expect(events.some((event) => event.type === "move.applied")).toBe(false);
    expect(replayMoves(initial, [move, accept, choice], events)).toEqual({ state: third.state, events });
  });

  it("rejects and rolls back when the replacement effect fails", () => {
    const initial = state();
    addTemplate(initial, "before", setName(l("before")), { order: 0 });
    addTemplate(initial, "failing", replace(setRound(l(1.5))), { order: 1 });
    const before = clone(initial);
    const result = apply(initial, setMove());

    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(result.state.attributes).toEqual(before.attributes);
    expect(result.state.generator).toEqual(before.generator);
    expect(initial).toEqual(before);
  });

  it("throws for replaceEvent outside a player's when window", () => {
    const run = createRun("move", state(), setMove(), []);
    const scope: EffectScope = {
      sourceComponentId: null, event: null, parameters: {},
      cause: {
        moveId: "set", clauseId: null, effectId: "replace", parentSequence: null,
        rule: { kind: "effectTemplate", id: "replace" },
      },
    };
    expect(() => runEffect(run, replace(null), scope)).toThrow(/when window/);

    const after = state();
    addTemplate(after, "bad", replace(null), { timing: "after" });
    expect(apply(after, setMove()).events[0]?.type).toBe("move.rejected");
  });

  it("uses the last replacement and reports legality correctly", () => {
    const initial = state();
    addTemplate(initial, "first", replace(setName(l("first"))), { order: 0 });
    addTemplate(initial, "last", replace(setName(l("last"))), { order: 1 });
    const replaced = apply(initial, setMove());
    expect(name(replaced.state)).toBe("last");
    expect(replaced.events.find((event) => event.type === "move.replaced")?.payload.replacementEffectId).toBe("last");

    const cancelled = state();
    addTemplate(cancelled, "first", replace(setName(l("first"))), { order: 0 });
    addTemplate(cancelled, "last", replace(null), { order: 1 });
    expect(apply(cancelled, setMove()).events.some((event) => event.type === "move.cancelled")).toBe(true);

    const legalReplacement = state();
    addTemplate(legalReplacement, "replace", replace(setName(l("replacement"))));
    legacyOption(legalReplacement);
    expect(legalMoves(legalReplacement, "s1").map((move) => move.id)).toEqual(["set"]);
    const legalCancellation = state();
    addTemplate(legalCancellation, "cancel", replace(null));
    legacyOption(legalCancellation);
    expect(legalMoves(legalCancellation, "s1")).toEqual([]);
  });

  it("offers an optional cancellation as a legal answer", () => {
    const initial = state();
    addTemplate(initial, "cancel", replace(null), { optional: true });
    const asked = apply(initial, setMove());
    const options = legalMoves(asked.state, asked.state.pendingDecision!.seatId);
    expect(options.map((move) => move.type)).toEqual(["effect.accept"]);
    const cancelled = apply(asked.state, options[0]!);
    expect(cancelled.events.some((event) => event.type === "move.cancelled")).toBe(true);
  });

  it("hides a replacing card in another hand from the mover", () => {
    const initial = state();
    cardInHand(initial);
    initial.project.rulebook.sources.push({ id: "cards", title: "Cards", version: "1", kind: "component" });
    initial.project.componentDefinitions.push({
      ...clone(initial.project.componentDefinitions[0]!), id: "secret-definition", keywords: ["replace"],
    });
    initial.components.push({
      ...clone(initial.components[0]!), id: "secret", definitionId: "secret-definition",
      zoneId: "hand::s2", owner: "s2", attributes: [],
    });
    initial.zones.find((zone) => zone.id === "hand::s2")!.componentIds = ["secret"];
    addTemplate(initial, "replace", replace({ kind: "noop" }), { eventType: "component.move" });
    initial.project.effectTemplates.at(-1)!.sourceId = "cards";

    const result = apply(initial, cardMove());
    const replaced = result.events.find((event) => event.type === "move.replaced")!;
    expect(replaced).toMatchObject({ visibility: "public", viewers: [], cause: { componentId: "secret" } });
    const seen = redactEventsFor(result.events, result.state, "s1");
    expect(seen.some((event) => event.type === "move.replaced")).toBe(true);
    expect(JSON.stringify(seen)).not.toContain("secret");
  });

  it("gives replacement events public visibility", () => {
    const owner = state();
    cardInHand(owner);
    addTemplate(owner, "replace", replace({ kind: "noop" }), { eventType: "component.move" });
    const ownerResult = apply(owner, cardMove());
    expect(ownerResult.events.find((event) => event.type === "move.replaced")).toMatchObject({
      visibility: "public", viewers: [],
    });

    const hidden = state();
    cardInHand(hidden);
    hidden.project.zoneDefinitions.find((zone) => zone.id === "zone-def")!.visibility = "hidden-from-all";
    addTemplate(hidden, "replace", replace({ kind: "noop" }), { eventType: "component.move" });
    const hiddenResult = apply(hidden, cardMove());
    expect(hiddenResult.events.find((event) => event.type === "move.replaced")).toMatchObject({
      visibility: "public", viewers: [],
    });
  });
});
