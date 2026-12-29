import { describe, expect, it } from "vitest";

import {
  apply,
  evaluateExpression,
  possibleMoves,
  replayGame,
  replayMoves,
  validateRuleDefinitions,
} from "../src/index.js";
import type { GameState, JsonValue } from "../src/index.js";
import {
  applyAction,
  boxIds,
  component,
  diceIds,
  gameValue,
  layoutId,
  makeProject,
  makeSeats,
  offered,
  runSetupTemplate,
  scenario,
  seatValue,
  start,
  value,
  withSeatValues,
  zone,
} from "./yachtFixtures.js";
import { cloneState } from "./cloneState.js";

const upperCases = [
  { id: "ones", number: 1 },
  { id: "twos", number: 2 },
  { id: "threes", number: 3 },
  { id: "fours", number: 4 },
  { id: "fives", number: 5 },
  { id: "sixes", number: 6 },
] as const;

const standardValues: Record<string, number> = {
  ones: 1,
  twos: 2,
  threes: 3,
  fours: 4,
  fives: 5,
  sixes: 6,
  threeKind: 15,
  fourKind: 20,
  fullHouse: 25,
  smallStraight: 30,
  largeStraight: 40,
  fiveKind: 50,
  chance: 15,
};

function hasAction(state: GameState, actionId: string, seatId = "s1"): boolean {
  return possibleMoves(state, seatId).some((move) => move.id.startsWith(`${actionId}:`));
}

function valuesExcept(empty: readonly string[]): Record<string, JsonValue> {
  return Object.fromEntries(
    boxIds.map((id) => [id, empty.includes(id) ? null : standardValues[id]!]),
  );
}

function rolledIds(state: GameState): string[] {
  return [...zone(state, "rolled").componentIds].sort();
}

describe("1. Goal, players and order", () => {
  it("1.1 authors a valid rules project with player labels and no prompts", () => {
    const project = makeProject();
    expect(() => validateRuleDefinitions(project, makeSeats())).not.toThrow();
    expect(project.coreActions.find((action) => action.id === "roll-all")?.moves[0]?.label)
      .toBe("Roll the dice");
    expect(project.coreActions.find((action) => action.id === "roll-again")?.moves[0]?.label)
      .toBe("Roll the other dice");
    expect(project.coreActions.find((action) => action.id === "score-fours")?.moves[0]?.label)
      .toBe("Fours: {points} points");
    expect(project.derivedValues.every((entry) => entry.highlight === undefined)).toBe(true);
    expect(JSON.stringify(project.effectTemplates)).not.toContain('"kind":"prompt"');
  });

  it("1.1 replays the setup event stream", () => {
    const initial = start(2, 7);
    expect(replayGame(makeProject(), layoutId, makeSeats(2), 7, [], initial.events))
      .toEqual(initial);
  });

  it("1.2 allows one to four players and refuses other counts", () => {
    for (const count of [1, 2, 3, 4]) {
      const state = start(count).state;
      expect(state.seats).toHaveLength(count);
      expect(state.phasePointer).toBe("turn");
    }
    expect(() => start(0)).toThrow();
    expect(() => start(5)).toThrow();
  });

  it("1.3 rerolls a tied start and chooses the highest roller", () => {
    let state = start(2, 7, false).state;
    state = withSeatValues(state, "s1", { startRoll: 4 });
    state = withSeatValues(state, "s2", { startRoll: 4 });
    state = cloneState(state);
    // This built generator state produces 2 and 6 on the two tied rerolls.
    state.generator = { algorithm: "mulberry32", seed: 0, state: 3663131634 };
    component(state, "start-die").state = "face-4";
    state = runSetupTemplate(state, "effect-setup-start-ties");
    state = runSetupTemplate(state, "effect-setup-start-cleanup");
    state = runSetupTemplate(state, "effect-setup-first-seat");
    expect(seatValue(state, "s1", "startRoll")).toBe(0);
    expect(seatValue(state, "s2", "startRoll")).toBe(6);
    expect(gameValue(state, "currentSeat")).toBe("s2");
  });

  it("1.4 passes the turn and resets the roll counter", () => {
    const state = scenario([1, 2, 3, 4, 5]);
    const result = applyAction(state, "score-ones");
    expect(seatValue(result.state, "s1", "ones")).toBe(1);
    expect(gameValue(result.state, "currentSeat")).toBe("s2");
    expect(gameValue(result.state, "rolls")).toBe(0);
    expect(result.state.phasePointer).toBe("turn");
    expect(value(result.state, "boxesFilled", "s1")).toBe(1);
  });
});

