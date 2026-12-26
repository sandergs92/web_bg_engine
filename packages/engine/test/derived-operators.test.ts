import { describe, expect, it } from "vitest";
import { evaluateExpression, validateRuleDefinitions } from "../src/index.js";
import type { DerivedValueDefinition, Expression, GameState, JsonValue } from "../src/index.js";
import { expressionContext, expressionState } from "./expressionFixtures.js";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const op = (kind: string, left: Expression, right: Expression): Expression =>
  ({ kind, args: [left, right] } as Expression);
const ref = (id: string, seatId?: Expression): Expression => ({
  kind: "derived", derivedValueId: id, ...(seatId === undefined ? {} : { seatId }),
});
const run = (expression: Expression, state: GameState = expressionState()) =>
  evaluateExpression(expression, expressionContext(state));
const fails = (expression: Expression, message: RegExp, state = expressionState()) =>
  expect(() => run(expression, state)).toThrow(message);
const all = (cases: Array<[Expression, JsonValue]>) => {
  for (const [expression, expected] of cases) expect(run(expression)).toEqual(expected);
};
const def = (id: string, formula: Expression, perSeat = false): DerivedValueDefinition => ({
  id, name: id, formula, sourceId: "source", ...(perSeat ? { perSeat: true } : {}),
});
const withDerived = (...definitions: DerivedValueDefinition[]): GameState => {
  const state = expressionState();
  state.project.derivedValues = definitions;
  return state;
};

describe("expression operators", () => {
  it("compares JSON and evaluates boolean logic, identities, type errors, and short-circuiting", () => {
    all([
      [op("eq", l({ a: 1, nested: { x: 2, y: 3 } }), l({ nested: { y: 3, x: 2 }, a: 1 })), true],
      [op("neq", l({ a: 1 }), l({ a: 2 })), true],
      [op("lt", l(1), l(2)), true], [op("lte", l(2), l(2)), true],
      [op("gt", l(3), l(2)), true], [op("gte", l(2), l(2)), true],
    ]);
    for (const kind of ["lt", "lte", "gt", "gte"]) {
      fails(op(kind, l("1"), l(2)), /safe integer/);
    }
    all([
      [{ kind: "and", args: [l(true), l(true)] }, true],
      [{ kind: "or", args: [l(false), l(true)] }, true],
      [{ kind: "not", arg: l(false) }, true],
      [{ kind: "and", args: [] }, true], [{ kind: "or", args: [] }, false],
    ]);
    for (const expression of [
      { kind: "and", args: [l(true), l(1)] },
      { kind: "or", args: [l(false), l(1)] }, { kind: "not", arg: l(1) },
    ] as Expression[]) fails(expression, /boolean/);
    const throwing = op("div", l(1), l(0));
    expect(run({ kind: "and", args: [l(false), throwing] })).toBe(false);
    expect(run({ kind: "or", args: [l(true), throwing] })).toBe(true);
  });

  it("evaluates arithmetic, conditional expressions, and invalid numeric operations", () => {
    all([
      [op("add", l(7), l(2)), 9], [op("sub", l(7), l(2)), 5],
      [op("mul", l(7), l(2)), 14], [op("div", l(8), l(2)), 4],
      [op("mod", l(-7), l(3)), 2],
    ]);
    for (const kind of ["add", "sub", "mul", "div", "mod"]) {
      fails(op(kind, l("1"), l(2)), /safe integer/);
    }
    const unsafeState = expressionState();
    unsafeState.turn = Number.MAX_SAFE_INTEGER + 1;
    for (const kind of ["add", "sub", "mul", "div", "mod"]) {
      fails(op(kind, { kind: "turn" }, l(1)), /safe integer/, unsafeState);
    }
    const max = Number.MAX_SAFE_INTEGER;
    for (const expression of [
      op("add", l(max), l(1)), op("sub", l(-max), l(1)), op("mul", l(max), l(2)),
    ]) fails(expression, /safe integer/);
    fails(op("div", l(5), l(2)), /exact/);
    fails(op("div", l(1), l(0)), /nonzero/);
    fails(op("mod", l(1), l(-2)), /positive/);
    const modulo = run(op("mod", l(-4), l(2)));
    const division = run(op("div", l(0), l(-2)));
    expect(modulo).toBe(0);
    expect(division).toBe(0);
    expect(Object.is(modulo, -0)).toBe(false);
    expect(Object.is(division, -0)).toBe(false);
    const throwing = op("div", l(1), l(0));
    expect(run({ kind: "if", condition: l(true), then: l("yes"), else: throwing })).toBe("yes");
    expect(run({ kind: "if", condition: l(false), then: throwing, else: l("no") })).toBe("no");
    fails({ kind: "if", condition: l(1), then: l(1), else: l(2) }, /boolean/);
  });
});

