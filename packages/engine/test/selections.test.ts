import { describe, expect, it } from "vitest";

import {
  allSelections,
  apply,
  createGenerator,
  possibleMoves,
  randomSelection,
  replayMoves,
  validateRuleDefinitions,
  viewFor,
} from "../src/index.js";
import { legalMoves } from "../src/legal.js";
import { cloneState } from "./cloneState.js";
import { chooseByRollout } from "./rolloutPlayer.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  Attribute,
  CoreActionMove,
  EffectNode,
  Expression,
  GameState,
  JsonValue,
  Move,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function attribute(
  id: string,
  definitionId: string,
  type: Attribute["type"],
  value: JsonValue,
): Attribute {
  return { id, definitionId, name: definitionId, type, value };
}

const choiceEffect: EffectNode = {
  kind: "setAttribute",
  holder: { kind: "game" },
  attributeId: "chosen",
  value: { kind: "eventPayload", path: ["keep"] },
};

const defaultMove: CoreActionMove = {
  type: "custom.choose",
  payload: { mode: l("choose") },
  select: {
    field: "keep",
    of: { kind: "components", zoneId: l("zone") },
    minimum: l(1),
    maximum: l(2),
    initial: l(["pawn"]),
    label: "Keep",
  },
};

function addThird(state: GameState): void {
  state.components.push({
    id: "third",
    definitionId: "piece",
    zoneId: "zone",
    position: 2,
    cell: null,
    state: null,
    owner: null,
    attributes: [],
    childZoneIds: [],
  });
  state.zones.find((zone) => zone.id === "zone")!.componentIds.push("third");
}

function makeState(move: CoreActionMove = defaultMove, effect?: EffectNode): GameState {
  const state = expressionState();
  delete state.project.scoring;
  state.project.phases = [];
  state.phasePointer = null;
  state.project.coreActions = [
    {
      id: "choose",
      name: "Choose",
      condition: l(true),
      cost: l(0),
      effectTemplateId: effect === undefined ? null : "effect",
      sourceId: "source",
      moves: [move],
      budgetExempt: false,
    },
  ];
  state.project.effectTemplates =
    effect === undefined
      ? []
      : [
          {
            id: "effect",
            name: "Effect",
            textPattern: "",
            parameters: {},
            workspace: {},
            compiled: effect,
            sourceId: "source",
          },
        ];
  state.project.attributes.push({ id: "chosen", name: "Chosen", type: "json", defaultValue: null });
  state.attributes.push(attribute("game-chosen", "chosen", "json", null));
  addThird(state);
  return state;
}

function offered(state: GameState): Move {
  const move = possibleMoves(state, "s1")[0];
  if (move === undefined) throw new Error("Missing offered move");
  return move;
}

function chosen(state: GameState): JsonValue {
  return state.attributes.find((candidate) => candidate.definitionId === "chosen")?.value ?? null;
}

function withChoice(move: Move, ids: JsonValue[]): Move {
  return { ...move, payload: { ...move.payload, keep: ids } };
}

function expectRejected(state: GameState, move: Move): void {
  const result = apply(state, move);
  expect(result.events.some((event) => event.type === "move.rejected")).toBe(true);
  expect(chosen(result.state)).toBeNull();
}

function addHidden(state: GameState): void {
  const zone = state.project.zoneDefinitions[0]!;
  state.project.zoneDefinitions.push({ ...zone, id: "hidden-def", visibility: "hidden-from-all" });
  state.zones.push({
    id: "hidden",
    definitionId: "hidden-def",
    seatId: null,
    componentIds: ["secret"],
  });
  state.components.push({
    id: "secret",
    definitionId: "piece",
    zoneId: "hidden",
    position: 0,
    cell: null,
    state: null,
    owner: null,
    attributes: [],
    childZoneIds: [],
  });
}

