import { describe, expect, it } from "vitest";
import { generateMoves } from "../src/index.js";
import type {
  Expression,
  ExpressionContext,
  GameEvent,
  JsonValue,
  MoveSource,
} from "../src/index.js";
import { expressionContext, expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const item = (depth?: number): Expression => ({
  kind: "item",
  ...(depth === undefined ? {} : { depth }),
});
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const event = (actor: string): GameEvent => ({
  sequence: 1,
  actor,
  type: "move",
  payload: {},
  visibility: "public",
  viewers: [],
  cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
});

describe("generateMoves", () => {
  it("puts static moves first with deterministic IDs and preserves null", () => {
    const source: MoveSource = {
      id: "action",
      moves: [
        { type: "first", payload: { nil: l(null), value: l({ nested: [1] }) } },
        { type: "second", payload: {} },
      ],
      generatedMoves: {
        of: { kind: "components", zoneId: l("zone") },
        move: { type: "play", payload: { component: item() } },
      },
    };
    const moves = generateMoves(source, "s1", expressionContext());
    expect(moves.map((move) => [move.id, move.type])).toEqual([
      ["action:0", "first"],
      ["action:1", "second"],
      ["action:generated:0", "play"],
      ["action:generated:1", "play"],
    ]);
    expect(moves[0]?.payload).toEqual({ nil: null, value: { nested: [1] } });
    expect(moves[2]?.payload).toEqual({ component: "card" });
  });

  it("generates component, seat, value-array, and filtered items in order", () => {
    const context = expressionContext();
    const cases: Array<[Expression, JsonValue[]]> = [
      [{ kind: "components", zoneId: l("zone") }, ["card", "pawn"]],
      [{ kind: "seats" }, ["s2", "s1"]],
      [l(["a", { n: 1 }]), ["a", { n: 1 }]],
      [{
        kind: "filter",
        of: { kind: "components", zoneId: l("zone") },
        by: { kind: "eq", args: [item(), l("card")] },
      }, ["card"]],
    ];
    for (const [of, expected] of cases) {
      const moves = generateMoves({
        id: "action",
        moves: [],
        generatedMoves: {
          of,
          move: { type: "play", payload: { value: item() } },
        },
      }, "s1", context);
      expect(moves.map((move) => move.payload.value)).toEqual(expected);
      expect(moves.map((move) => move.id)).toEqual(
        expected.map((_, index) => `action:generated:${index}`),
      );
    }
  });

  it("pushes the generated item while retaining an enclosing item", () => {
    const context: ExpressionContext = {
      ...expressionContext(),
      item: { kind: "seat", id: "s1" },
    };
    const moves = generateMoves({
      id: "action",
      moves: [],
      generatedMoves: {
        of: l(["value"]),
        move: { type: "play", payload: { inner: item(), outer: item(1) } },
      },
    }, "s1", context);
    expect(moves[0]?.payload).toEqual({ inner: "value", outer: "s1" });
  });

  it("reads eventActor in a per-seat generated source", () => {
    const state = expressionState();
    state.zones.find((zone) => zone.id === "hand::s1")!.componentIds = ["card"];
    state.components.find((component) => component.id === "card")!.zoneId = "hand::s1";
    const context: ExpressionContext = {
      ...expressionContext(state),
      event: event("s1"),
    };
    const moves = generateMoves({
      id: "action",
      moves: [],
      generatedMoves: {
        of: {
          kind: "components",
          zoneId: {
            kind: "perSeatZone",
            zoneId: l("hand"),
            seatId: { kind: "eventActor" },
          },
        },
        move: { type: "play", payload: { component: item() } },
      },
    }, "s1", context);
    expect(moves.map((move) => move.payload.component)).toEqual(["card"]);
  });

  it("copies authored labels and rejects empty labels", () => {
    const moves = generateMoves({
      id: "action",
      moves: [{ type: "static", label: "Static label", payload: {} }],
      generatedMoves: {
        of: l(["card"]),
        move: { type: "play", label: "Play {component}", payload: { component: item() } },
      },
    }, "s1", expressionContext());
    expect(moves.map((move) => move.label)).toEqual([
      "Static label", "Play {component}",
    ]);
    expect(() => generateMoves({
      id: "action", moves: [{ type: "play", label: "", payload: {} }],
    }, "s1", expressionContext())).toThrow(/label/);
  });

  it("rejects invalid sources, actors, move types, and payload errors", () => {
    const context = expressionContext();
    const empty: MoveSource = {
      id: "action",
      moves: [],
      generatedMoves: { of: l([]), move: { type: "play", payload: { value: item() } } },
    };
    expect(generateMoves(empty, "s1", context)).toEqual([]);
    expect(() => generateMoves({
      ...empty,
      generatedMoves: { of: l("scalar"), move: { type: "play", payload: {} } },
    }, "s1", context)).toThrow(/array/);
    expect(() => generateMoves({ id: "action", moves: [] }, "missing", context))
      .toThrow(/seat/);
    expect(() => generateMoves({
      id: "action", moves: [{ type: "", payload: {} }],
    }, "s1", context)).toThrow(/type/);
    expect(() => generateMoves({
      ...empty,
      generatedMoves: { of: l([]), move: { type: "", payload: {} } },
    }, "s1", context)).toThrow(/type/);
    expect(() => generateMoves({
      id: "action", moves: [{ type: "play", payload: { bad: item() } }],
    }, "s1", context)).toThrow(/item/);
  });

  it("preserves Unicode keys and makes __proto__ an own data property", () => {
    const payload: Record<string, Expression> = {
      ["clé🌍"]: l("東京"),
      ["__proto__"]: l({ safe: true }),
    };
    const [move] = generateMoves({
      id: "action", moves: [{ type: "play", payload }],
    }, "s1", expressionContext());
    expect(Object.keys(move!.payload)).toEqual(["clé🌍", "__proto__"]);
    expect(move!.payload["clé🌍"]).toBe("東京");
    expect(Object.prototype.hasOwnProperty.call(move!.payload, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(move!.payload)).toBe(Object.prototype);
    expect(move!.payload.__proto__).toEqual({ safe: true });
  });

  it("returns deeply equal, unshared results without mutating inputs", () => {
    const source: MoveSource = {
      id: "action",
      moves: [{ type: "static", payload: { value: l({ nested: [1] }) } }],
      generatedMoves: {
        of: l([{ nested: [2] }]),
        move: { type: "generated", payload: { value: item() } },
      },
    };
    const context = expressionContext();
    const before = copy({ source, context });
    const first = generateMoves(source, "s1", context);
    const second = generateMoves(source, "s1", context);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    for (let index = 0; index < first.length; index += 1) {
      expect(first[index]).not.toBe(second[index]);
      expect(first[index]!.payload).not.toBe(second[index]!.payload);
    }
    const left = first[0]!.payload.value as { nested: number[] };
    const right = second[0]!.payload.value as { nested: number[] };
    expect(left).not.toBe(right);
    expect(left.nested).not.toBe(right.nested);
    left.nested.push(3);
    expect(right).toEqual({ nested: [1] });
    expect({ source, context }).toEqual(before);
  });
});
