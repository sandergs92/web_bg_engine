import { describe, expect, it } from "vitest";

import {
  assertValidAttributeValue,
  initializeGame,
  redactEventsFor,
  validateRuleDefinitions,
  viewFor,
} from "../src/index.js";
import { resolveAttributeSet, resolveAttributeTransfer } from "../src/attributes.js";
import { runEffect } from "../src/effects.js";
import type { EffectScope } from "../src/effects.js";
import { createRun } from "../src/runtime.js";
import { cloneState } from "./cloneState.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  Attribute,
  AttributeDefinition,
  AttributeHolder,
  EventCause,
  GameState,
  JsonValue,
  Move,
  Project,
  Seat,
} from "../src/types.js";

const literal = (value: JsonValue) => ({ kind: "literal", value }) as const;

function attribute(
  id: string,
  definitionId: string,
  type: Attribute["type"],
  value: JsonValue,
): Attribute {
  return { id, definitionId, name: definitionId, type, value };
}

function definition(
  id: string,
  type: AttributeDefinition["type"],
  defaultValue: JsonValue,
  optional = false,
): AttributeDefinition {
  return {
    id,
    name: id,
    type,
    defaultValue,
    ...(optional ? { optional: true } : {}),
  };
}

function seats(): Seat[] {
  return [{ id: "s1", kind: "human", displayName: "One", attributes: [] }];
}

function project(): Project {
  const result = expressionState().project;
  result.phases = [];
  delete result.scoring;
  result.zoneDefinitions = [result.zoneDefinitions[0]!];
  result.attributes = [
    definition("empty-number", "number", null, true),
    definition("required-number", "number", 1),
    definition("empty-text", "string", null, true),
    definition("empty-flag", "boolean", null, true),
    definition("json-value", "json", null),
  ];
  result.seatAttributes = [definition("empty-number", "number", null, true)];
  result.componentDefinitions[0]!.attributes = [
    definition("empty-piece", "number", null, true),
    definition("required-piece", "number", 2),
  ];
  result.layouts = [
    {
      id: "layout",
      name: "Layout",
      zones: [
        {
          id: "zone",
          definitionId: "zone-def",
          seatId: null,
          componentIds: ["piece"],
        },
      ],
      components: [
        {
          id: "piece",
          definitionId: "piece",
          zoneId: "zone",
          position: 0,
          cell: null,
          state: null,
          owner: null,
          attributes: [
            attribute("empty-piece", "empty-piece", "number", null),
            attribute("required-piece", "required-piece", "number", 2),
          ],
          childZoneIds: [],
        },
      ],
      setupScript: [],
    },
  ];
  return result;
}

function makeState(): GameState {
  return initializeGame(project(), "layout", seats(), 1, { setup: false }).state;
}

function stateWithNumber(): GameState {
  const state = cloneState(makeState());
  const current = state.attributes.find((candidate) => candidate.definitionId === "empty-number");
  if (current === undefined) throw new Error("Missing empty-number");
  current.value = 3;
  return state;
}

function setMove(holder: AttributeHolder, attributeId: string, value: JsonValue): Move {
  return {
    id: `set-${attributeId}`,
    type: "attribute.set",
    actor: "s1",
    payload: { holder, attributeId, value },
  };
}

function gameValue(state: GameState, id: string): JsonValue {
  const value = state.attributes.find((candidate) => candidate.definitionId === id)?.value;
  if (value === undefined) throw new Error(`Missing ${id}`);
  return value;
}

