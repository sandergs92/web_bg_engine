import { describe, expect, it } from "vitest";

import {
  apply,
  createGenerator,
  randomInteger,
  randomSelection,
  possibleMoves,
  validateRuleDefinitions,
} from "../src/index.js";
import type { ApplyResult, GameState } from "../src/index.js";
import {
  applyAction,
  atPhase,
  component,
  enterIncome,
  gameValue,
  makeProject,
  makeSeats,
  putCard,
  rules,
  scenario,
  seatValue,
  start,
  value,
  withDice,
  withGameValues,
  withGenerator,
  withSeatValues,
  zone,
} from "./townFixtures.js";

function fill(pattern: string, parameters: Record<string, unknown>): string {
  return pattern.replace(/\{([^{}]+)\}/g, (_placeholder, key: string) => {
    const value = parameters[key];
    return value === undefined || value === null ? "" : String(value);
  });
}

function finishPrompts(result: ApplyResult): ApplyResult {
  let state = result.state;
  const events = [...result.events];
  while (state.pendingDecision !== null) {
    const option = state.pendingDecision.options[0];
    if (option === undefined) throw new Error("A required prompt has no options.");
    const selected = randomSelection(option, createGenerator(1)).move;
    const next = apply(state, selected);
    if (next.events.some((event) => event.type === "move.rejected")) {
      throw new Error(`Prompt answer refused: ${JSON.stringify(next.events)}`);
    }
    events.push(...next.events);
    state = next.state;
  }
  return { state, events };
}

function diceFor(total: number): number[] {
  return total <= 6 ? [total] : [Math.floor(total / 2), Math.ceil(total / 2)];
}

function cardInstance(id: string): string {
  return id === "wheat-field" || id === "bakery" ? `${id}-m1` : `${id}-1`;
}

function hasCardEffect(result: ApplyResult, templateId: string, componentId: string): boolean {
  return result.events.some(
    (event) =>
      event.type === "effect.resolved" &&
      event.payload.templateId === templateId &&
      event.cause.componentId === componentId,
  );
}

function incomeWithCard(
  id: string,
  templateId: string,
  total: number,
  currentSeat: string,
): ApplyResult {
  let state = scenario({ currentSeat, dice: diceFor(total) });
  state = putCard(state, cardInstance(id), "s1");
  if (id === "business-center") {
    state = putCard(state, "wheat-field-m1", "s1");
    state = putCard(state, "ranch-1", "s2");
  }
  return finishPrompts(enterIncome(state));
}

function finishLandmark(state: GameState, id: string, seatId = "s1"): GameState {
  let next = putCard(state, cardInstance(id), seatId, "landmarks", "building");
  next = withSeatValues(next, seatId, { coins: 30 });
  next = atPhase(next, "build-step", seatId);
  const result = applyAction(next, "finish-landmark", seatId);
  expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
  return result.state;
}

function incomeFrom(state: GameState, currentSeat: string, total: number): ApplyResult {
  const next = atPhase(withDice(state, diceFor(total)), "again-step", currentSeat);
  return finishPrompts(enterIncome(next));
}

