import { describe, expect, it } from "vitest";

import { apply } from "../src/apply.js";
import { availableActions } from "../src/core-actions.js";
import { replayMoves } from "../src/replay.js";
import { GameOver, createRun, emit } from "../src/runtime.js";
import { finishGame, rankSeats } from "../src/scoring.js";
import type {
  CoreActionDefinition,
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  GameState,
  JsonValue,
  Move,
  TriggerDefinition,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const item = (): Expression => ({ kind: "item" });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function action(): CoreActionDefinition {
  return {
    id: "act", name: "act", condition: l(true), cost: l(0), sourceId: "source",
    moves: [{
      type: "attribute.set",
      payload: { holder: l({ kind: "game" }), attributeId: l("game-round"), value: l(3) },
    }],
    budgetExempt: false,
  };
}

function template(
  id: string, compiled: EffectNode, trigger?: TriggerDefinition,
): EffectTemplateDefinition {
  return {
    id, name: id, textPattern: "", parameters: {}, workspace: {}, compiled, sourceId: "source",
    ...(trigger === undefined ? {} : { trigger }),
  };
}

function setMove(value: JsonValue = 3): Move {
  return {
    id: "set", type: "attribute.set", actor: "s1",
    payload: { holder: { kind: "game" }, attributeId: "game-round", value },
  };
}

function scoringState(score: Expression = l(0), result?: Expression): GameState {
  const state = expressionState();
  state.project.phases = [];
  state.phasePointer = null;
  state.project.coreActions = [action()];
  state.project.standingRules = [];
  state.project.effectTemplates = [];
  state.project.scoring = {
    sourceId: "source", score, endReason: "done",
    ...(result === undefined ? {} : { result }),
  };
  state.scores = {};
  state.ranking = [];
  state.ranks = {};
  state.results = {};
  state.status = "playing";
  state.endReason = null;
  return state;
}

function endWithStandingRule(state: GameState): void {
  state.project.standingRules = [{
    id: "finish", name: "finish", sourceId: "source", effectTemplateId: "finish-effect",
    condition: l(true),
  }];
  state.project.effectTemplates.push(template("finish-effect", { kind: "endGame", reason: "rule-end" }));
}

function seatScores(state: GameState, values: Record<string, number>): void {
  for (const seat of state.seats) {
    seat.attributes.push({
      id: `points-${seat.id}`, definitionId: "points", name: "Points", type: "number",
      value: values[seat.id]!,
    });
  }
}

function seatScoreExpression(): Expression {
  return {
    kind: "attribute", holder: { kind: "seat", seatId: item() }, attributeId: "points",
  };
}

function outcomeAttribute(state: GameState, value: "win" | "loss"): void {
  state.attributes.push({
    id: "outcome", definitionId: "outcome", name: "Outcome", type: "string", value,
  });
}

describe("scores, ranks and results", () => {
  it("ranks highest scores first, preserves seat order for ties, and shares ranks", () => {
    expect(rankSeats(["s2", "s1", "s3"], { s2: 5, s1: 5, s3: 3 })).toEqual({
      ranking: ["s2", "s1", "s3"],
      ranks: { s2: 1, s1: 1, s3: 3 },
    });
  });

  it("updates scores in seat order with hidden events during play and exact replay", () => {
    const state = scoringState({
      kind: "attribute", holder: { kind: "game" }, attributeId: "round",
    });
    const first = apply(state, setMove(3));
    const second = apply(first.state, setMove(4));
    const firstScores = first.events.filter((event) => event.type === "score.changed");
    const secondScores = second.events.filter((event) => event.type === "score.changed");

    expect(firstScores.map((event) => event.payload)).toEqual([
      { seatId: "s2", previous: null, value: 3 },
      { seatId: "s1", previous: null, value: 3 },
    ]);
    expect(secondScores.map((event) => event.payload)).toEqual([
      { seatId: "s2", previous: 3, value: 4 },
      { seatId: "s1", previous: 3, value: 4 },
    ]);
    expect(firstScores.every((event) =>
      event.visibility === "hidden-from-all" &&
      event.cause.rule?.kind === "scoring" && event.cause.rule.id === "source"
    )).toBe(true);
    expect(first.state.scores).toEqual({ s2: 3, s1: 3 });
    expect(first.state.ranking).toEqual(["s2", "s1"]);
    expect(first.state.ranks).toEqual({ s2: 1, s1: 1 });
    const events = [...first.events, ...second.events];
    expect(replayMoves(state, [setMove(3), setMove(4)], events)).toEqual({
      state: second.state, events,
    });
  });

  it("distinguishes cooperative wins and losses when every seat ties for first", () => {
    for (const outcome of ["win", "loss"] as const) {
      const state = scoringState(l(5), {
        kind: "attribute", holder: { kind: "game" }, attributeId: "outcome",
      });
      outcomeAttribute(state, outcome);
      endWithStandingRule(state);
      const result = apply(state, setMove());
      expect(result.state.ranking).toEqual(["s2", "s1"]);
      expect(result.state.ranks).toEqual({ s2: 1, s1: 1 });
      expect(result.state.results).toEqual({ s2: outcome, s1: outcome });
      expect(result.events.filter((event) => event.type === "score.changed")
        .every((event) => event.visibility === "public")).toBe(true);
    }
  });

  it("uses default results for a sole winner and for a tied win", () => {
    const sole = scoringState(seatScoreExpression());
    seatScores(sole, { s2: 5, s1: 3 });
    endWithStandingRule(sole);
    const soleResult = apply(sole, setMove());
    expect(soleResult.state.results).toEqual({ s2: "win", s1: "loss" });
    expect(soleResult.state.ranks).toEqual({ s2: 1, s1: 2 });

    const tied = scoringState(seatScoreExpression());
    seatScores(tied, { s2: 5, s1: 5 });
    endWithStandingRule(tied);
    const tiedResult = apply(tied, setMove());
    expect(tiedResult.state.results).toEqual({ s2: "draw", s1: "draw" });
    expect(tiedResult.state.ranks).toEqual({ s2: 1, s1: 1 });
  });

  it("rolls back wrong score and result types", () => {
    for (const kind of ["score", "result"] as const) {
      const state = scoringState(
        kind === "score" ? l("wrong") : l(0),
        kind === "result" ? l("wrong") : undefined,
      );
      endWithStandingRule(state);
      const before = clone(state);
      const result = apply(state, setMove());
      expect(result.events.map((event) => event.type)).toEqual(["move.rejected"]);
      expect(result.state.status).toBe("playing");
      expect(result.state.scores).toEqual(before.scores);
      expect(state).toEqual(before);
    }
  });

  it("lets an after trigger react to score.changed and then settles", () => {
    const state = scoringState(l(1));
    state.project.effectTemplates.push(template("react", {
      kind: "setAttribute", holder: { kind: "game" }, attributeId: "game-name", value: l("reacted"),
    }, { eventType: "score.changed", timing: "after", optional: false, order: 0 }));
    const result = apply(state, setMove());
    expect(result.state.attributes.find((attribute) => attribute.id === "game-name")?.value)
      .toBe("reacted");
    expect(result.events.filter((event) => event.type === "score.changed")).toHaveLength(2);
    expect(result.state.pendingDecision).toBeNull();
  });

  it("settles again after a changed score even when no template reacts to it", () => {
    const current = scoringState({
      kind: "attribute", holder: { kind: "game" }, attributeId: "round",
    });
    current.modifiers.push({
      id: "until-score", sourceId: "card", ruleId: "rule", scope: { kind: "all" },
      duration: { kind: "event", eventType: "score.changed" }, value: true, startSequence: 0,
    });
    const result = apply(current, setMove(3));
    const types = result.events.map((entry) => entry.type);
    expect(result.state.modifiers).toEqual([]);
    expect(types.lastIndexOf("modifier.ended")).toBeGreaterThan(types.lastIndexOf("score.changed"));
  });

  it("finishes through an end phase with final scores and results", () => {
    const state = scoringState(l(2));
    state.project.coreActions = [action()];
    const phase = expressionState().project.phases[0]!;
    state.project.phases = [
      {
        ...phase, id: "current", kind: "phase", nextPhaseId: "end", active: l(["s1", "s2"]),
        endCondition: l(true), legalMoveIds: ["act"],
      },
      {
        ...phase, id: "end", kind: "end", nextPhaseId: null,
        endCondition: null, legalMoveIds: [],
      },
    ];
    state.phasePointer = "current";
    const move = availableActions(state, "s1")[0]!.moves[0]!;
    const result = apply(state, move);
    expect(result.state.status).toBe("ended");
    expect(result.state.endReason).toBe("done");
    expect(result.state.scores).toEqual({ s2: 2, s1: 2 });
    expect(result.state.results).toEqual({ s2: "draw", s1: "draw" });
    expect(result.events.at(-1)).toMatchObject({
      type: "game.ended",
      payload: { reason: "done", ranking: ["s2", "s1"], ranks: { s2: 1, s1: 1 } },
    });
  });

  it("closes an open when window before game.ended", () => {
    const state = scoringState(l(1));
    state.project.effectTemplates.push(template("finish", { kind: "endGame", reason: "window-end" }, {
      eventType: "attribute.set", timing: "when", optional: false, order: 0,
    }));
    const result = apply(state, setMove());
    const opened = result.events.filter((event) => event.type === "window.opened");
    const closed = result.events.filter((event) => event.type === "window.closed");
    expect(result.state.openWindows).toEqual([]);
    expect(closed).toHaveLength(opened.length);
    expect(closed.map((event) => event.payload)).toEqual(opened.map((event) => event.payload));
    expect(result.events.at(-1)?.type).toBe("game.ended");
    expect(result.events.findIndex((event) => event.type === "window.closed"))
      .toBeLessThan(result.events.findIndex((event) => event.type === "game.ended"));
  });

  it("closes nested windows innermost first", () => {
    const run = createRun("settle", scoringState(l(1)), null, []);
    const cause = { moveId: null, clauseId: null, effectId: null, parentSequence: null };
    for (const id of ["outer", "inner"]) {
      const opened = emit(run, {
        type: "window.opened", actor: null, cause,
        payload: { windowId: id, windowName: "move", timing: "when", moveType: "move" },
      });
      run.state.openWindows.push({
        id, name: "move", timing: "when", eventSequence: opened.sequence, cause, queuedEffects: [],
      });
    }
    expect(() => finishGame(run, "done")).toThrow(GameOver);
    expect(run.state.openWindows).toEqual([]);
    expect(run.events.filter((event) => event.type === "window.closed")
      .map((event) => event.payload.windowId)).toEqual(["inner", "outer"]);
  });
});
