import { describe, expect, it } from "vitest";

import { apply } from "../src/apply.js";
import { availableActions } from "../src/core-actions.js";
import { legalMoves } from "../src/legal.js";
import { replayMoves } from "../src/replay.js";
import type {
  CoreActionDefinition,
  EffectNode,
  EffectTemplateDefinition,
  EffectHolder,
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

function action(id: string, overrides: Partial<CoreActionDefinition> = {}): CoreActionDefinition {
  return {
    id, name: id, condition: l(true), cost: l(0), sourceId: "source",
    moves: [{ type: "custom.play", payload: { value: l(id) } }],
    budgetExempt: false,
    ...overrides,
  };
}

function stateWith(actions: CoreActionDefinition[], phases = true): GameState {
  const state = expressionState();
  delete state.project.scoring;
  state.project.coreActions = actions;
  if (!phases) {
    state.project.phases = [];
    state.phasePointer = null;
    return state;
  }
  state.project.phases = [{
    ...state.project.phases[0]!,
    active: l(["s1", "s2"]),
    legalMoveIds: actions.map((candidate) => candidate.id),
    kind: "phase",
  }];
  state.phasePointer = "phase";
  return state;
}

function offered(state: GameState, index = 0): Move {
  return availableActions(state, "s1")[index]!.moves[0]!;
}

function template(
  id: string,
  compiled: EffectNode,
  options: { parameters?: JsonObject; trigger?: TriggerDefinition } = {},
): EffectTemplateDefinition {
  return {
    id, name: id, textPattern: "", parameters: options.parameters ?? {}, workspace: {},
    compiled, sourceId: "source", ...(options.trigger === undefined ? {} : { trigger: options.trigger }),
  };
}

function setName(value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value };
}

function setRound(value: Expression): EffectNode {
  return { kind: "setAttribute", holder: { kind: "game" }, attributeId: "round", value };
}

function ensureScore(state: GameState, seatId?: string, value = 0): void {
  if (!state.project.attributes.some((attribute) => attribute.id === "score")) {
    state.project.attributes.push({ id: "score", name: "Score", type: "number", defaultValue: 0 });
  }
  if (seatId === undefined) {
    if (!state.attributes.some((attribute) => attribute.id === "game-score")) {
      state.attributes.push({ id: "game-score", definitionId: "score", name: "Score", type: "number", value: 5 });
    }
    return;
  }
  const seat = state.seats.find((candidate) => candidate.id === seatId)!;
  if (!seat.attributes.some((attribute) => attribute.id === "seat-score")) {
    seat.attributes.push({ id: "seat-score", definitionId: "score", name: "Score", type: "number", value });
  }
}

function transferCost(from: "game" | "s1", to: "s1" | "s2", amount: number): EffectNode {
  const holder = (seat: "game" | "s1" | "s2"): EffectHolder =>
    seat === "game" ? { kind: "game" } : { kind: "seat", seatId: l(seat) };
  return {
    kind: "transferAttribute",
    fromHolder: holder(from),
    fromAttributeId: "score",
    toHolder: holder(to),
    toAttributeId: "score",
    amount: l(amount),
  };
}

function value(state: GameState, id: string): JsonValue {
  return state.attributes.find((attribute) => attribute.id === id)?.value ?? null;
}

function seatValue(state: GameState, seatId: string): JsonValue {
  return state.seats.find((seat) => seat.id === seatId)?.attributes.find((attribute) => attribute.id === "seat-score")?.value ?? null;
}

