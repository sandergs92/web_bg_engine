import type { GameEvent, RuleReference } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { eventSentence } from "../src/eventSentences.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { createPlaySession } from "../src/playSession.js";
import { tellStory } from "../src/play/story.js";

const literal = (value: string | number | boolean | null) => ({ kind: "literal", value }) as const;

function namedSession() {
  const session = structuredClone(
    createPlaySession(createDefaultProject(), "layout-default", createDefaultSeats(), 42),
  );
  const project = session.state.project;
  project.attributes.push({ id: "score", name: "Score", type: "number", defaultValue: 0 });
  project.coreActions.push({
    id: "action-1",
    name: "5.1 Play a card",
    condition: literal(true),
    cost: literal(0),
    sourceId: "source",
    moves: [],
    budgetExempt: false,
  });
  project.standingRules.push({
    id: "standing-1",
    name: "Standing Check",
    condition: literal(true),
    effectTemplateId: "effect-1",
    sourceId: "source",
  });
  project.effectTemplates.push({
    id: "effect-1",
    name: "Play effect",
    textPattern: "",
    parameters: {},
    workspace: {},
    compiled: { kind: "noop" },
    sourceId: "source",
  });
  project.derivedValues.push({
    id: "derived-1",
    name: "Derived",
    formula: literal(4),
    sourceId: "source",
  });
  project.phases.push(
    {
      id: "phase-1",
      name: "Turn",
      parentId: null,
      active: null,
      legalMoveIds: [],
      endCondition: null,
      sourceId: "source",
      kind: "turn",
      nextPhaseId: "phase-2",
    },
    {
      id: "phase-2",
      name: "End",
      parentId: null,
      active: null,
      legalMoveIds: [],
      endCondition: null,
      sourceId: "source",
      kind: "end",
      nextPhaseId: null,
    },
  );
  project.scoring = { sourceId: "source", score: literal(0), endReason: "Game over" };
  project.layouts[0]!.setupScript.push({
    id: "setup-1",
    effectTemplateId: "effect-1",
    parameters: {},
  });
  return session;
}

function typed(
  type: string,
  payload: GameEvent["payload"],
  actor: string | null = "s1",
  rule?: RuleReference,
): GameEvent {
  return {
    sequence: 1,
    type,
    actor,
    payload,
    visibility: "public",
    viewers: [],
    cause: {
      moveId: type === "game.initialized" ? null : "move-1",
      clauseId: null,
      effectId: null,
      parentSequence: null,
      ...(rule === undefined ? {} : { rule }),
    },
  };
}

interface Case {
  type: string;
  payload: GameEvent["payload"];
  expected: string;
  actor?: string | null;
  rule?: RuleReference;
}