const rollCases = [
  {
    id: "wheat-field",
    rule: "4.1",
    template: "card-t1",
    low: 1,
    high: 1,
    bad: 2,
    own: true,
    other: true,
  },
  {
    id: "ranch",
    rule: "4.1",
    template: "card-t1",
    low: 2,
    high: 2,
    bad: 3,
    own: true,
    other: true,
  },
  {
    id: "bakery",
    rule: "4.4",
    template: "card-t2",
    low: 2,
    high: 3,
    bad: 4,
    own: true,
    other: false,
  },
  {
    id: "cafe",
    rule: "4.2",
    template: "card-t4",
    low: 3,
    high: 3,
    bad: 4,
    own: false,
    other: true,
  },
  {
    id: "convenience-store",
    rule: "4.4",
    template: "card-t2",
    low: 4,
    high: 4,
    bad: 5,
    own: true,
    other: false,
  },
  {
    id: "forest",
    rule: "4.1",
    template: "card-t1",
    low: 5,
    high: 5,
    bad: 6,
    own: true,
    other: true,
  },
  {
    id: "cheese-factory",
    rule: "4.4",
    template: "card-t3",
    low: 7,
    high: 7,
    bad: 8,
    own: true,
    other: false,
  },
  {
    id: "furniture-factory",
    rule: "4.4",
    template: "card-t3",
    low: 8,
    high: 8,
    bad: 9,
    own: true,
    other: false,
  },
  {
    id: "mine",
    rule: "4.1",
    template: "card-t1",
    low: 9,
    high: 9,
    bad: 10,
    own: true,
    other: true,
  },
  {
    id: "family-restaurant",
    rule: "4.2",
    template: "card-t4",
    low: 9,
    high: 10,
    bad: 8,
    own: false,
    other: true,
  },
  {
    id: "apple-orchard",
    rule: "4.1",
    template: "card-t1",
    low: 10,
    high: 10,
    bad: 9,
    own: true,
    other: true,
  },
  {
    id: "fruit-vegetable-market",
    rule: "4.4",
    template: "card-t3",
    low: 11,
    high: 12,
    bad: 10,
    own: true,
    other: false,
  },
  {
    id: "stadium",
    rule: "4.5",
    template: "card-t5",
    low: 6,
    high: 6,
    bad: 5,
    own: true,
    other: false,
  },
  {
    id: "tv-station",
    rule: "4.5",
    template: "card-t6",
    low: 6,
    high: 6,
    bad: 5,
    own: true,
    other: false,
  },
  {
    id: "business-center",
    rule: "4.5",
    template: "card-t7",
    low: 6,
    high: 6,
    bad: 5,
    own: true,
    other: false,
  },
] as const;

