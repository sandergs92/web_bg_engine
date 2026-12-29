// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apply, initializeGame, legalMoves } from "../src/index.js";
import { resolveZoneMove } from "../src/zones.js";
import type { ApplyResult, GameEvent, GameState, Move, Project, Seat } from "../src/index.js";

type PinnedGame = { seats: number; seed: number; moves: Move[] };
type MoveSpec = readonly [actor: string, row: number, column: number];

const regicideProject = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/regicide.json", import.meta.url),
    "utf8",
  ),
) as Project;
const ticTacToeProject = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/tic-tac-toe.json", import.meta.url),
    "utf8",
  ),
) as Project;
const pinned = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("./fixtures/regicide-games.json", import.meta.url),
    "utf8",
  ),
) as { win2: PinnedGame; lossDamage2: PinnedGame; lossNoMove2: PinnedGame };

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function deepFreeze<T>(value: T): T {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function seats(count: number): Seat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "human",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}

function freezeResult(result: ApplyResult): void {
  deepFreeze(result.state.project);
  deepFreeze(result.state);
  for (const event of result.events) deepFreeze(event);
}

function play(
  initial: ApplyResult,
  moveFor: (state: GameState, index: number) => Move,
  count: number,
  freeze: boolean,
): { state: GameState; events: GameEvent[] } {
  let state = initial.state;
  const events = [...initial.events];
  if (freeze) freezeResult(initial);
  for (let index = 0; index < count; index += 1) {
    const result = apply(state, moveFor(state, index));
    expect(
      result.events.some(
        (event) => event.type === "move.rejected" || event.type === "move.cancelled",
      ),
    ).toBe(false);
    state = result.state;
    events.push(...result.events);
    if (freeze) freezeResult(result);
  }
  return { state, events };
}

function ticTacToeMove(state: GameState, [actor, row, column]: MoveSpec): Move {
  const move = legalMoves(state, actor).find((candidate) => {
    const cell = candidate.payload.cell as { row: number; column: number } | null;
    return cell?.row === row && cell?.column === column;
  });
  if (move === undefined) throw new Error(`No ${actor} move at ${row},${column}.`);
  return move;
}

const draw: MoveSpec[] = [
  ["s1", 0, 0],
  ["s2", 0, 1],
  ["s1", 0, 2],
  ["s2", 1, 1],
  ["s1", 1, 0],
  ["s2", 1, 2],
  ["s1", 2, 1],
  ["s2", 2, 0],
  ["s1", 2, 2],
];

describe("immutable returned data", () => {
  it.each(["win2", "lossDamage2", "lossNoMove2"] as const)(
    "replays pinned %s with frozen projects, states, and events",
    (key) => {
      const game = pinned[key];
      const initial = () =>
        initializeGame(clone(regicideProject), "regicide-layout", seats(game.seats), game.seed);
      const moveFor = (_state: GameState, index: number): Move => game.moves[index]!;
      const baseline = play(initial(), moveFor, game.moves.length, false);
      const frozen = play(initial(), moveFor, game.moves.length, true);
      expect(frozen.state.status).toBe("ended");
      expect(frozen).toEqual(baseline);
    },
    60_000,
  );

  it("replays a full tic-tac-toe game with frozen projects, states, and events", () => {
    const initial = () => initializeGame(clone(ticTacToeProject), "ttt-layout", seats(2), 7);
    const moveFor = (state: GameState, index: number): Move => ticTacToeMove(state, draw[index]!);
    const baseline = play(initial(), moveFor, draw.length, false);
    const frozen = play(initial(), moveFor, draw.length, true);
    expect(frozen.state.status).toBe("ended");
    expect(frozen).toEqual(baseline);
  }, 60_000);

  it("does not retain the caller's move payload in recorded events", () => {
    const initial = initializeGame(clone(regicideProject), "regicide-layout", seats(2), 4);
    const move = clone(pinned.win2.moves[0]!);
    const result = apply(initial.state, move);
    const events = clone(result.events);
    move.payload.componentId = "changed-after-apply";
    expect(result.events).toEqual(events);
  });

  it("shares unchanged records for a component move", () => {
    const before = initializeGame(
      clone(regicideProject),
      "regicide-layout",
      seats(2),
      pinned.win2.seed,
    ).state;
    const move = pinned.win2.moves[0]!;
    const result = resolveZoneMove(before, move);
    const id = move.payload.componentId as string;
    const component = (state: GameState, componentId: string) =>
      state.components.find((entry) => entry.id === componentId)!;
    const zone = (state: GameState, zoneId: string) =>
      state.zones.find((entry) => entry.id === zoneId)!;
    expect(component(result.state, "clubs-2")).toBe(component(before, "clubs-2"));
    expect(component(result.state, id)).not.toBe(component(before, id));
    expect(zone(result.state, "hand::s1")).not.toBe(zone(before, "hand::s1"));
    expect(zone(result.state, "attack")).not.toBe(zone(before, "attack"));
    expect(zone(result.state, "discard-pile")).toBe(zone(before, "discard-pile"));
    expect(result.state.seats[1]).toBe(before.seats[1]);
    expect(result.state).not.toBe(before);
  });

  it("handles refused moves and required declines on frozen states", () => {
    const initial = initializeGame(
      clone(regicideProject),
      "regicide-layout",
      seats(2),
      pinned.win2.seed,
    );
    freezeResult(initial);
    const move = pinned.win2.moves[0]!;
    const refused = apply(initial.state, {
      ...move,
      payload: { ...move.payload, componentId: "missing" },
    });
    expect(refused.events.at(-1)?.type).toBe("move.rejected");
    expect(refused.state).not.toBe(initial.state);

    let state = initializeGame(
      clone(regicideProject),
      "regicide-layout",
      seats(2),
      pinned.win2.seed,
    ).state;
    let pending: ApplyResult | undefined;
    for (const candidate of pinned.win2.moves) {
      const result = apply(state, candidate);
      state = result.state;
      if (state.pendingDecision?.required === true) {
        pending = result;
        break;
      }
    }
    expect(pending).toBeDefined();
    freezeResult(pending!);
    const pendingState = pending!.state;
    const declined = apply(pendingState, {
      id: "decline-frozen-required",
      type: "decision.decline",
      actor: pendingState.pendingDecision!.seatId,
      payload: {},
    });
    expect(declined.events.at(-1)?.type).toBe("move.rejected");
  }, 60_000);
});