describe("turn and activeSeat expressions", () => {
  it("evaluates turn/activeSeat results and detects cycles", () => {
    const state = expressionState();
    delete state.turn;
    expect(run({ kind: "turn" }, state)).toBe(1);
    state.turn = 4;
    expect(run({ kind: "turn" }, state)).toBe(4);
    for (const invalid of [1.5, Number.MAX_SAFE_INTEGER + 1]) {
      state.turn = invalid;
      fails({ kind: "turn" }, /safe integer/, state);
    }
    state.turn = 4;
    state.project.phases[0]!.active = l("s1");
    expect(run({ kind: "activeSeat" }, state)).toBe("s1");
    const sameName = withDerived(def("activeSeat", l("s2")));
    sameName.project.phases[0]!.active = ref("activeSeat");
    expect(run({ kind: "activeSeat" }, sameName)).toBe("s2");
    state.project.phases[0]!.active = { kind: "seats" };
    expect(run({ kind: "activeSeat" }, state)).toEqual(["s2", "s1"]);
    state.project.phases[0]!.active = null;
    expect(run({ kind: "activeSeat" }, state)).toBeNull();
    state.project.phases[0]!.active = l("s1");
    state.phasePointer = null;
    expect(run({ kind: "activeSeat" }, state)).toBeNull();
    const direct = expressionState();
    direct.project.phases[0]!.active = { kind: "activeSeat" };
    fails({ kind: "activeSeat" }, /cycle/, direct);
    const indirect = withDerived(def("active-value", { kind: "activeSeat" }));
    indirect.project.phases[0]!.active = ref("active-value");
    fails({ kind: "activeSeat" }, /cycle/, indirect);
  });
});

describe("derived expressions", () => {
  it("evaluates definitions, enforces seatId, and detects derived cycles", () => {
    const state = withDerived(
      def("shared", l({ value: 1 })),
      def("seat-value", op("add", l(2), l(3)), true),
    );
    expect(run(ref("shared"), state)).toEqual({ value: 1 });
    expect(run(ref("seat-value", l("s1")), state)).toBe(5);
    expect(run(ref("seat-value", l("s2")), state)).toBe(5);
    fails(ref("shared", l("s1")), /forbids seatId/, state);
    fails(ref("seat-value"), /requires seatId/, state);
    fails(ref("seat-value", l("missing")), /Unknown seat/, state);
    fails(ref("seat-value", l(1)), /non-empty string ID/, state);
    fails(ref("missing"), /Unknown derived value/, state);
    const direct = withDerived(def("a", ref("a")));
    fails(ref("a"), /cycle/, direct);
    const indirect = withDerived(def("a", ref("b")), def("b", ref("a")));
    fails(ref("a"), /cycle/, indirect);
    const perSeat = withDerived(def("a", ref("a", l("s1")), true));
    expect(() => run(ref("a", l("s1")), perSeat)).toThrow(/cycle.*a::s1/);
  });

  it("does not mutate input state or expose returned JSON references", () => {
    const state = withDerived(def("d", l({ nested: [1] })));
    const context = expressionContext(state);
    const expression = ref("d");
    const before = copy({ state, context, expression });
    const result = evaluateExpression(expression, context) as { nested: number[] };
    expect(result).toEqual({ nested: [1] });
    expect({ state, context, expression }).toEqual(before);
  });
});

describe("expression schema additions", () => {
  const validState = (): GameState => withDerived(
    def("shared", {
      kind: "if", condition: l(true), then: op("mod", l(-7), l(3)), else: { kind: "turn" },
    }),
    def("per-seat", { kind: "eq", args: [{ kind: "item" }, l("s1")] }, true),
    def("consumer", ref("per-seat", l("s1"))),
  );
  const rejectsFormula = (index: number, formula: Expression) => {
    const state = validState();
    state.project.derivedValues[index]!.formula = formula;
    expect(() => validateRuleDefinitions(state.project, state.seats)).toThrow();
  };

  it("accepts valid new kinds and rejects malformed if, mod, and derived seatId", () => {
    const state = validState();
    expect(() => validateRuleDefinitions(state.project, state.seats)).not.toThrow();
    rejectsFormula(0, { kind: "if", condition: l(true), then: l(1) } as Expression);
    rejectsFormula(0, { kind: "mod", args: [l(1)] } as unknown as Expression);
    rejectsFormula(2, ref("per-seat", l("missing")));
  });
});