describe("choosing several pieces", () => {
  it("offers one move with concrete selection data and the proposed IDs", () => {
    const move = offered(makeState());
    expect(move.select).toEqual({
      field: "keep",
      of: ["card", "pawn", "third"],
      minimum: 1,
      maximum: 2,
      label: "Keep",
    });
    expect(move.payload.keep).toEqual(["pawn"]);
    expect("initial" in (move.select ?? {})).toBe(false);
  });

  it("validates the authored selection shape and payload field", () => {
    const state = makeState();
    expect(() => validateRuleDefinitions(state.project, state.seats)).not.toThrow();
    const conflict = copy(state);
    conflict.project.coreActions[0]!.moves[0]!.select!.field = "mode";
    expect(() => validateRuleDefinitions(conflict.project, conflict.seats)).toThrow(/payload/);
    const unknown = copy(state);
    (unknown.project.coreActions[0]!.moves[0]!.select as unknown as Record<string, unknown>).extra =
      true;
    expect(() => validateRuleDefinitions(unknown.project, unknown.seats)).toThrow(
      /Unknown move selection/,
    );
  });

  it("rejects a wrong field, unknown IDs, duplicates, and wrong counts", () => {
    const state = makeState();
    const move = offered(state);
    expectRejected(state, {
      ...move,
      select: { ...move.select!, field: "other" },
      payload: { ...move.payload, other: ["card"] },
    });
    expectRejected(state, withChoice(move, ["missing"]));
    expectRejected(state, withChoice(move, ["card", "card"]));
    expectRejected(state, withChoice(move, []));
    expectRejected(state, withChoice(move, ["card", "pawn", "third"]));
  });

  it("accepts another order but gives the effect the order of `of`", () => {
    const state = makeState(defaultMove, choiceEffect);
    const result = apply(state, withChoice(offered(state), ["third", "card"]));
    expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
    expect(chosen(result.state)).toEqual(["card", "third"]);
  });

  it("accepts a content-only player move and normalizes its selection", () => {
    const state = makeState(defaultMove, choiceEffect);
    const sent = withChoice(offered(state), ["third", "card"]);
    const { select: _select, ...contentOnly } = sent;
    void _select;
    const result = apply(state, contentOnly);
    expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
    expect(chosen(result.state)).toEqual(["card", "third"]);
  });

  it("rejects a choice that is stale after the state changes", () => {
    const state = makeState(defaultMove, choiceEffect);
    const sent = withChoice(offered(state), ["third", "card"]);
    const stale = cloneState(state);
    stale.zones.find((zone) => zone.id === "zone")!.componentIds = stale.zones
      .find((zone) => zone.id === "zone")!
      .componentIds.filter((id) => id !== "third");
    stale.zones.find((zone) => zone.id === "hand::s1")!.componentIds = ["third"];
    stale.components.find((component) => component.id === "third")!.zoneId = "hand::s1";
    expectRejected(stale, sent);
  });

  it("does not offer a selection with fewer pieces than its minimum", () => {
    const move: CoreActionMove = {
      ...defaultMove,
      select: { ...defaultMove.select!, of: l(["card"]), minimum: l(2), maximum: l(2) },
    };
    expect(possibleMoves(makeState(move), "s1")).toEqual([]);
  });

  it("uses the first minimum pieces when the proposed choice is not allowed", () => {
    const move: CoreActionMove = {
      ...defaultMove,
      select: { ...defaultMove.select!, initial: l(["missing"]) },
    };
    const state = makeState(move, choiceEffect);
    expect(offered(state).payload.keep).toEqual(["missing"]);
    const legal = legalMoves(state, "s1");
    expect(legal).toHaveLength(1);
    expect(legal[0]!.payload.keep).toEqual(["card"]);
    expect(chosen(apply(state, legal[0]!).state)).toEqual(["card"]);
  });

  it("keeps the player's original move in a suspended continuation", () => {
    const promptEffect: EffectNode = {
      kind: "prompt",
      seatId: l("s1"),
      prompt: "Choose",
      required: true,
      options: [{ type: "custom.choice", payload: {} }],
    };
    const state = makeState(defaultMove, promptEffect);
    const sent = withChoice(offered(state), ["third", "card"]);
    const first = apply(state, sent);
    expect(first.state.pendingDecision?.continuation?.move).toEqual(sent);
  });

  it("supports selections in prompt options and preserves the sent answer for replay", () => {
    const promptEffect: EffectNode = {
      kind: "prompt",
      seatId: l("s1"),
      prompt: "Choose",
      required: true,
      options: [{ ...defaultMove, type: "custom.choice" }],
      then: {
        ...choiceEffect,
        value: { kind: "answer", path: ["keep"] },
      },
    };
    const state = makeState({ type: "custom.start", payload: {} }, promptEffect);
    const start = offered(state);
    const first = apply(state, start);
    const option = first.state.pendingDecision!.options[0]!;
    expect(option.select?.of).toEqual(["card", "pawn", "third"]);
    const answer = withChoice(option, ["third", "card"]);
    const second = apply(first.state, answer);
    expect(chosen(second.state)).toEqual(["card", "third"]);
    const events = [...first.events, ...second.events];
    expect(replayMoves(state, [start, answer], events)).toEqual({
      state: second.state,
      events,
    });
  });

  it("does not offer or expose a core-action selection naming a hidden piece", () => {
    const move: CoreActionMove = {
      ...defaultMove,
      select: { ...defaultMove.select!, of: l(["card", "secret"]) },
    };
    const state = makeState(move);
    addHidden(state);
    expect(possibleMoves(state, "s1")).toEqual([]);
    const view = viewFor(state, "s1");
    expect(view.legalMoves).toEqual([]);
    expect(view.components.some((component) => component.id === "secret")).toBe(false);
  });

  it("tells other players nothing about a choice of hidden pieces, not even that it exists", () => {
    const state = makeState({
      ...defaultMove,
      select: { ...defaultMove.select!, of: l(["secret"]), minimum: l(0), maximum: l(0) },
    });
    addHidden(state);
    const hidden = state.project.zoneDefinitions.find((zone) => zone.id === "hidden-def")!;
    hidden.visibility = "owner-only";
    hidden.owner = "s1";
    state.project.derivedValues.push({
      id: "can-move",
      name: "Can move",
      sourceId: state.project.rulebook.sources[0]!.id,
      formula: { kind: "hasLegalMove", seatId: l("s1") },
    });
    expect(viewFor(state, "s1").derivedValues).toHaveProperty("can-move");
    expect(viewFor(state, "s2").derivedValues).not.toHaveProperty("can-move");
  });

  it("lets the rollout player compare concrete selections", () => {
    const state = makeState(defaultMove, choiceEffect);
    const result = chooseByRollout(state, createGenerator(9), { rollouts: 1, depth: 1 });
    expect(result.move.select).toBeDefined();
    expect(allSelections(result.move)).toHaveLength(6);
  });

  it("lists all allowed subsets and chooses each with even chance", () => {
    const move = offered(
      makeState({
        ...defaultMove,
        select: {
          ...defaultMove.select!,
          minimum: l(0),
          maximum: l(1),
          initial: l([]),
        },
      }),
    );
    const choices = allSelections(move);
    expect(choices).toHaveLength(4);
    expect(choices.map((choice) => choice.payload.keep)).toEqual([
      [],
      ["card"],
      ["pawn"],
      ["third"],
    ]);
    let random = createGenerator(42);
    const input = random;
    const original = createGenerator(42);
    const counts = new Map<string, number>();
    for (let index = 0; index < 6000; index += 1) {
      const selected = randomSelection(move, random);
      const key = JSON.stringify(selected.move.payload.keep);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      random = selected.state;
    }
    expect(input).toEqual(original);
    for (const choice of choices) {
      const count = counts.get(JSON.stringify(choice.payload.keep)) ?? 0;
      expect(count).toBeGreaterThanOrEqual(1200);
      expect(count).toBeLessThanOrEqual(1800);
    }
  });

  it("draws every allowed choice of five pieces about equally often", () => {
    const of = ["a", "b", "c", "d", "e"];
    const move: Move = {
      id: "m",
      type: "keep",
      actor: "s1",
      payload: { keep: [] },
      select: { field: "keep", of, minimum: 0, maximum: 4 },
    };
    const counts = new Map(
      allSelections(move).map((choice) => [JSON.stringify(choice.payload.keep), 0]),
    );
    expect(counts.size).toBe(31);
    let random = createGenerator(5);
    for (let index = 0; index < 31_000; index += 1) {
      const drawn = randomSelection(move, random);
      const key = JSON.stringify(drawn.move.payload.keep);
      expect(counts.has(key)).toBe(true);
      counts.set(key, counts.get(key)! + 1);
      random = drawn.state;
    }
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(850);
      expect(count).toBeLessThan(1150);
    }
  });

  it("draws from many pieces without listing the choices", () => {
    const of = Array.from({ length: 80 }, (_, index) => `card-${index}`);
    const move: Move = {
      id: "m",
      type: "keep",
      actor: "s1",
      payload: { keep: [] },
      select: { field: "keep", of, minimum: 3, maximum: 60 },
    };
    let random = createGenerator(5);
    // Listing them would never end, so finishing at all is the proof.
    for (let index = 0; index < 50; index += 1) {
      const drawn = randomSelection(move, random);
      const keep = drawn.move.payload.keep as string[];
      expect(keep.length).toBeGreaterThanOrEqual(3);
      expect(keep.length).toBeLessThanOrEqual(60);
      random = drawn.state;
    }
  });
});