const cases: Case[] = [
  {
    type: "game.initialized",
    actor: null,
    payload: { layoutId: "layout-default", seed: 42 },
    expected: "System initialized Default layout.",
  },
  {
    type: "move.applied",
    payload: { moveType: "component.move" },
    expected: "Player 1 made a move: component move.",
  },
  {
    type: "move.rejected",
    payload: { moveType: "component.move", reason: "Blocked" },
    expected: "Player 1 could not make a move, component move: Blocked.",
  },
  {
    type: "component.moved",
    payload: { componentId: "token", fromZoneId: "board-pool", toZoneId: "pool" },
    expected: "Player 1 moved Token from board-pool to pool.",
  },
  {
    type: "attribute.changed",
    payload: { holder: { kind: "game" }, attributeId: "score", definitionId: "score", value: 3 },
    expected: "Player 1 changed the game's Score to 3.",
  },
  {
    type: "attribute.transferred",
    payload: {
      fromHolder: { kind: "seat", seatId: "s1" },
      fromAttributeId: "score",
      toHolder: { kind: "seat", seatId: "s2" },
      toAttributeId: "score",
      definitionId: "score",
      amount: 2,
      fromValue: 1,
      toValue: 3,
    },
    expected: "Player 1 transferred 2 Score from Player 1 to Player 2.",
  },
  {
    type: "zone.shuffled",
    payload: { zoneId: "pool", order: ["token", "card"] },
    expected: "Player 1 shuffled pool: Token, Café 東京.",
  },
  {
    type: "move.cancelled",
    payload: { moveId: "move-1", cancelled: true, replacementEffectId: null },
    expected: "Player 1 cancelled move.",
  },
  {
    type: "move.replaced",
    payload: { moveId: "move-1", cancelled: false, replacementEffectId: "effect-1" },
    expected: "Player 1 replaced move.",
  },
  {
    type: "window.opened",
    payload: {
      windowId: "w",
      windowName: "Before move",
      timing: "when",
      moveType: "component.move",
    },
    expected: "Player 1 when window opened: Before move.",
  },
  {
    type: "window.closed",
    payload: {
      windowId: "w",
      windowName: "Before move",
      timing: "when",
      moveType: "component.move",
    },
    expected: "Player 1 when window closed: Before move.",
  },
  {
    type: "effect.queued",
    payload: {
      effectId: "effect-1",
      clauseId: null,
      templateId: "effect-1",
      optional: false,
      order: 0,
      answer: null,
    },
    expected: "Player 1 effect queued: Play effect.",
  },
  {
    type: "effect.resolved",
    payload: {
      effectId: "effect-1",
      clauseId: null,
      templateId: "effect-1",
      optional: false,
      order: 0,
      answer: "forced",
    },
    expected: "Player 1 effect resolved: Play effect (answer: forced).",
  },
  {
    type: "decision.prompted",
    payload: { decisionId: "d", seatId: "s2", prompt: "Choose", required: true },
    expected: "Player 2 was asked a required question: Choose",
  },
  {
    type: "decision.answered",
    payload: { decisionId: "d", seatId: "s1", moveType: "component.move", declined: false },
    expected: "Player 1 answered: component move.",
  },
  {
    type: "action.taken",
    payload: { actionId: "action-1", budgetExempt: false },
    expected: "Player 1 took the action 5.1 Play a card.",
  },
  {
    type: "phase.requested",
    payload: { phaseId: "phase-1", nextPhaseId: "phase-2" },
    expected: "Player 1 requested a phase change from Turn to End.",
  },
  {
    type: "phase.exited",
    payload: { phaseId: "phase-1", kind: "turn", nextPhaseId: "phase-2" },
    expected: "Player 1 exited phase Turn.",
  },
  {
    type: "phase.entered",
    payload: { phaseId: "phase-2", kind: "end", nextPhaseId: null },
    expected: "Player 1 entered phase End.",
  },
  {
    type: "turn.changed",
    payload: { previous: 1, turn: 2 },
    expected: "Player 1 changed turn from 1 to 2.",
  },
  {
    type: "standingRule.checked",
    payload: { ruleId: "standing-1", matched: true, iteration: 1 },
    rule: { kind: "standingRule", id: "standing-1" },
    expected: "Player 1 checked Standing Check: matched, iteration 1.",
  },
  {
    type: "modifier.started",
    payload: { modifierId: "m", ruleId: "action-1", sourceId: "token" },
    rule: { kind: "modifier", id: "m" },
    expected: "Player 1 modifier started for 5.1 Play a card (Token).",
  },
  {
    type: "modifier.ended",
    payload: { modifierId: "m", ruleId: "action-1", sourceId: "token" },
    rule: { kind: "modifier", id: "m" },
    expected: "Player 1 modifier ended for 5.1 Play a card (Token).",
  },
  {
    type: "derived.changed",
    payload: { derivedValueId: "derived-1", seatId: null, value: 4 },
    expected: "Player 1 Derived changed to 4.",
  },
  {
    type: "score.changed",
    payload: { seatId: "s1", previous: 0, value: 3 },
    rule: { kind: "scoring", id: "source" },
    expected: "Player 1's score changed from 0 to 3 (Scoring).",
  },
  {
    type: "game.ended",
    payload: {
      reason: "Game over",
      ranking: ["s1", "s2"],
      ranks: { s1: 1, s2: 2 },
      results: { s1: "win", s2: "loss" },
    },
    rule: { kind: "scoring", id: "source" },
    expected:
      "Game ended: Game over. Ranking: Player 1, Player 2. Results: Player 1 win, Player 2 loss (Scoring).",
  },
];

