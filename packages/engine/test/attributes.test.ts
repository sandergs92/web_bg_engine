import { describe, expect, it } from "vitest";

import {
  resolveAttributeSet,
  resolveAttributeTransfer,
} from "../src/attributes.js";
import { initializeGame } from "../src/index.js";
import { cloneState } from "./cloneState.js";
import type {
  Attribute,
  AttributeDefinition,
  AttributeHolder,
  AttributeType,
  ComponentDefinition,
  ComponentInstance,
  GameState,
  JsonValue,
  Move,
  Project,
  Seat,
  ZoneDefinition,
} from "../src/types.js";

function definition(
  id: string,
  type: AttributeType,
  defaultValue: JsonValue,
): AttributeDefinition {
  return { id, name: id, type, defaultValue };
}

function attribute(
  id: string,
  definitionId: string,
  type: AttributeType,
  value: JsonValue,
): Attribute {
  return { id, definitionId, name: id, type, value };
}

function componentDefinition(
  id: string,
  attributes: AttributeDefinition[],
): ComponentDefinition {
  return {
    id,
    type: id === "card-def" ? "card" : "token",
    size: { width: 10, height: 10 },
    quantity: null,
    states: [],
    attributes,
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function zoneDefinition(
  id: string,
  type: ZoneDefinition["type"],
  visibility: ZoneDefinition["visibility"] = "public",
  perSeat = false,
  owner: string | null = null,
): ZoneDefinition {
  return {
    id,
    name: id,
    type,
    shape: { kind: "rectangle", x: 0, y: 0, width: 20, height: 20 },
    host: { kind: "table" },
    perSeat,
    roleGranted: null,
    visibility,
    owner,
    adjacency: [],
  };
}

function componentInstance(
  id: string,
  definitionId: string,
  zoneId: string,
  owner: string | null = null,
  attributes: Attribute[] = [],
): ComponentInstance {
  return {
    id,
    definitionId,
    zoneId,
    position: 0,
    cell: null,
    state: null,
    owner,
    attributes,
    childZoneIds: [],
  };
}

function makeProject(): Project {
  return {
    id: "project",
    name: "Attribute test project",
    description: "Attribute initialization and transactions",
    table: {
      width: 200,
      height: 100,
      snapGrid: { width: 10, height: 10 },
    },
    rulebook: { markdown: "# Rules", version: "1", sources: [] },
    componentDefinitions: [
      componentDefinition("card-def", [
        definition("rank", "string", "?"),
        definition("points", "number", 2),
        definition("enabled", "boolean", true),
        definition("metadata", "json", { default: true }),
      ]),
      componentDefinition("token-def", [definition("points", "number", 3)]),
    ],
    zoneDefinitions: [
      zoneDefinition("public-def", "pool"),
      zoneDefinition("owner-def", "pool", "owner-only", false, "s1"),
      zoneDefinition("other-owner-def", "pool", "owner-only", false, "s2"),
      zoneDefinition("hidden-def", "stack", "hidden-from-all"),
      zoneDefinition("hand-def", "hand", "owner-only", true),
    ],
    layouts: [
      {
        id: "layout",
        name: "Attribute layout",
        zones: [
          { id: "public", definitionId: "public-def", seatId: null, componentIds: ["public-card"] },
          { id: "owner", definitionId: "owner-def", seatId: null, componentIds: ["owner-token"] },
          { id: "other-owner", definitionId: "other-owner-def", seatId: null, componentIds: ["other-owner-token"] },
          { id: "hidden", definitionId: "hidden-def", seatId: null, componentIds: ["hidden-card"] },
          { id: "hand", definitionId: "hand-def", seatId: null, componentIds: ["hand-card"] },
        ],
        components: [
          componentInstance("public-card", "card-def", "public", null, [
            attribute("rank", "rank", "string", "A"),
            attribute("points", "points", "number", 4),
          ]),
          componentInstance("owner-token", "token-def", "owner"),
          componentInstance("other-owner-token", "token-def", "other-owner"),
          componentInstance("hidden-card", "card-def", "hidden"),
          componentInstance("hand-card", "card-def", "hand", "s1"),
        ],
        setupScript: [],
      },
    ],
    attributes: [
      definition("game-string", "string", "ready"),
      definition("points", "number", 10),
      definition("game-boolean", "boolean", false),
      definition("game-json", "json", { nested: [1, { ok: true }] }),
    ],
    derivedValues: [],
    coreActions: [],
    standingRules: [],
    phases: [],
    effectTemplates: [],
    vocabulary: [],
  };
}

function makeSeats(): Seat[] {
  return [
    {
      id: "s1",
      kind: "human",
      displayName: "One",
      attributes: [attribute("seat-score", "seat-score", "number", 5)],
    },
    {
      id: "s2",
      kind: "bot",
      displayName: "Two",
      attributes: [attribute("seat-score", "seat-score", "number", 7)],
    },
  ];
}

function makeState(): GameState {
  return cloneState(initializeGame(makeProject(), "layout", makeSeats(), 42).state);
}

function throughJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function layoutOf(project: Project) {
  const layout = project.layouts[0];
  if (layout === undefined) {
    throw new Error("Fixture layout is missing");
  }
  return layout;
}

function layoutComponent(project: Project, id: string): ComponentInstance {
  const component = layoutOf(project).components.find(
    (candidate) => candidate.id === id,
  );
  if (component === undefined) {
    throw new Error(`Fixture component ${id} is missing`);
  }
  return component;
}

function component(state: GameState, id: string): ComponentInstance {
  const result = state.components.find((candidate) => candidate.id === id);
  if (result === undefined) {
    throw new Error(`Missing component ${id}`);
  }
  return result;
}

function gameAttribute(state: GameState, id: string): Attribute {
  const result = state.attributes.find((candidate) => candidate.id === id);
  if (result === undefined) {
    throw new Error(`Missing game attribute ${id}`);
  }
  return result;
}

function componentAttribute(
  state: GameState,
  componentId: string,
  attributeId: string,
): Attribute {
  const result = component(state, componentId).attributes.find(
    (candidate) => candidate.id === attributeId,
  );
  if (result === undefined) {
    throw new Error(`Missing component attribute ${componentId}/${attributeId}`);
  }
  return result;
}

function setMove(
  holder: AttributeHolder,
  attributeId: string,
  value: JsonValue,
  actor = "s1",
  id = "set-move",
): Move {
  return {
    id,
    type: "attribute.set",
    actor,
    payload: { holder, attributeId, value },
  };
}

function transferMove(
  fromHolder: AttributeHolder,
  fromAttributeId: string,
  toHolder: AttributeHolder,
  toAttributeId: string,
  amount: number,
  actor = "s1",
  id = "transfer-move",
): Move {
  return {
    id,
    type: "attribute.transfer",
    actor,
    payload: {
      fromHolder,
      fromAttributeId,
      toHolder,
      toAttributeId,
      amount,
    },
  };
}

const gameHolder: AttributeHolder = { kind: "game" };
const publicCardHolder: AttributeHolder = {
  kind: "component",
  componentId: "public-card",
};
const ownerTokenHolder: AttributeHolder = {
  kind: "component",
  componentId: "owner-token",
};
const otherOwnerTokenHolder: AttributeHolder = {
  kind: "component",
  componentId: "other-owner-token",
};
const hiddenCardHolder: AttributeHolder = {
  kind: "component",
  componentId: "hidden-card",
};
const handCardHolder: AttributeHolder = {
  kind: "component",
  componentId: "hand-card",
};
const seat1Holder: AttributeHolder = { kind: "seat", seatId: "s1" };
const seat2Holder: AttributeHolder = { kind: "seat", seatId: "s2" };

describe("attribute initialization", () => {
  it("instantiates game and component defaults and applies layout overrides", () => {
    const project = makeProject();
    const rankOverride = layoutComponent(project, "public-card").attributes[0]!;
    rankOverride.id = "layout-rank";
    rankOverride.name = "Layout rank";
    const seats = makeSeats();
    const result = initializeGame(project, "layout", seats, 42);

    expect(result.state.attributes).toEqual([
      attribute("game-string", "game-string", "string", "ready"),
      attribute("points", "points", "number", 10),
      attribute("game-boolean", "game-boolean", "boolean", false),
      attribute("game-json", "game-json", "json", {
        nested: [1, { ok: true }],
      }),
    ]);
    expect(component(result.state, "public-card").attributes).toEqual([
      attribute("rank", "rank", "string", "A"),
      attribute("points", "points", "number", 4),
      attribute("enabled", "enabled", "boolean", true),
      attribute("metadata", "metadata", "json", { default: true }),
    ]);
    expect(component(result.state, "hidden-card").attributes).toEqual([
      attribute("rank", "rank", "string", "?"),
      attribute("points", "points", "number", 2),
      attribute("enabled", "enabled", "boolean", true),
      attribute("metadata", "metadata", "json", { default: true }),
    ]);
    expect(componentAttribute(result.state, "owner-token", "points").value).toBe(3);
    expect(result.state.seats).toEqual(seats);
    expect(result.state.attributes[3]?.value).not.toBe(
      project.attributes[3]?.defaultValue,
    );
  });

  it("clones all attribute values and is deterministic and JSON-round-trippable", () => {
    const project = makeProject();
    const seats = makeSeats();
    const projectBefore = throughJson(project);
    const seatsBefore = throughJson(seats);
    const first = initializeGame(project, "layout", seats, 42);
    const second = initializeGame(project, "layout", seats, 42);

    expect(first).toEqual(second);
    expect(project).toEqual(projectBefore);
    expect(seats).toEqual(seatsBefore);
    expect(throughJson(first.state)).toEqual(first.state);
    expect(throughJson(first.events)).toEqual(first.events);

    // Changing the inputs afterwards must not reach the returned state.
    const returned = throughJson(first);
    const jsonDefault = project.attributes[3]!.defaultValue as Record<string, unknown>;
    jsonDefault.nested = [9];
    seats[0]!.displayName = "Changed seat";
    expect(first).toEqual(returned);
  });

  it("rejects duplicate definitions, unknown overrides, and duplicate override definitions", () => {
    const duplicateGame = makeProject();
    duplicateGame.attributes.push({ ...duplicateGame.attributes[0]! });
    expect(() => initializeGame(duplicateGame, "layout", makeSeats(), 1)).toThrow(
      /duplicate game attribute definition/i,
    );

    const duplicateComponent = makeProject();
    duplicateComponent.componentDefinitions[0]!.attributes.push({
      ...duplicateComponent.componentDefinitions[0]!.attributes[0]!,
    });
    expect(() => initializeGame(duplicateComponent, "layout", makeSeats(), 1)).toThrow(
      /duplicate attribute definitions/i,
    );

    const unknown = makeProject();
    layoutComponent(unknown, "public-card").attributes[0]!.definitionId = "missing";
    expect(() => initializeGame(unknown, "layout", makeSeats(), 1)).toThrow(
      /unknown attribute override/i,
    );

    const duplicateOverride = makeProject();
    const overrides = layoutComponent(duplicateOverride, "public-card").attributes;
    overrides.push({ ...overrides[0]!, id: "rank-second" });
    expect(() => initializeGame(duplicateOverride, "layout", makeSeats(), 1)).toThrow(
      /duplicate attribute instance definition IDs/i,
    );
  });

  it("rejects values that do not match declared attribute types", () => {
    const invalidDefault = makeProject();
    invalidDefault.attributes[1]!.defaultValue = "ten" as unknown as JsonValue;
    expect(() => initializeGame(invalidDefault, "layout", makeSeats(), 1)).toThrow(
      /safe integer/i,
    );

    const invalidOverride = makeProject();
    layoutComponent(invalidOverride, "public-card").attributes[0]!.value = 42;
    expect(() => initializeGame(invalidOverride, "layout", makeSeats(), 1)).toThrow(
      /must be a string/i,
    );

    const invalidSeat = makeProject();
    const seats = makeSeats();
    seats[0]!.attributes[0]!.value = true;
    expect(() => initializeGame(invalidSeat, "layout", seats, 1)).toThrow(
      /safe integer/i,
    );

    const unsafeDefault = makeProject();
    unsafeDefault.attributes[1]!.defaultValue = 1e16;
    expect(() => initializeGame(unsafeDefault, "layout", makeSeats(), 1)).toThrow(
      /safe integer/i,
    );

    const unsafeOverride = makeProject();
    layoutComponent(unsafeOverride, "public-card").attributes[1]!.value = 1.5;
    expect(() => initializeGame(unsafeOverride, "layout", makeSeats(), 1)).toThrow(
      /safe integer/i,
    );

    const unsafeSeat = makeProject();
    const unsafeSeats = makeSeats();
    unsafeSeats[0]!.attributes[0]!.value = Number.MAX_SAFE_INTEGER + 1;
    expect(() => initializeGame(unsafeSeat, "layout", unsafeSeats, 1)).toThrow(
      /safe integer/i,
    );

    const invalidJson = makeProject();
    invalidJson.attributes[3]!.defaultValue = { bad: undefined } as unknown as JsonValue;
    expect(() => initializeGame(invalidJson, "layout", makeSeats(), 1)).toThrow(
      /plain JSON value/i,
    );
  });
});

describe("attribute.set", () => {
  it("sets every attribute type and emits the exact event and sequence metadata", () => {
    const state = makeState();
    const result = resolveAttributeSet(
      state,
      setMove(gameHolder, "game-string", "done", "s2", "set-string"),
    );
    expect(gameAttribute(result.state, "game-string").value).toBe("done");
    expect(result.events).toEqual([
      {
        sequence: 2,
        actor: "s2",
        type: "attribute.changed",
        cause: {
          moveId: "set-string",
          clauseId: null,
          effectId: null,
          parentSequence: null,
        },
        payload: {
          holder: { kind: "game" },
          attributeId: "game-string",
          definitionId: "game-string",
          value: "done",
        },
        visibility: "public",
        viewers: [],
      },
    ]);
    expect(result.state.sequence).toEqual({
      nextEventSequence: 3,
      nextMoveSequence: 2,
    });

    expect(
      gameAttribute(
        resolveAttributeSet(state, setMove(gameHolder, "points", 12)).state,
        "points",
      ).value,
    ).toBe(12);
    expect(
      gameAttribute(
        resolveAttributeSet(state, setMove(gameHolder, "game-boolean", true)).state,
        "game-boolean",
      ).value,
    ).toBe(true);
    expect(
      gameAttribute(
        resolveAttributeSet(
          state,
          setMove(gameHolder, "game-json", { arbitrary: [null, false, "x"] }),
        ).state,
        "game-json",
      ).value,
    ).toEqual({ arbitrary: [null, false, "x"] });
  });

  it("deep-clones JSON values and rejects semantic no-op sets", () => {
    const state = makeState();
    const value = { nested: { items: [1, 2] } };
    const move = setMove(gameHolder, "game-json", value);
    const result = resolveAttributeSet(state, move);
    const stored = gameAttribute(result.state, "game-json").value;
    expect(stored).toEqual(value);
    expect(stored).not.toBe(value);

    expect(() =>
      resolveAttributeSet(
        state,
        setMove(gameHolder, "game-json", {
          nested: [1, { ok: true }],
        }),
      ),
    ).toThrow(/already/i);
    expect(() =>
      resolveAttributeSet(
        state,
        setMove(gameHolder, "game-json", { nested: [1, { ok: true }] }),
      ),
    ).toThrow(/already/i);
  });

  it("rejects invalid values, holders, IDs, actors, and malformed payloads without mutation", () => {
    const state = makeState();
    const before = throughJson(state);
    const invalidValues: [string, JsonValue][] = [
      ["game-string", 1],
      ["points", "ten"],
      ["game-boolean", 1],
      ["game-json", undefined as unknown as JsonValue],
    ];
    for (const [attributeId, value] of invalidValues) {
      expect(() =>
        resolveAttributeSet(state, setMove(gameHolder, attributeId, value)),
      ).toThrow();
    }
    expect(() =>
      resolveAttributeSet(
        state,
        setMove({ kind: "seat", seatId: "missing" }, "seat-score", 8),
      ),
    ).toThrow(/unknown seat/i);
    expect(() =>
      resolveAttributeSet(
        state,
        setMove({ kind: "component", componentId: "missing" }, "points", 8),
      ),
    ).toThrow(/unknown component/i);
    expect(() =>
      resolveAttributeSet(state, setMove(gameHolder, "missing", 1)),
    ).toThrow(/unknown attribute/i);
    expect(() =>
      resolveAttributeSet(state, { ...setMove(gameHolder, "points", 11), actor: "missing" }),
    ).toThrow(/unknown move actor/i);
    expect(() =>
      resolveAttributeSet(state, { ...setMove(gameHolder, "points", 11), id: "" }),
    ).toThrow(/move ID/i);
    expect(() =>
      resolveAttributeSet(state, {
        ...setMove(gameHolder, "points", 11),
        payload: { holder: gameHolder, attributeId: "points" },
      }),
    ).toThrow(/missing "value"/i);

    const duplicateState = makeState();
    duplicateState.attributes.push({ ...duplicateState.attributes[1]! });
    expect(() =>
      resolveAttributeSet(duplicateState, setMove(gameHolder, "points", 11)),
    ).toThrow(/ambiguous attribute/i);
    expect(state).toEqual(before);
  });

  it("rejects unsafe or fractional numeric sets without mutation", () => {
    for (const value of [1.5, 1e16, Number.MAX_SAFE_INTEGER + 1]) {
      const state = makeState();
      const before = throughJson(state);
      expect(() =>
        resolveAttributeSet(state, setMove(gameHolder, "points", value)),
      ).toThrow(/safe integer/i);
      expect(state).toEqual(before);
    }

    for (const current of [1.5, 1e16]) {
      const state = makeState();
      gameAttribute(state, "points").value = current;
      const before = throughJson(state);
      expect(() =>
        resolveAttributeSet(state, setMove(gameHolder, "points", 11)),
      ).toThrow(/safe integer/i);
      expect(state).toEqual(before);
    }
  });

  it("inherits component zone visibility and owner viewers", () => {
    const state = makeState();
    const ownerResult = resolveAttributeSet(
      state,
      setMove(ownerTokenHolder, "points", 8),
    );
    expect(ownerResult.events[0]).toMatchObject({
      visibility: "owner-only",
      viewers: ["s1"],
    });
    const hiddenResult = resolveAttributeSet(
      state,
      setMove(hiddenCardHolder, "rank", "B"),
    );
    expect(hiddenResult.events[0]).toMatchObject({
      visibility: "hidden-from-all",
      viewers: [],
    });
    const seatResult = resolveAttributeSet(
      state,
      setMove(seat1Holder, "seat-score", 8),
    );
    expect(seatResult.events[0]).toMatchObject({
      visibility: "public",
      viewers: [],
    });

    const concreteOwnerState = makeState();
    const ownerZone = concreteOwnerState.zones.find((zone) => zone.id === "owner");
    if (ownerZone === undefined) {
      throw new Error("Missing owner zone");
    }
    ownerZone.seatId = "s2";
    const concreteOwnerResult = resolveAttributeSet(
      concreteOwnerState,
      setMove(ownerTokenHolder, "points", 8),
    );
    expect(concreteOwnerResult.events[0]?.viewers).toEqual(["s2"]);
  });

  it("enforces only the existing per-seat hand restriction", () => {
    const state = makeState();
    expect(() =>
      resolveAttributeSet(state, setMove(handCardHolder, "rank", "B", "s2")),
    ).toThrow(/hand/i);
    expect(
      componentAttribute(
        resolveAttributeSet(state, setMove(handCardHolder, "rank", "B", "s1")).state,
        "hand-card",
        "rank",
      ).value,
    ).toBe("B");
    expect(() =>
      resolveAttributeTransfer(
        state,
        transferMove(handCardHolder, "points", publicCardHolder, "points", 1, "s2"),
      ),
    ).toThrow(/hand/i);
  });
});

describe("attribute.transfer", () => {
  it("debits and credits atomically with one cause-linked event", () => {
    const state = makeState();
    const result = resolveAttributeTransfer(
      state,
      transferMove(gameHolder, "points", publicCardHolder, "points", 3, "s2", "transfer-1"),
    );
    expect(gameAttribute(result.state, "points").value).toBe(7);
    expect(componentAttribute(result.state, "public-card", "points").value).toBe(7);
    expect(result.events).toEqual([
      {
        sequence: 2,
        actor: "s2",
        type: "attribute.transferred",
        cause: {
          moveId: "transfer-1",
          clauseId: null,
          effectId: null,
          parentSequence: null,
        },
        payload: {
          fromHolder: { kind: "game" },
          fromAttributeId: "points",
          toHolder: { kind: "component", componentId: "public-card" },
          toAttributeId: "points",
          definitionId: "points",
          amount: 3,
          fromValue: 7,
          toValue: 7,
        },
        visibility: "public",
        viewers: [],
      },
    ]);
    expect(result.state.sequence).toEqual({
      nextEventSequence: 3,
      nextMoveSequence: 2,
    });

    const seatResult = resolveAttributeTransfer(
      state,
      transferMove(seat1Holder, "seat-score", seat2Holder, "seat-score", 2),
    );
    expect(result.state).not.toBe(state);
    expect(seatResult.state.seats[0]?.attributes[0]?.value).toBe(3);
    expect(seatResult.state.seats[1]?.attributes[0]?.value).toBe(9);
  });

  it("uses the most restrictive visibility and only owner-only component viewers", () => {
    const state = makeState();
    const ownerToPublic = resolveAttributeTransfer(
      state,
      transferMove(ownerTokenHolder, "points", publicCardHolder, "points", 1),
    );
    expect(ownerToPublic.events[0]).toMatchObject({
      visibility: "owner-only",
      viewers: ["s1"],
    });
    const publicToOwner = resolveAttributeTransfer(
      state,
      transferMove(publicCardHolder, "points", ownerTokenHolder, "points", 1),
    );
    expect(publicToOwner.events[0]).toMatchObject({
      visibility: "owner-only",
      viewers: ["s1"],
    });
    const twoOwners = resolveAttributeTransfer(
      state,
      transferMove(ownerTokenHolder, "points", otherOwnerTokenHolder, "points", 1),
    );
    expect(twoOwners.events[0]).toMatchObject({
      visibility: "owner-only",
      viewers: ["s1", "s2"],
    });
    const hidden = resolveAttributeTransfer(
      state,
      transferMove(hiddenCardHolder, "points", publicCardHolder, "points", 1),
    );
    expect(hidden.events[0]).toMatchObject({
      visibility: "hidden-from-all",
      viewers: [],
    });
  });

  it("rejects insufficient, mismatched, invalid, and unsafe transfers without mutation", () => {
    const state = makeState();
    const before = throughJson(state);
    const invalidMoves: Move[] = [
      transferMove(gameHolder, "points", publicCardHolder, "points", 11),
      transferMove(gameHolder, "game-string", publicCardHolder, "rank", 1),
      transferMove(seat1Holder, "seat-score", gameHolder, "points", 1),
      transferMove(gameHolder, "points", publicCardHolder, "points", 0),
      transferMove(gameHolder, "points", publicCardHolder, "points", -1),
      transferMove(gameHolder, "points", publicCardHolder, "points", 1.5),
      transferMove(gameHolder, "points", publicCardHolder, "points", 1e16),
      transferMove(
        gameHolder,
        "points",
        publicCardHolder,
        "points",
        Number.MAX_SAFE_INTEGER + 1,
      ),
      transferMove(gameHolder, "points", publicCardHolder, "points", Number.NaN),
      transferMove(gameHolder, "points", publicCardHolder, "points", Number.POSITIVE_INFINITY),
      transferMove(gameHolder, "points", gameHolder, "points", 1),
    ];
    for (const move of invalidMoves) {
      expect(() => resolveAttributeTransfer(state, move)).toThrow();
      expect(state).toEqual(before);
    }
    for (const amount of [1.5, 1e16, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() =>
        resolveAttributeTransfer(
          state,
          transferMove(gameHolder, "points", publicCardHolder, "points", amount),
        ),
      ).toThrow(/safe integer/i);
      expect(state).toEqual(before);
    }

    const unsafeAfterState = resolveAttributeSet(
      state,
      setMove(publicCardHolder, "points", Number.MAX_SAFE_INTEGER),
    ).state;
    const unsafeAfterBefore = throughJson(unsafeAfterState);
    expect(() =>
      resolveAttributeTransfer(
        unsafeAfterState,
        transferMove(gameHolder, "points", publicCardHolder, "points", 1),
      ),
    ).toThrow(/safe integer/i);
    expect(unsafeAfterState).toEqual(unsafeAfterBefore);
  });

  it("rejects the exact unsafe 1e16 transfer regression without mutation", () => {
    const state = makeState();
    gameAttribute(state, "points").value = 1e16;
    componentAttribute(state, "public-card", "points").value = 3;
    const before = throughJson(state);

    expect(() =>
      resolveAttributeTransfer(
        state,
        transferMove(gameHolder, "points", publicCardHolder, "points", 1e16),
      ),
    ).toThrow(/safe integer/i);
    expect(state).toEqual(before);

    // A safe amount also cannot make an unsafe legacy balance valid.
    expect(() =>
      resolveAttributeTransfer(
        state,
        transferMove(gameHolder, "points", publicCardHolder, "points", 1),
      ),
    ).toThrow(/safe integer/i);
    expect(state).toEqual(before);

    const unsafeTargetState = makeState();
    componentAttribute(unsafeTargetState, "public-card", "points").value = 1e16;
    const unsafeTargetBefore = throughJson(unsafeTargetState);
    expect(() =>
      resolveAttributeTransfer(
        unsafeTargetState,
        transferMove(gameHolder, "points", publicCardHolder, "points", 1),
      ),
    ).toThrow(/safe integer/i);
    expect(unsafeTargetState).toEqual(unsafeTargetBefore);
  });

  it("is deterministic, input-pure, and JSON-round-trippable", () => {
    const state = makeState();
    const before = throughJson(state);
    const move = transferMove(gameHolder, "points", publicCardHolder, "points", 3);
    const first = resolveAttributeTransfer(state, move);
    const second = resolveAttributeTransfer(state, move);
    expect(first).toEqual(second);
    expect(state).toEqual(before);
    expect(throughJson(first.state)).toEqual(first.state);
    expect(throughJson(first.events)).toEqual(first.events);
  });
});