describe("optional attributes", () => {
  it("accepts null only for optional values, except for JSON values", () => {
    expect(() => assertValidAttributeValue(null, "number", "Value")).toThrow();
    expect(() => assertValidAttributeValue(null, "string", "Value")).toThrow();
    expect(() => assertValidAttributeValue(null, "boolean", "Value")).toThrow();
    expect(() => assertValidAttributeValue(null, "json", "Value")).not.toThrow();
    expect(() => assertValidAttributeValue(null, "number", "Value", true)).not.toThrow();
    expect(() => assertValidAttributeValue(null, "string", "Value", true)).not.toThrow();
    expect(() => assertValidAttributeValue(null, "boolean", "Value", true)).not.toThrow();
  });

  it("initializes optional game, seat, component defaults and overrides", () => {
    const state = makeState();
    expect(gameValue(state, "empty-number")).toBeNull();
    expect(gameValue(state, "empty-text")).toBeNull();
    expect(gameValue(state, "empty-flag")).toBeNull();
    expect(gameValue(state, "json-value")).toBeNull();
    expect(state.seats[0]?.attributes[0]?.value).toBeNull();
    const piece = state.components.find((candidate) => candidate.id === "piece");
    expect(piece?.attributes.find((candidate) => candidate.id === "empty-piece")?.value).toBeNull();
    expect(piece?.attributes.find((candidate) => candidate.id === "required-piece")?.value).toBe(2);
  });

  it("refuses null in required defaults and overrides", () => {
    const requiredGame = project();
    requiredGame.attributes.find((candidate) => candidate.id === "required-number")!.defaultValue =
      null;
    expect(() => initializeGame(requiredGame, "layout", seats(), 1, { setup: false })).toThrow();

    const requiredPiece = project();
    requiredPiece.componentDefinitions[0]!.attributes.find(
      (candidate) => candidate.id === "required-piece",
    )!.defaultValue = null;
    expect(() => initializeGame(requiredPiece, "layout", seats(), 1, { setup: false })).toThrow();

    const requiredOverride = project();
    requiredOverride.layouts[0]!.components[0]!.attributes.find(
      (candidate) => candidate.id === "required-piece",
    )!.value = null;
    expect(() =>
      initializeGame(requiredOverride, "layout", seats(), 1, { setup: false }),
    ).toThrow();
  });

  it("validates the optional flag in authored definitions", () => {
    const invalid = project();
    (invalid.attributes[0] as unknown as { optional: unknown }).optional = "yes";
    expect(() => validateRuleDefinitions(invalid, seats())).toThrow(/optional must be a boolean/);
  });

  it("sets an optional value to null and back with normal change events", () => {
    const state = stateWithNumber();
    const holder: AttributeHolder = { kind: "game" };
    const emptied = resolveAttributeSet(state, setMove(holder, "empty-number", null));
    expect(gameValue(emptied.state, "empty-number")).toBeNull();
    expect(emptied.events[0]?.type).toBe("attribute.changed");
    expect(emptied.events[0]?.payload.value).toBeNull();

    const refilled = resolveAttributeSet(emptied.state, setMove(holder, "empty-number", 8));
    expect(gameValue(refilled.state, "empty-number")).toBe(8);
    const emptiedAgain = resolveAttributeSet(refilled.state, setMove(holder, "empty-number", null));
    expect(gameValue(emptiedAgain.state, "empty-number")).toBeNull();
    expect(emptiedAgain.events[0]?.payload.value).toBeNull();
    expect(() => resolveAttributeSet(state, setMove(holder, "required-number", null))).toThrow();
  });

  it("runs setAttribute effects in both directions", () => {
    const state = expressionState();
    state.project.attributes.push(definition("empty-number", "number", 3, true));
    state.attributes.push(attribute("game-empty", "empty-number", "number", 3));
    const run = createRun("move", state, null, []);
    const cause: EventCause = {
      moveId: "effect",
      clauseId: null,
      effectId: null,
      parentSequence: null,
    };
    const scope: EffectScope = {
      sourceComponentId: null,
      event: null,
      parameters: {},
      cause,
    };
    const node = {
      kind: "setAttribute",
      holder: { kind: "game" },
      attributeId: "empty-number",
    } as const;
    runEffect(run, { ...node, value: literal(null) }, scope);
    runEffect(run, { ...node, value: literal(6) }, scope);
    expect(run.state.attributes.find((candidate) => candidate.id === "game-empty")?.value).toBe(6);
    expect(
      run.events
        .filter((event) => event.type === "attribute.changed")
        .map((event) => event.payload.value),
    ).toEqual([null, 6]);
  });

  it("refuses transfers from an empty optional value", () => {
    const state = stateWithNumber();
    const emptied = resolveAttributeSet(
      state,
      setMove({ kind: "game" }, "empty-number", null),
    ).state;
    const transfer: Move = {
      id: "transfer",
      type: "attribute.transfer",
      actor: "s1",
      payload: {
        fromHolder: { kind: "game" },
        fromAttributeId: "empty-number",
        toHolder: { kind: "seat", seatId: "s1" },
        toAttributeId: "empty-number",
        amount: 1,
      },
    };
    expect(() => resolveAttributeTransfer(emptied, transfer)).toThrow(/safe integer/);
  });

  it("keeps null in player attributes and public change-event projections", () => {
    const state = stateWithNumber();
    const result = resolveAttributeSet(state, setMove({ kind: "game" }, "empty-number", null));
    const event = result.events[0]!;
    expect(
      viewFor(result.state, "s1").attributes.find(
        (candidate) => candidate.definitionId === "empty-number",
      )?.value,
    ).toBeNull();
    expect(redactEventsFor([event], result.state, "s1")[0]?.payload.value).toBeNull();
  });
});