describe("2. A turn", () => {
  it("2.1 named roll values are empty before the first roll", () => {
    const state = scenario([1, 2, 3, 4, 5], { rolls: 0 });
    for (const id of [
      "diceSum",
      "numbersRolled",
      "mostEqual",
      "hasFullHouse",
      "hasSmallStraight",
      "hasLargeStraight",
      "isFiveKind",
    ]) {
      expect(value(state, id)).toBeNull();
    }
  });

  it("2.1 rolls all five dice and gathers earlier kept dice", () => {
    const state = scenario([1, 2, 3, 4, 5], { kept: ["die-1", "die-2"], rolls: 0 });
    const move = offered(state, "roll-all");
    const result = apply(state, move);
    expect(zone(result.state, "rolled").componentIds).toHaveLength(5);
    expect(zone(result.state, "kept").componentIds).toEqual([]);
    expect(rolledIds(result.state)).toEqual(diceIds);
    expect(gameValue(result.state, "rolls")).toBe(1);
    expect(result.events.filter((event) => event.type === "component.rolled")).toHaveLength(5);
    expect(replayMoves(state, [move], result.events)).toEqual(result);
  });

  it("2.2 allows two further rolls but not a fourth roll", () => {
    expect(hasAction(scenario([1, 2, 3, 4, 5], { rolls: 2 }), "roll-again")).toBe(true);
    expect(hasAction(scenario([1, 2, 3, 4, 5], { rolls: 3 }), "roll-again")).toBe(false);
    expect(value(scenario([1, 2, 3, 4, 5], { rolls: 2 }), "rollsLeft")).toBe(1);
    expect(value(scenario([1, 2, 3, 4, 5], { rolls: 3 }), "rollsLeft")).toBe(0);
  });

  it("2.3 allows keeping none", () => {
    const result = applyAction(scenario([1, 2, 3, 4, 5]), "roll-again", "s1", { keep: [] });
    expect(zone(result.state, "kept").componentIds).toEqual([]);
    expect(zone(result.state, "rolled").componentIds).toHaveLength(5);
    expect(gameValue(result.state, "rolls")).toBe(2);
    expect(result.events.filter((event) => event.type === "component.rolled")).toHaveLength(5);
  });

  it("2.3 allows keeping some dice", () => {
    const result = applyAction(scenario([1, 2, 3, 4, 5]), "roll-again", "s1", {
      keep: ["die-2", "die-4"],
    });
    expect(zone(result.state, "kept").componentIds).toEqual(["die-2", "die-4"]);
    expect(zone(result.state, "rolled").componentIds).toHaveLength(3);
    expect(result.events.filter((event) => event.type === "component.rolled")).toHaveLength(3);
  });

  it("2.4 rolls a die kept earlier again when it is not kept now", () => {
    const state = scenario([1, 2, 3, 4, 5], { kept: ["die-1", "die-2"] });
    const result = applyAction(state, "roll-again", "s1", { keep: ["die-2", "die-4"] });
    expect(zone(result.state, "kept").componentIds).toEqual(["die-2", "die-4"]);
    expect(zone(result.state, "rolled").componentIds).toEqual(
      expect.arrayContaining(["die-1", "die-3", "die-5"]),
    );
    const rolled = result.events
      .filter((event) => event.type === "component.rolled")
      .map((event) => event.payload.componentId)
      .sort();
    expect(rolled).toEqual(["die-1", "die-3", "die-5"]);
  });

  it("2.5 allows scoring after any roll and requires it after the third", () => {
    expect(hasAction(scenario([1, 2, 3, 4, 5], { rolls: 1 }), "score-chance")).toBe(true);
    const state = scenario([1, 2, 3, 4, 5], { rolls: 3 });
    expect(hasAction(state, "roll-again")).toBe(false);
    expect(hasAction(state, "score-chance")).toBe(true);
    const result = applyAction(state, "score-chance");
    expect(seatValue(result.state, "s1", "chance")).toBe(15);
  });

  it("2.6 refuses a box that is already filled", () => {
    const before = scenario([1, 2, 3, 4, 5]);
    const move = offered(before, "score-ones");
    const filled = withSeatValues(before, "s1", { ones: 7 });
    const result = apply(filled, { ...move, id: "refused-filled-box" });
    expect(result.events.some((event) => event.type === "move.rejected")).toBe(true);
    expect(seatValue(result.state, "s1", "ones")).toBe(7);
    expect(hasAction(filled, "score-ones")).toBe(false);
  });

  it("2.7 scores an unfitting box as zero", () => {
    const state = scenario([1, 2, 3, 5, 6]);
    expect(offered(state, "score-fullHouse").payload.points).toBe(0);
    const result = applyAction(state, "score-fullHouse");
    expect(seatValue(result.state, "s1", "fullHouse")).toBe(0);
  });
});