describe("Dice town rules", () => {
  describe("1. Goal and players", () => {
    it("1.1 and 2.1 set up a valid game for two to four players", () => {
      const project = makeProject();
      for (const count of [2, 3, 4]) {
        const seats = makeSeats(count);
        expect(() => validateRuleDefinitions(project, seats)).not.toThrow();
        const initial = start(count);
        expect(initial.state.seats).toHaveLength(count);
        expect(gameValue(initial.state, "currentSeat")).toBe("s1");
        for (const seat of seats) {
          expect(seatValue(initial.state, seat.id, "coins")).toBe(3);
          expect(zone(initial.state, `town::${seat.id}`).componentIds).toHaveLength(2);
          expect(zone(initial.state, `landmarks::${seat.id}`).componentIds).toHaveLength(4);
        }
      }
      expect(() => start(1)).toThrow();
      expect(() => start(5)).toThrow();
    });
  });

  describe("2. Setup and card texts", () => {
    it("card texts are exactly the filled text of their eleven shared templates", () => {
      const templates = rules.effectTemplates.filter(
        (template: { sourceId: string }) => template.sourceId === "town-cards",
      );
      expect(templates).toHaveLength(11);
      const counts: Record<string, number> = {};
      for (const [id, card] of Object.entries(rules.cards) as Array<
        [
          string,
          {
            clauses: Array<{
              sourceText: string;
              effectTemplateId: string;
              parameters: Record<string, unknown>;
            }>;
          },
        ]
      >) {
        expect(card.clauses).toHaveLength(1);
        const clause = card.clauses[0]!;
        const template = templates.find(
          (candidate: { id: string }) => candidate.id === clause.effectTemplateId,
        );
        if (template === undefined) throw new Error(`Missing template ${clause.effectTemplateId}.`);
        const parameters = { ...template.parameters, ...clause.parameters };
        expect(fill(template.textPattern, parameters)).toBe(clause.sourceText);
        counts[template.id] = (counts[template.id] ?? 0) + 1;
        expect(id.length).toBeGreaterThan(0);
      }
      expect(counts).toEqual({
        "card-t1": 5,
        "card-t2": 2,
        "card-t3": 3,
        "card-t4": 2,
        "card-t5": 1,
        "card-t6": 1,
        "card-t7": 1,
        "card-t8": 1,
        "card-t9": 1,
        "card-t10": 1,
        "card-t11": 1,
      });
    });
    it("spoken roll and amount parameters agree with low, high and n", () => {
      const cards = Object.entries(rules.cards) as Array<
        [
          string,
          {
            attributes: Array<{ id: string; defaultValue: unknown }>;
            clauses: Array<{ parameters: Record<string, unknown> }>;
          },
        ]
      >;
      for (const [id, card] of cards) {
        const attribute = (name: string): unknown =>
          card.attributes.find((candidate) => candidate.id === name)?.defaultValue;
        const low = attribute("low");
        const high = attribute("high");
        for (const clause of card.clauses) {
          const parameters = clause.parameters;
          if (!("roll" in parameters) && !("amount" in parameters)) continue;
          expect(parameters.low, `${id} low`).toBe(low);
          expect(parameters.high, `${id} high`).toBe(high);
          const roll = low === high ? String(low) : `${String(low)} to ${String(high)}`;
          expect(parameters.roll, `${id} roll`).toBe(roll);
          if (!("amount" in parameters)) continue;
          const n = parameters.n;
          expect(typeof n, `${id} n`).toBe("number");
          const amount = n === 0 ? "" : n === 1 ? "1 coin" : `${String(n)} coins`;
          expect(parameters.amount, `${id} amount`).toBe(amount);
        }
      }
    });

    it("2.2 and 2.3 leave 84 market cards and unused starting cards in the box", () => {
      const two = start(2).state;
      expect(zone(two, "market").componentIds).toHaveLength(84);
      expect(zone(two, "box").componentIds).toHaveLength(12);
      expect(
        new Set(
          zone(two, "market").componentIds.map((id) => {
            const cell = component(two, id).cell;
            return `${cell?.row}:${cell?.column}`;
          }),
        ),
      ).toHaveLength(15);
      const four = start(4).state;
      expect(zone(four, "market").componentIds).toHaveLength(84);
      expect(zone(four, "box").componentIds).toEqual([]);
    });

    it("2.4 play proceeds clockwise after the build step", () => {
      const state = atPhase(scenario({ phase: "build-step" }), "build-step", "s1");
      const result = applyAction(state, "build-nothing", "s1");
      expect(gameValue(result.state, "currentSeat")).toBe("s2");
      expect(result.state.phasePointer).toBe("roll-step");
    });
  });

  describe("3. A turn: roll", () => {
    it("3.1 rolls one die and enters income through the phase flow", () => {
      const one = applyAction(scenario({ phase: "roll-step", dice: [1, 2] }), "roll-one", "s1");
      expect(one.events.some((event) => event.type === "move.rejected")).toBe(false);
      expect(gameValue(one.state, "diceCount")).toBe(1);
      expect(component(one.state, "die-2").state).toBeNull();
      expect(one.state.phasePointer).toBe("build-step");
      const income = enterIncome(scenario({ phase: "income", dice: [3, 4] }));
      expect(income.events.some((event) => event.type === "move.rejected")).toBe(false);
      expect(income.state.phasePointer).toBe("build-step");
    });

    it("3.2 and 3.3 Train Station rolls two and Radio Tower rolls once again", () => {
      const train = finishLandmark(scenario(), "train-station");
      const two = applyAction(atPhase(withDice(train, [1, 2]), "roll-step", "s1"), "roll-two", "s1");
      expect(two.events.some((event) => event.type === "move.rejected")).toBe(false);
      expect(gameValue(two.state, "diceCount")).toBe(2);
      const radio = finishLandmark(scenario(), "radio-tower");
      const first = applyAction(atPhase(withDice(radio, [1, 2]), "roll-step", "s1"), "roll-one", "s1");
      expect(first.state.phasePointer).toBe("again-step");
      const again = applyAction(first.state, "roll-again", "s1");
      expect(again.events.some((event) => event.type === "move.rejected")).toBe(false);
      expect(gameValue(again.state, "rolledAgain")).toBe(true);
      expect(again.state.phasePointer).toBe("build-step");
      const another = atPhase(again.state, "again-step", "s1");
      expect(possibleMoves(another, "s1").some((move) => move.id.startsWith("roll-again:"))).toBe(
        false,
      );
    });
  });

  describe("4. A turn: income", () => {
    it.each(rollCases)("$rule $id fits and misses on own and another player's roll", (testCase) => {
      const fittingOwn = incomeWithCard(testCase.id, testCase.template, testCase.low, "s1");
      const fittingOther = incomeWithCard(testCase.id, testCase.template, testCase.low, "s2");
      const missingOwn = incomeWithCard(testCase.id, testCase.template, testCase.bad, "s1");
      const missingOther = incomeWithCard(testCase.id, testCase.template, testCase.bad, "s2");
      const id = cardInstance(testCase.id);
      expect(hasCardEffect(fittingOwn, testCase.template, id)).toBe(testCase.own);
      expect(hasCardEffect(fittingOther, testCase.template, id)).toBe(testCase.other);
      expect(hasCardEffect(missingOwn, testCase.template, id)).toBe(false);
      expect(hasCardEffect(missingOther, testCase.template, id)).toBe(false);
    });

    it.each([2, 3])("4.1 works once for each of %i copies", (copies) => {
      let state = scenario({ dice: [1] });
      for (let index = 1; index <= copies; index += 1) {
        state = putCard(state, `wheat-field-m${index}`, "s1");
      }
      const result = incomeFrom(state, "s1", 1);
      expect(seatValue(result.state, "s1", "coins")).toBe(3 + copies);
    });

    it("4.7 pays only what the roller has and never makes coins negative", () => {
      let state = scenario({ currentSeat: "s2", dice: [4, 5] });
      state = putCard(state, "family-restaurant-1", "s1");
      state = withSeatValues(state, "s2", { coins: 1 });
      const result = incomeFrom(state, "s2", 9);
      expect(seatValue(result.state, "s1", "coins")).toBe(4);
      expect(seatValue(result.state, "s2", "coins")).toBe(0);
    });

    it("4.8 pays the player on the right first, then counterclockwise", () => {
      let state = scenario({ seatCount: 3, currentSeat: "s1", dice: [4, 5] });
      state = putCard(state, "family-restaurant-1", "s3");
      state = putCard(state, "family-restaurant-2", "s2");
      const result = incomeFrom(state, "s1", 9);
      expect(seatValue(result.state, "s3", "coins")).toBe(5);
      expect(seatValue(result.state, "s2", "coins")).toBe(4);
      expect(seatValue(result.state, "s1", "coins")).toBe(0);
    });

    it("4.9 Shopping Mall raises bread and cup, but not a factory", () => {
      const mall = withSeatValues(finishLandmark(scenario(), "shopping-mall"), "s1", { coins: 3 });
      const bread = incomeFrom(putCard(mall, "bakery-m1", "s1"), "s1", 2);
      expect(seatValue(bread.state, "s1", "coins")).toBe(5);
      const cup = incomeFrom(putCard(mall, "cafe-1", "s1"), "s2", 3);
      expect(seatValue(cup.state, "s1", "coins")).toBe(5);
      expect(seatValue(cup.state, "s2", "coins")).toBe(1);
      let factory = putCard(mall, "cheese-factory-1", "s1");
      factory = putCard(factory, "ranch-1", "s1");
      const factoryResult = incomeFrom(factory, "s1", 7);
      expect(seatValue(factoryResult.state, "s1", "coins")).toBe(6);
    });
    it("4.6 resolves red income before blue and green income", () => {
      let state = scenario({ currentSeat: "s2", dice: [3] });
      state = putCard(state, "cafe-1", "s1");
      state = putCard(state, "bakery-m1", "s2");
      const result = incomeFrom(state, "s2", 3);
      const resolved = result.events.filter(
        (event) =>
          event.type === "effect.resolved" && String(event.payload.templateId).startsWith("card-"),
      );
      const red = resolved.findIndex((event) => event.payload.templateId === "card-t4");
      const green = resolved.findIndex((event) => event.payload.templateId === "card-t2");
      expect(red).toBeGreaterThanOrEqual(0);
      expect(green).toBeGreaterThan(red);
      const templates = makeProject().effectTemplates;
      expect(templates.find((template) => template.id === "card-t1")?.trigger?.order).toBe(3);
      expect(templates.find((template) => template.id === "card-t5")?.trigger?.order).toBe(4);
    });

    it("4.10 the bank never runs out", () => {
      let state = putCard(scenario({ dice: [1] }), "wheat-field-m1", "s1");
      state = withGameValues(state, { coins: -100 });
      const result = incomeFrom(state, "s1", 1);
      expect(seatValue(result.state, "s1", "coins")).toBe(4);
      expect(gameValue(result.state, "coins")).toBe(-101);
    });

    it("4.5 purple cards take from each other player and cap the payment", () => {
      let state = scenario({ seatCount: 3, currentSeat: "s1", dice: [6] });
      state = putCard(state, "stadium-1", "s1");
      state = withSeatValues(state, "s2", { coins: 1 });
      const result = incomeFrom(state, "s1", 6);
      expect(seatValue(result.state, "s1", "coins")).toBe(6);
      expect(seatValue(result.state, "s2", "coins")).toBe(0);
      expect(seatValue(result.state, "s3", "coins")).toBe(1);
    });

    it("4.5 Business Center exchanges ordinary cards and leaves tower cards alone", () => {
      let state = scenario({ currentSeat: "s1", dice: [6] });
      state = putCard(state, "business-center-1", "s1");
      state = putCard(state, "wheat-field-m1", "s1");
      state = putCard(state, "ranch-1", "s2");
      state = putCard(state, "stadium-1", "s2");
      const result = finishPrompts(enterIncome(state));
      expect(component(result.state, "wheat-field-m1").zoneId).toBe("town::s2");
      expect(component(result.state, "ranch-1").zoneId).toBe("town::s1");
      expect(component(result.state, "business-center-1").zoneId).toBe("town::s1");
      expect(component(result.state, "stadium-1").zoneId).toBe("town::s2");
    });
  });

  describe("5. A turn: build", () => {
    it("5.1 and 5.4 carry variable prices without trusting the payload", () => {
      const project = makeProject();
      for (const id of ["build-market-card", "finish-landmark"]) {
        expect(project.coreActions.find((action) => action.id === id)?.cost).toEqual({
          kind: "literal",
          value: null,
        });
      }
      let state = atPhase(scenario({ phase: "build-step" }), "build-step", "s1");
      state = withSeatValues(state, "s1", { coins: 30 });
      const move = possibleMoves(state, "s1").find((candidate) => {
        if (!candidate.id.startsWith("build-market-card:")) return false;
        const cell = component(state, String(candidate.payload.componentId)).cell;
        return cell?.row === 0 && cell.column === 0;
      });
      expect(move?.label).toBe("Build {componentId} for {price}");
      expect(move?.payload.price).toBe(1);
      const forged = apply(state, { ...move!, payload: { ...move!.payload, price: 999 } });
      expect(forged.events.some((event) => event.type === "move.rejected")).toBe(true);
      expect(seatValue(forged.state, "s1", "coins")).toBe(30);
      const poor = withSeatValues(state, "s1", { coins: 0 });
      expect(possibleMoves(poor, "s1").some((candidate) => candidate.id.startsWith("build-market-card:"))).toBe(
        false,
      );
      let finishState = putCard(scenario(), "radio-tower-1", "s1", "landmarks", "building");
      finishState = withSeatValues(finishState, "s1", { coins: 30 });
      finishState = atPhase(finishState, "build-step", "s1");
      const finish = possibleMoves(finishState, "s1").find((candidate) =>
        candidate.id.startsWith("finish-landmark:"),
      );
      expect(finish?.label).toBe("Finish {componentId} for {price}");
      expect(finish?.payload.price).toBe(22);
    });

    it("5.1 and 5.2 build the top card, pay its cost, and leave an empty pile empty", () => {
      let state = atPhase(scenario({ phase: "build-step" }), "build-step", "s1");
      state = withSeatValues(state, "s1", { coins: 30 });
      const topMove = possibleMoves(state, "s1").find((move) => {
        if (!move.id.startsWith("build-market-card:")) return false;
        const cell = component(state, String(move.payload.componentId)).cell;
        return cell?.row === 0 && cell.column === 0;
      });
      expect(topMove?.payload.componentId).toBe("wheat-field-m6");
      for (let index = 1; index <= 5; index += 1) {
        state = putCard(state, `wheat-field-m${index}`, "s2");
      }
      const last = possibleMoves(state, "s1").find(
        (move) => move.id.startsWith("build-market-card:") && move.payload.componentId === "wheat-field-m6",
      );
      expect(last).toBeDefined();
      const result = apply(state, last!);
      expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
      expect(component(result.state, "wheat-field-m6").zoneId).toBe("town::s1");
      expect(
        zone(result.state, "market").componentIds.filter((id) => {
          const cell = component(result.state, id).cell;
          return cell?.row === 0 && cell.column === 0;
        }),
      ).toEqual([]);
      expect(seatValue(result.state, "s1", "coins")).toBe(29);
      expect(gameValue(result.state, "coins")).toBe(1);
    });

    it("5.3 refuses a second purple card", () => {
      let state = putCard(scenario({ phase: "build-step" }), "stadium-1", "s1");
      state = withSeatValues(state, "s1", { coins: 30 });
      state = atPhase(state, "build-step", "s1");
      expect(
        possibleMoves(state, "s1").some(
          (move) =>
            move.id.startsWith("build-market-card:") && String(move.payload.componentId).startsWith("stadium-"),
        ),
      ).toBe(false);
      const result = apply(state, {
        id: "second-purple",
        type: "component.move",
        actor: "s1",
        payload: {
          componentId: "stadium-2",
          toZoneId: "town::s1",
          position: null,
          cell: null,
        },
      });
      expect(result.events.some((event) => event.type === "move.rejected")).toBe(true);
      expect(component(result.state, "stadium-2").zoneId).toBe("market");
    });

    it("1.2 wins immediately when the fourth landmark is finished in the build step", () => {
      let state = scenario({ phase: "build-step" });
      for (const id of ["train-station-1", "shopping-mall-1", "amusement-park-1"]) {
        state = putCard(state, id, "s1", "landmarks", "built");
      }
      state = putCard(state, "radio-tower-1", "s1", "landmarks", "building");
      state = withSeatValues(state, "s1", { coins: 30 });
      state = atPhase(state, "build-step", "s1");
      const result = applyAction(state, "finish-landmark", "s1");
      expect(result.events.some((event) => event.type === "move.rejected")).toBe(false);
      expect(result.state.status).toBe("ended");
      expect(result.state.results).toEqual({ s1: "win", s2: "loss" });
    });
    it("5.4 and 5.5 landmarks can be finished in any order and work at once", () => {
      let state = finishLandmark(scenario(), "radio-tower");
      state = finishLandmark(state, "train-station");
      expect(value(state, "mayRollAgain", "s1")).toBe(true);
      expect(value(state, "mayRollTwo", "s1")).toBe(true);
    });
  });

  describe("6. A further turn", () => {
    it("6.1 doubles, only the second roll, and doubles in the further turn", () => {
      expect(value(scenario({ dice: [4, 4] }), "isDoubles")).toBe(true);
      expect(value(scenario({ dice: [4, 5] }), "isDoubles")).toBe(false);
      expect(value(scenario({ dice: [4] }), "isDoubles")).toBe(false);
      const park = finishLandmark(scenario(), "amusement-park");
      const doubled = incomeFrom(park, "s1", 8);
      expect(gameValue(doubled.state, "extraTurn")).toBe(true);
      const further = applyAction(doubled.state, "build-nothing", "s1");
      expect(gameValue(further.state, "currentSeat")).toBe("s1");
      expect(further.state.phasePointer).toBe("roll-step");
      const secondDoubled = incomeFrom(
        withGameValues(further.state, { extraTurn: false }),
        "s1",
        8,
      );
      expect(gameValue(secondDoubled.state, "extraTurn")).toBe(true);
      const anotherFurther = applyAction(secondDoubled.state, "build-nothing", "s1");
      expect(gameValue(anotherFurther.state, "currentSeat")).toBe("s1");

      let both = finishLandmark(scenario(), "amusement-park");
      both = finishLandmark(both, "radio-tower");
      let seed = 1;
      let faces = [4, 4];
      while (faces[0] === faces[1]) {
        let generator = createGenerator(seed);
        const first = randomInteger(generator, 0, 5);
        generator = first.state;
        const second = randomInteger(generator, 0, 5);
        faces = [first.value + 1, second.value + 1];
        seed += 1;
      }
      let secondRoll = atPhase(withDice(both, [4, 4]), "again-step", "s1");
      secondRoll = withGameValues(secondRoll, { rolledAgain: false, extraTurn: false });
      secondRoll = withGenerator(secondRoll, seed);
      const notDoubles = applyAction(secondRoll, "roll-again", "s1");
      expect(notDoubles.events.some((event) => event.type === "move.rejected")).toBe(false);
      expect(gameValue(notDoubles.state, "extraTurn")).toBe(false);
      const next = applyAction(notDoubles.state, "build-nothing", "s1");
      expect(gameValue(next.state, "currentSeat")).toBe("s2");
    });
  });
});
