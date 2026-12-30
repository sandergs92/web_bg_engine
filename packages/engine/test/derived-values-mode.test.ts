// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  apply,
  initializeGame,
  possibleMoves,
  valuesRulesNotice,
  valuesRulesRead,
} from "../src/index.js";
import type {
  ApplyResult,
  GameEvent,
  GameState,
  Move,
  Project,
  Seat,
} from "../src/index.js";
import {
  project as regicideProject,
  start,
} from "./regicideFixtures.js";

type PinnedGame = { seats: number; seed: number; moves: Move[] };

const pinned = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("./fixtures/regicide-games.json", import.meta.url),
  "utf8",
)) as Record<string, PinnedGame>;
const ticTacToe = JSON.parse(readFileSync(
  // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
  new URL("../../../apps/editor/src/samples/tic-tac-toe.json", import.meta.url),
  "utf8",
)) as Project;
const ticTacToeSeats: Seat[] = [
  { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
  { id: "s2", kind: "human", displayName: "Player 2", attributes: [] },
];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function semanticState(state: GameState): unknown {
  return {
    attributes: state.attributes,
    components: state.components,
    endReason: state.endReason,
    generator: state.generator,
    phasePointer: state.phasePointer,
    ranking: state.ranking,
    ranks: state.ranks,
    results: state.results,
    scores: state.scores,
    seats: state.seats,
    status: state.status,
    turn: state.turn,
    zones: state.zones,
  };
}

function derivedIds(events: readonly GameEvent[]): unknown[] {
  return events
    .filter((event) => event.type === "derived.changed")
    .map((event) => event.payload.derivedValueId);
}

function otherEventTypes(events: readonly GameEvent[]): string[] {
  return events
    .filter((event) => event.type !== "derived.changed")
    .map((event) => event.type);
}

function replayRules(initial: ApplyResult, moves: readonly Move[]): ApplyResult {
  let state = initial.state;
  const events = [...initial.events];
  for (const move of moves) {
    const result = apply(state, move, { values: "rules" });
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

function checkPinnedGame(game: PinnedGame): void {
  const initial = start(game.seats, game.seed);
  const noticed = valuesRulesNotice(initial.state.project);
  let allState = initial.state;
  let rulesState = initial.state;
  const rulesEvents = [...initial.events];

  for (const move of game.moves) {
    for (const seat of allState.seats) {
      expect(possibleMoves(allState, seat.id)).toEqual(possibleMoves(rulesState, seat.id));
    }
    const allResult = apply(allState, move);
    expect(apply(allState, move, { values: "all" })).toEqual(allResult);
    const rulesResult = apply(rulesState, move, { values: "rules" });
    const expectedDerived = allResult.events.filter((event) =>
      event.type === "derived.changed" && noticed.has(String(event.payload.derivedValueId)));
    expect(derivedIds(rulesResult.events)).toEqual(derivedIds(expectedDerived));
    expect(otherEventTypes(rulesResult.events)).toEqual(otherEventTypes(allResult.events));
    expect(semanticState(rulesResult.state)).toEqual(semanticState(allResult.state));
    allState = allResult.state;
    rulesState = rulesResult.state;
    rulesEvents.push(...rulesResult.events);
  }

  expect(rulesState.status).toBe("ended");
  const replayed = replayRules(initial, game.moves);
  expect(replayed.state).toEqual(rulesState);
  expect(replayed.events).toEqual(rulesEvents);
}

describe("derived value modes", () => {
  it("skips exactly the interface-only values in the Regicide sample", () => {
    const read = valuesRulesRead(regicideProject);
    const unread = regicideProject.derivedValues
      .map((definition) => definition.id)
      .filter((id) => !read.has(id));
    expect(unread).toHaveLength(8);
  });

  it("reports no value changes in the samples, because none of their rules listens", () => {
    expect([...valuesRulesNotice(regicideProject)]).toEqual([]);
    expect([...valuesRulesNotice(ticTacToe)]).toEqual([]);
  });

  for (const [key, game] of Object.entries(pinned)) {
    it(`plays and replays ${key} in both modes`, () => {
      checkPinnedGame(game);
    }, 60_000);
  }

  it("replays rules mode after JSON state copies", () => {
    const game = pinned.win2;
    if (game === undefined) throw new Error("Missing pinned game.");
    const initial = start(game.seats, game.seed);
    const expected = replayRules(initial, game.moves);
    let state = clone(initial.state);
    const events = [...clone(initial.events)];
    for (const move of game.moves) {
      const result = apply(clone(state), move, { values: "rules" });
      state = result.state;
      events.push(...result.events);
    }
    expect({ state, events }).toEqual(expected);
  }, 60_000);

  it("keeps both modes identical when a rule counts all value changes", () => {
    const listening = clone(ticTacToe);
    listening.derivedValues.push({
      id: "changes",
      name: "Changes",
      sourceId: listening.derivedValues[0]!.sourceId,
      formula: { kind: "eventCount", eventType: "derived.changed" },
    });
    for (const action of listening.coreActions) {
      action.condition = {
        kind: "and",
        args: [action.condition, {
          kind: "neq",
          args: [
            { kind: "derived", derivedValueId: "changes" },
            { kind: "literal", value: -1 },
          ],
        }],
      };
    }
    const initial = initializeGame(listening, "ttt-layout", ticTacToeSeats, 7);
    const draw: Array<readonly [string, number, number]> = [
      ["s1", 0, 0], ["s2", 0, 1], ["s1", 0, 2], ["s2", 1, 1], ["s1", 1, 0],
      ["s2", 1, 2], ["s1", 2, 1], ["s2", 2, 0], ["s1", 2, 2],
    ];
    let allState = initial.state;
    let rulesState = initial.state;
    for (const [actor, row, column] of draw) {
      const move = possibleMoves(allState, actor).find((candidate) => {
        const cell = candidate.payload.cell as { row: number; column: number } | null;
        return cell?.row === row && cell.column === column;
      });
      if (move === undefined) throw new Error(`No ${actor} move at ${row},${column}.`);
      const allResult = apply(allState, move);
      const rulesResult = apply(rulesState, move, { values: "rules" });
      expect(rulesResult).toEqual(allResult);
      allState = allResult.state;
      rulesState = rulesResult.state;
    }
    expect(allState.status).toBe("ended");
    expect(rulesState).toEqual(allState);
  }, 60_000);
});