describe("3. Upper section", () => {
  it.each(upperCases)("3.1 $id has fitting and unfitting rolls", ({ id, number }) => {
    const fitting = scenario(Array(5).fill(number));
    const other = number === 6 ? 1 : 6;
    const unfitting = scenario(Array(5).fill(other));
    expect(value(fitting, `${id}Now`, "s1")).toBe(number * 5);
    expect(value(unfitting, `${id}Now`, "s1")).toBe(0);
    expect(offered(fitting, `score-${id}`).payload.points).toBe(number * 5);
    expect(offered(unfitting, `score-${id}`).payload.points).toBe(0);
  });

  it("3.1 one die is enough for an upper box", () => {
    const state = scenario([4, 1, 2, 3, 5]);
    expect(value(state, "foursNow", "s1")).toBe(4);
  });

  it("3.2 gives the bonus at 63 but not at 62", () => {
    const sixtyTwo = scenario([1, 2, 3, 4, 5], { seatValues: { ones: 62 } });
    const sixtyThree = scenario([1, 2, 3, 4, 5], { seatValues: { ones: 63 } });
    expect(value(sixtyTwo, "upperSum", "s1")).toBe(62);
    expect(value(sixtyTwo, "upperBonus", "s1")).toBe(0);
    expect(value(sixtyTwo, "upperTotal", "s1")).toBe(62);
    expect(value(sixtyThree, "upperSum", "s1")).toBe(63);
    expect(value(sixtyThree, "upperBonus", "s1")).toBe(35);
    expect(value(sixtyThree, "upperTotal", "s1")).toBe(98);
  });
});

