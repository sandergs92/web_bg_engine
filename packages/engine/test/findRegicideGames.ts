// Run from the repository root with: npx vite-node packages/engine/test/findRegicideGames.ts
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { writeFileSync } from "node:fs";
import type { Move } from "../src/index.js";
import { chooseRegicideMove, chooseStuckMove, playRegicide } from "./regicidePlayer.js";

declare const console: { log(...values: unknown[]): void };

type Fixture = { seats: number; seed: number; moves: Move[] };
type Key = "win2" | "lossDamage2" | "lossNoMove2";

const reasons: Record<Key, string | null> = {
  win2: null,
  lossDamage2: "Defeat: the damage could not be covered",
  lossNoMove2: "Defeat: no card to play and yielding is not allowed",
};
const fixtures: Partial<Record<Key, Fixture>> = {};
const maximumSeed = 100;

for (const key of ["win2", "lossDamage2", "lossNoMove2"] as const) {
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

const missing = (["win2", "lossDamage2", "lossNoMove2"] as const).filter((key) => fixtures[key] === undefined);
if (missing.length > 0) throw new Error(`No games found for ${missing.join(", ")} through seed ${maximumSeed}.`);
// @ts-expect-error The engine tsconfig does not include Node's ambient types.
writeFileSync(new URL("./fixtures/regicide-games.json", import.meta.url), `${JSON.stringify(fixtures, null, 2)}\n`);
