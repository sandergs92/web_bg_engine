// Run from the repository root with: npx vite-node packages/engine/test/findRegicideGames.ts
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync, writeFileSync } from "node:fs";
import type { Move } from "../src/index.js";
import { chooseRegicideMove, chooseStuckMove, playRegicide } from "./regicidePlayer.js";
import { evaluateRegicide, regicidePayment } from "./regicideHeuristics.js";
import { start } from "./regicideFixtures.js";
import { playByRollout } from "./rolloutPlayer.js";

declare const console: { log(...values: unknown[]): void };
declare const process: { argv: string[] };

type Fixture = { seats: number; seed: number; moves: Move[] };
type Key = "win1" | "win2" | "lossDamage2" | "lossNoMove2";

const reasons: Record<Key, string | null> = {
  win1: null,
  win2: null,
  lossDamage2: "Defeat: the damage could not be covered",
  lossNoMove2: "Defeat: no card to play and yielding is not allowed",
};
// @ts-expect-error URL and import.meta.url are supplied by the test runtime.
const fixtureUrl = new URL("./fixtures/regicide-games.json", import.meta.url);
const all = process.argv.includes("--all");
const existing = JSON.parse(readFileSync(fixtureUrl, "utf8")) as Partial<Record<Key, Fixture>>;
const fixtures: Partial<Record<Key, Fixture>> = all ? {} : existing;
const maximumSeed = 100;
const soloOptions = {
  rollouts: 150,
  depth: 14,
  evaluate: evaluateRegicide,
  policy: regicidePayment,
};

for (const key of ["win2", "lossDamage2", "lossNoMove2", "win1"] as const) {
  if (!all && key !== "win1") continue;
  if (key === "win1") {
    // Earlier searches found no solo win below seed 7. Seed 9 wins; it takes a few minutes.
    for (let seed = 7; seed <= 1000; seed += 1) {
      try {
        const game = playByRollout(start(1, seed), seed, soloOptions);
        if (game.state.results?.s1 !== "win") continue;
        fixtures.win1 = { seats: 1, seed, moves: game.moves };
        console.log(`win1: seed ${seed}, ${game.moves.length} moves, ${game.state.endReason}`);
        break;
      } catch {
        // A seed that reaches the move cap is simply not a pinned game.
      }
    }
    continue;
  }

  const seats = 2;
  const choose = key.startsWith("win") ? chooseRegicideMove : chooseStuckMove;
  for (let seed = 1; seed <= maximumSeed; seed += 1) {
    try {
      const game = playRegicide(seats, seed, choose);
      const won = Object.values(game.state.results ?? {}).every((result) => result === "win");
      const matches = key.startsWith("win") ? won : game.state.endReason === reasons[key];
      if (!matches) continue;
      fixtures[key] = { seats, seed, moves: game.moves };
      console.log(`${key}: seed ${seed}, ${game.moves.length} moves, ${game.state.endReason}`);
      break;
    } catch {
      // A seed that reaches the move cap is simply not a pinned game.
    }
  }
}

const required = all ? ["win1", "win2", "lossDamage2", "lossNoMove2"] as const : ["win1"] as const;
const missing = required.filter((key) => fixtures[key] === undefined);
if (missing.length > 0) throw new Error(`No games found for ${missing.join(", ")}.`);
writeFileSync(fixtureUrl, `${JSON.stringify(fixtures, null, 2)}\n`);