describe("4. Lower section", () => {
  const cases = [
    { rule: "4.1", id: "threeKind", fitting: [2, 2, 2, 4, 6], points: 16, other: [1, 2, 3, 4, 5] },
    { rule: "4.2", id: "fourKind", fitting: [3, 3, 3, 3, 5], points: 17, other: [2, 2, 2, 4, 5] },
    { rule: "4.3", id: "fullHouse", fitting: [4, 4, 4, 2, 2], points: 25, other: [4, 4, 4, 4, 2] },
    {
      rule: "4.4", id: "smallStraight", fitting: [1, 2, 3, 4, 6], points: 30,
      other: [1, 2, 3, 5, 6],
    },
    {
      rule: "4.5", id: "largeStraight", fitting: [2, 3, 4, 5, 6], points: 40,
      other: [1, 2, 3, 4, 6],
    },
    { rule: "4.6", id: "fiveKind", fitting: [6, 6, 6, 6, 6], points: 50, other: [5, 5, 5, 5, 4] },
  ] as const;

  it.each(cases)("$rule $id has fitting and unfitting rolls", ({
    id, fitting, points, other,
  }) => {
    const fittingState = scenario(fitting);
    const otherState = scenario(other);
    expect(value(fittingState, `${id}Now`, "s1")).toBe(points);
    expect(value(otherState, `${id}Now`, "s1")).toBe(0);
    expect(offered(fittingState, `score-${id}`).payload.points).toBe(points);
    expect(offered(otherState, `score-${id}`).payload.points).toBe(0);
  });

  it("4.3 five equal dice are not a full house while fiveKind is empty", () => {
    const state = scenario([5, 5, 5, 5, 5]);
    expect(value(state, "hasFullHouse")).toBe(false);
    expect(value(state, "fullHouseNow", "s1")).toBe(0);
  });

  it("4.7 chance always scores the sum", () => {
    expect(value(scenario([1, 2, 3, 4, 5]), "chanceNow", "s1")).toBe(15);
    expect(value(scenario([6, 6, 6, 6, 6]), "chanceNow", "s1")).toBe(30);
  });

  it("4.8 a large straight also counts as a small straight", () => {
    const state = scenario([1, 2, 3, 4, 5]);
    expect(value(state, "hasSmallStraight")).toBe(true);
    expect(value(state, "hasLargeStraight")).toBe(true);
    expect(value(state, "smallStraightNow", "s1")).toBe(30);
    expect(value(state, "largeStraightNow", "s1")).toBe(40);
  });

  it("4.1 and 4.2 include dice kept from an earlier roll", () => {
    const state = scenario([2, 2, 2, 4, 6], { kept: ["die-1"] });
    expect(value(state, "diceSum")).toBe(16);
    expect(value(state, "threeKindNow", "s1")).toBe(16);
  });
});

describe("5. A further five of a kind", () => {
  function extraState(fiveKind: number | null, values: Record<string, JsonValue> = {}): GameState {
    return scenario([4, 4, 4, 4, 4], { seatValues: { fiveKind, ...values } });
  }

  it("5.1 needs five equal dice and an already filled fiveKind box", () => {
    expect(value(extraState(null), "extraRule", "s1")).toBe(false);
    expect(value(extraState(0), "extraRule", "s1")).toBe(true);
    const ordinary = scenario([1, 2, 3, 4, 5], { seatValues: { fiveKind: 50 } });
    expect(value(ordinary, "extraRule", "s1")).toBe(false);
  });

  it("5.2 awards 100 points with 50 in fiveKind", () => {
    const result = applyAction(extraState(50), "score-fours");
    expect(seatValue(result.state, "s1", "fours")).toBe(20);
    expect(seatValue(result.state, "s1", "extraFives")).toBe(1);
    expect(value(result.state, "extraPoints", "s1")).toBe(100);
  });

  it("5.2 gives nothing extra with 0 in fiveKind", () => {
    const result = applyAction(extraState(0), "score-fours");
    expect(seatValue(result.state, "s1", "fours")).toBe(20);
    expect(seatValue(result.state, "s1", "extraFives")).toBe(0);
    expect(value(result.state, "extraPoints", "s1")).toBe(0);
  });

  it("5.2 does not award a bonus when fiveKind is filled for the first time", () => {
    const result = applyAction(extraState(null), "score-fiveKind");
    expect(seatValue(result.state, "s1", "fiveKind")).toBe(50);
    expect(seatValue(result.state, "s1", "extraFives")).toBe(0);
  });

  it("5.3a fills the matching upper box first", () => {
    const state = extraState(50);
    expect(value(state, "upperOpen", "s1")).toBe(true);
    expect(hasAction(state, "score-fours")).toBe(true);
    expect(offered(state, "score-fours").payload.points).toBe(20);
    expect(hasAction(state, "score-ones")).toBe(false);
    expect(hasAction(state, "score-threeKind")).toBe(false);
    expect(hasAction(state, "score-fullHouse")).toBe(false);
  });

  it("5.3b chooses between the two kind boxes after the upper box is full", () => {
    const state = extraState(50, { fours: 20 });
    expect(value(state, "upperOpen", "s1")).toBe(false);
    expect(value(state, "kindsOpen", "s1")).toBe(true);
    expect(offered(state, "score-threeKind").payload.points).toBe(20);
    expect(offered(state, "score-fourKind").payload.points).toBe(20);
    expect(hasAction(state, "score-fullHouse")).toBe(false);
    expect(hasAction(state, "score-ones")).toBe(false);
  });

  it("5.3c opens the four lower choices after both kind boxes are full", () => {
    const state = extraState(50, { fours: 20, threeKind: 20, fourKind: 20 });
    expect(value(state, "kindsOpen", "s1")).toBe(false);
    expect(offered(state, "score-fullHouse").payload.points).toBe(25);
    expect(offered(state, "score-smallStraight").payload.points).toBe(30);
    expect(offered(state, "score-largeStraight").payload.points).toBe(40);
    expect(offered(state, "score-chance").payload.points).toBe(20);
    expect(hasAction(state, "score-ones")).toBe(false);
    const result = applyAction(state, "score-fullHouse");
    expect(seatValue(result.state, "s1", "fullHouse")).toBe(25);
  });

  it("5.3d fills another upper box with zero only after steps a to c are full", () => {
    const state = extraState(50, valuesExcept(["ones"]));
    expect(offered(state, "score-ones").payload.points).toBe(0);
    const result = applyAction(state, "score-ones");
    expect(seatValue(result.state, "s1", "ones")).toBe(0);
  });
});