describe("named event sentences", () => {
  it.each(cases)("$type", ({ type, payload, expected, actor = "s1", rule }) => {
    const session = namedSession();
    expect(eventSentence(session.state, typed(type, payload, actor, rule))).toBe(expected);
  });

  it("uses a hidden-component sentence without revealing the card", () => {
    const session = namedSession();
    const result = eventSentence(
      session.state,
      typed("component.moved", {
        componentId: null,
        fromZoneId: "hand::s2",
        toZoneId: "pool",
        position: null,
        cell: null,
      }),
    );
    expect(result).toBe("A hidden component moved from Player 2's hand to pool.");
    expect(result).not.toContain("Café");
  });

  it("names a setup rule from its effect template", () => {
    const session = namedSession();
    const result = eventSentence(
      session.state,
      typed(
        "attribute.changed",
        {
          holder: { kind: "game" },
          attributeId: "score",
          definitionId: "score",
          value: 1,
        },
        "s1",
        { kind: "setupStep", id: "setup-1" },
      ),
    );
    expect(result).toContain("Play effect");
  });
});

describe("complete debug event sentences", () => {
  function legacy(
    type: string,
    payload: GameEvent["payload"],
    actor: string | null = "s1",
    moveId: string | null = "move-1",
  ): GameEvent {
    const base = typed(type, payload, actor);
    return { ...base, cause: { ...base.cause, moveId } };
  }

  it("formats the legacy event-only view used by the debug drawer", () => {
    expect(eventSentence(legacy("game.initialized", { layoutId: "layout-default" }, null))).toBe(
      "System initialized layout layout-default.",
    );
    expect(eventSentence(legacy("move.applied", { moveType: "component.move" }))).toBe(
      "s1 applied component.move (move-1).",
    );
    expect(
      eventSentence(legacy("move.rejected", { moveType: "component.move", reason: "Blocked" })),
    ).toBe("s1 rejected component.move: Blocked.");
    expect(
      eventSentence(
        legacy("component.moved", { componentId: "token", fromZoneId: "deck", toZoneId: "pool" }),
      ),
    ).toBe("s1 moved token from deck to pool.");
    expect(
      eventSentence(legacy("attribute.changed", { attributeId: "score", value: { current: 3 } })),
    ).toBe('s1 changed score to {"current":3}.');
    expect(
      eventSentence(legacy("attribute.transferred", { amount: 2, definitionId: "coins" })),
    ).toBe("s1 transferred 2 coins.");
    expect(eventSentence(legacy("zone.shuffled", { zoneId: "deck" }))).toBe("s1 shuffled deck.");
    expect(eventSentence(legacy("move.cancelled", {}, "s1", "move-7"))).toBe(
      "s1 cancelled move move-7.",
    );
    expect(eventSentence(legacy("move.replaced", {}, "s1", "move-7"))).toBe(
      "s1 replaced move move-7.",
    );
  });

  it("accepts state and roll events without requiring new editor wording", () => {
    const session = namedSession();
    const nextSequence = (session.events.at(-1)?.sequence ?? 0) + 1;
    const stateEvent = {
      ...typed("component.stateChanged", {
        componentId: "card",
        previous: null,
        state: "up",
      }),
      sequence: nextSequence,
    };
    const rollEvent = {
      ...typed("component.rolled", {
        componentId: "card",
        previous: "up",
        state: "down",
        value: null,
      }),
      sequence: nextSequence + 1,
    };
    const events = [...session.events, stateEvent, rollEvent];
    expect(() => tellStory(session.state, events, null)).not.toThrow();
    expect(() => eventSentence(session.state, stateEvent)).not.toThrow();
    expect(() => eventSentence(session.state, rollEvent)).not.toThrow();
  });

  it("uses the default sentence and actor/move fallbacks", () => {
    expect(eventSentence(legacy("custom.event", {}, null, null))).toBe(
      "System triggered custom.event (system)",
    );
    expect(eventSentence(legacy("custom.event", {}, "s1", "move-9"))).toBe(
      "s1 triggered custom.event (move-9)",
    );
  });
});