describe("core actions in the move transaction", () => {
  it("runs cost, primitive, action bookkeeping and effect in order with core-action causes", () => {
    const initial = stateWith([action("play", {
      moves: [{
        type: "attribute.set",
        payload: { holder: l({ kind: "game" }), attributeId: l("game-round"), value: l(4) },
      }],
      effectTemplateId: "action-effect",
    })]);
    initial.project.effectTemplates.push(template("action-effect", setName(l("done"))));
    const move = { ...offered(initial), id: "content-match" };
    const result = apply(initial, move);

    expect(result.events.map((event) => event.type)).toEqual([
      "window.opened", "window.closed", "move.applied", "attribute.changed",
      "action.taken", "attribute.changed", "window.opened", "window.closed",
    ]);
    expect(result.events.every((event) => event.cause.rule?.kind === "coreAction" && event.cause.rule.id === "play")).toBe(true);
    expect(result.events.find((event) => event.type === "move.applied")?.visibility).toBe("public");
    expect(result.events.find((event) => event.type === "attribute.changed" && event.payload.value === "done")?.cause)
      .toMatchObject({ rule: { kind: "coreAction", id: "play" }, effectId: "action-effect" });
    expect(value(result.state, "game-round")).toBe(4);
    expect(value(result.state, "game-name")).toBe("done");
    expect(replayMoves(initial, [move], result.events)).toEqual(result);
  });

  it("pays costs to the bank, another seat, and a zone", () => {
    const bank = stateWith([action("bank", { cost: l(1), costEffect: transferCost("game", "s1", 1) })]);
    ensureScore(bank);
    ensureScore(bank, "s1");
    const bankResult = apply(bank, offered(bank));
    expect(value(bankResult.state, "game-score")).toBe(4);
    expect(seatValue(bankResult.state, "s1")).toBe(1);

    const other = stateWith([action("other", { cost: l(2), costEffect: transferCost("s1", "s2", 2) })]);
    ensureScore(other, "s1", 5);
    ensureScore(other, "s2", 2);
    const otherResult = apply(other, offered(other));
    expect(seatValue(otherResult.state, "s1")).toBe(3);
    expect(seatValue(otherResult.state, "s2")).toBe(4);

    const zone = stateWith([action("zone", {
      cost: l(1),
      costEffect: { kind: "moveComponent", componentId: l("card"), toZoneId: l("hand::s1"), position: null, cell: null },
    })]);
    const zoneResult = apply(zone, offered(zone));
    expect(zoneResult.state.components.find((component) => component.id === "card")?.zoneId).toBe("hand::s1");
    expect(zoneResult.state.zones.find((candidate) => candidate.id === "hand::s1")?.componentIds).toContain("card");
    for (const result of [bankResult, otherResult, zoneResult]) {
      expect(result.events.find((event) => event.type === "attribute.transferred" || event.type === "component.moved")?.cause.rule)
        .toEqual({ kind: "coreAction", id: expect.any(String) });
    }
  });

  it("rejects an unaffordable cost without changing game data and omits it from legalMoves", () => {
    const initial = stateWith([action("expensive", { cost: l(6), costEffect: transferCost("game", "s1", 6) })]);
    ensureScore(initial);
    ensureScore(initial, "s1");
    const before = clone(initial);
    const move = offered(initial);

    expect(legalMoves(initial, "s1")).toEqual([]);
    const result = apply(initial, move);
    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(result.events[0]?.payload.reason).toBe("insufficient");
    expect(result.state.attributes).toEqual(before.attributes);
    expect(result.state.seats).toEqual(before.seats);
    expect(result.state.components).toEqual(before.components);
    expect(result.state.zones).toEqual(before.zones);
    expect(initial).toEqual(before);
  });

  it("lets a custom effect read the synthetic move payload and its own parameters", () => {
    const initial = stateWith([action("custom", {
      moves: [{ type: "custom.play", payload: { value: l("hello") } }],
      effectTemplateId: "action-effect",
    })]);
    initial.project.effectTemplates.push(template("action-effect", {
      kind: "sequence",
      nodes: [setName({ kind: "eventPayload", path: ["value"] }), setRound({ kind: "parameter", name: "amount" })],
    }, {
      parameters: { amount: 4 },
      // Running the template directly does not look at its trigger.
      trigger: { eventType: "other.move", timing: "when", optional: false, order: 0 },
    }));
    const result = apply(initial, offered(initial));
    expect(value(result.state, "game-name")).toBe("hello");
    expect(value(result.state, "game-round")).toBe(4);
    expect(result.events.find((event) => event.type === "attribute.changed" && event.payload.value === "hello")?.cause)
      .toMatchObject({ effectId: "action-effect", rule: { kind: "coreAction", id: "custom" } });
  });

  it("rolls back the cost when the action effect fails", () => {
    const initial = stateWith([action("failing", {
      cost: l(1), costEffect: transferCost("game", "s1", 1), effectTemplateId: "failing-effect",
    })]);
    ensureScore(initial);
    ensureScore(initial, "s1");
    initial.project.effectTemplates.push(template("failing-effect", setRound(l(1.5))));
    const before = clone(initial);
    const result = apply(initial, offered(initial));
    expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
    expect(value(result.state, "game-score")).toBe(5);
    expect(seatValue(result.state, "s1")).toBe(0);
    expect(initial).toEqual(before);
  });

  it("suspends for an action-effect prompt and replays the answered move", () => {
    const initial = stateWith([action("prompted", { effectTemplateId: "action-effect" })]);
    initial.project.effectTemplates.push(template("action-effect", {
      kind: "prompt", seatId: l("s1"), prompt: "Choose", required: true,
      options: [{ type: "choice", payload: { value: l("chosen") } }],
      then: setName({ kind: "answer", path: ["value"] }),
    }));
    const move = offered(initial);
    const first = apply(initial, move);
    expect(first.state.pendingDecision?.prompt).toBe("Choose");
    expect(first.events.some((event) => event.type === "action.taken")).toBe(true);
    const answer = first.state.pendingDecision!.options[0]!;
    const second = apply(first.state, answer);
    expect(value(second.state, "game-name")).toBe("chosen");
    expect(second.state.pendingDecision).toBeNull();
    const events = [...first.events, ...second.events];
    expect(replayMoves(initial, [move, answer], events)).toEqual({ state: second.state, events });
  });

  it("skips the scratch probe for a cost prompt and resumes the real cost", () => {
    const initial = stateWith([action("cost-prompt", {
      cost: l(1),
      costEffect: {
        kind: "sequence",
        nodes: [{
          kind: "prompt", seatId: l("s1"), prompt: "Pay", required: true,
          options: [{ type: "choice", payload: { value: l("pay") } }],
          then: transferCost("game", "s1", 1),
        }],
      },
    })]);
    ensureScore(initial);
    ensureScore(initial, "s1");
    const move = offered(initial);
    const first = apply(initial, move);
    expect(first.state.pendingDecision?.prompt).toBe("Pay");
    expect(first.events.some((event) => event.type === "action.taken")).toBe(false);
    const answer = first.state.pendingDecision!.options[0]!;
    const second = apply(first.state, answer);
    expect(value(second.state, "game-score")).toBe(4);
    expect(seatValue(second.state, "s1")).toBe(1);
    const events = [...first.events, ...second.events];
    expect(replayMoves(initial, [move, answer], events)).toEqual({ state: second.state, events });
  });

  it("does not pay or take an action when its when window replaces it", () => {
    const initial = stateWith([action("replaceable", {
      cost: l(1), costEffect: transferCost("game", "s1", 1), effectTemplateId: "action-effect",
    })]);
    ensureScore(initial);
    ensureScore(initial, "s1");
    initial.project.effectTemplates.push(
      template("replace", { kind: "replaceEvent", effect: setName(l("replacement")) }, {
        trigger: { eventType: "custom.play", timing: "when", optional: false, order: 0 },
      }),
      template("action-effect", setName(l("wrong"))),
    );
    const result = apply(initial, offered(initial));
    expect(value(result.state, "game-score")).toBe(5);
    expect(seatValue(result.state, "s1")).toBe(0);
    expect(value(result.state, "game-name")).toBe("replacement");
    expect(result.events.some((event) => event.type === "action.taken")).toBe(false);
    expect(result.events.some((event) => event.type === "move.applied")).toBe(false);
    expect(result.events.filter((event) => event.type === "window.opened")).toHaveLength(2);
  });

  it("rejects forged payloads and unsupported custom moves", () => {
    const initial = stateWith([action("expected")]);
    const move = offered(initial);
    const forged = apply(initial, { ...move, payload: { value: "forged" } });
    expect(forged.events[0]).toMatchObject({ type: "move.rejected", payload: { reason: "Move is not available." } });

    const manual = stateWith([], false);
    const custom = apply(manual, { id: "custom", type: "custom.play", actor: "s1", payload: {} });
    expect(custom.events[0]).toMatchObject({ type: "move.rejected", payload: { reason: "Unsupported move type." } });
  });

  it("counts actions taken through apply against the phase budget", () => {
    const initial = stateWith([action("once")]);
    initial.project.phases[0]!.actionBudget = 1;
    const move = offered(initial);
    const first = apply(initial, move);
    expect(first.events.some((event) => event.type === "action.taken")).toBe(true);
    expect(legalMoves(first.state, "s1")).toEqual([]);
    const second = apply(first.state, { ...move, id: "second" });
    expect(second.events[0]).toMatchObject({ type: "move.rejected", payload: { reason: "Move is not available." } });
  });

  it("returns exactly the available moves accepted by apply, including prompt suspension", () => {
    const initial = stateWith([
      action("valid"),
      action("prompted", { effectTemplateId: "prompt-effect" }),
    ]);
    initial.project.effectTemplates.push(template("prompt-effect", {
      kind: "prompt", seatId: l("s1"), prompt: "Choose", required: true,
      options: [{ type: "choice", payload: { value: l("yes") } }],
    }));
    const available = availableActions(initial, "s1").flatMap((entry) => entry.moves);
    const legal = legalMoves(initial, "s1");
    const accepted = available.filter((move) => {
      const result = apply(initial, move);
      return !result.events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
    });
    expect(legal).toEqual(accepted);
    expect(legal.map((move) => move.id)).toEqual(["valid:0", "prompted:0"]);
  });
});