describe("6. End", () => {
  it("6.2 totals the upper bonus, lower boxes and extra points", () => {
    const state = scenario([1, 2, 3, 4, 5], {
      seatValues: {
        ones: 10,
        twos: 10,
        threes: 10,
        fours: 10,
        fives: 10,
        sixes: 13,
        threeKind: 15,
        fourKind: 20,
        fullHouse: 25,
        smallStraight: 30,
        largeStraight: 40,
        fiveKind: 50,
        chance: 15,
        extraFives: 1,
      },
    });
    expect(value(state, "upperSum", "s1")).toBe(63);
    expect(value(state, "upperBonus", "s1")).toBe(35);
    expect(value(state, "lowerTotal", "s1")).toBe(195);
    expect(value(state, "extraPoints", "s1")).toBe(100);
    expect(value(state, "grandTotal", "s1")).toBe(393);
    const score = makeProject().scoring?.score;
    expect(score).toBeDefined();
    expect(evaluateExpression(score!, { state, item: { kind: "seat", id: "s1" } })).toBe(393);
  });

  it("6.1 and 6.3 end with two tied winners sharing the place", () => {
    const state = scenario([1, 2, 3, 4, 5], {
      seatValues: valuesExcept(["ones"]),
      otherSeatValues: { s2: valuesExcept([]) },
    });
    const result = applyAction(state, "score-ones");
    expect(result.state.status).toBe("ended");
    expect(result.state.endReason).toBe("All boxes are filled");
    expect(result.state.ranks).toEqual({ s1: 1, s2: 1 });
    expect(result.state.results).toEqual({ s1: "draw", s2: "draw" });
    expect(result.state.scores?.s1).toBe(result.state.scores?.s2);
  });

  it("6.1 and 6.3 support one player and give that player the win", () => {
    const initial = start(1).state;
    expect(gameValue(initial, "currentSeat")).toBe("s1");
    expect(seatValue(initial, "s1", "startRoll")).toBeGreaterThanOrEqual(1);
    const state = scenario([1, 2, 3, 4, 5], {
      seatCount: 1,
      seatValues: valuesExcept(["ones"]),
    });
    const result = applyAction(state, "score-ones");
    expect(result.state.status).toBe("ended");
    expect(result.state.ranks).toEqual({ s1: 1 });
    expect(result.state.results).toEqual({ s1: "win" });
  });
});
