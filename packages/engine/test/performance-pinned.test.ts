// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import { apply, initializeGame } from "../src/index.js";
import type { GameState, Move, Project, Seat } from "../src/index.js";
import { setDerivedMemoEnabled } from "../src/derived-memo.js";
import { setComponentIndexEnabled } from "../src/component-index.js";
import { setExpressionCacheEnabled } from "../src/expression-cache.js";
import {
  layoutId as regicideLayout,
  project as regicideProject,
  seats as regicideSeats,
} from "./regicideFixtures.js";
import { makeSeats as yachtSeats } from "./yachtFixtures.js";

interface PinnedGame {
  seats: number;
  seed: number;
  moves: Move[];
}

interface GameSpec {
  project: Project;
  layoutId: string;
  seats: (count: number) => Seat[];
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL(path, import.meta.url), "utf8",
  )) as T;
}

const regicideGames = readJson<Record<string, PinnedGame>>("./fixtures/regicide-games.json");
const yachtGames = readJson<PinnedGame[]>("./fixtures/yacht-games.json");
const yachtProject = readJson<Project>("../../../apps/editor/src/samples/yacht.json");
const regicide: GameSpec = {
  project: regicideProject,
  layoutId: regicideLayout,
  seats: regicideSeats,
};
const yacht: GameSpec = {
  project: yachtProject,
  layoutId: yachtProject.layouts[0]!.id,
  seats: yachtSeats,
};

function refused(events: readonly { type: string }[]): boolean {
  return events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled");
}

function play(spec: GameSpec, game: PinnedGame): { state: GameState; events: unknown[] } {
  const initial = initializeGame(
    spec.project, spec.layoutId, spec.seats(game.seats), game.seed,
  );
  let state = initial.state;
  const events: unknown[] = [...initial.events];
  for (const move of game.moves) {
    const result = apply(state, move);
    if (refused(result.events)) throw new Error(`Refused pinned move ${move.id}.`);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

function setCaches(enabled: boolean): void {
  setDerivedMemoEnabled(enabled);
  setComponentIndexEnabled(enabled);
  setExpressionCacheEnabled(enabled);
}

function check(spec: GameSpec, game: PinnedGame): void {
  setCaches(true);
  const expected = play(spec, game);
  setCaches(false);
  try {
    const actual = play(spec, game);
    expect(JSON.stringify(actual)).toBe(JSON.stringify(expected));
  } finally {
    setCaches(true);
  }
}

afterEach(() => setCaches(true));

describe("pinned games with performance caches disabled", () => {
  for (const [name, game] of Object.entries(regicideGames)) {
    it(`replays Regicide ${name} byte for byte`, () => check(regicide, game), 120_000);
  }
  for (const [index, game] of yachtGames.entries()) {
    it(`replays Yacht game ${index + 1} byte for byte`, () => check(yacht, game), 120_000);
  }
});
