// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";

import { initializeGame } from "../src/index.js";
import type { ApplyResult, DerivedValuesMode, Project } from "../src/index.js";
import { makeSeats, randomPlayoutFrom } from "./townFixtures.js";

export const sample = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/town.json", import.meta.url),
    "utf8",
  ),
) as Project;

export const layoutId = sample.layouts[0]!.id;

export function startReal(count = 2, seed = 7, setup = true): ApplyResult {
  return initializeGame(sample, layoutId, makeSeats(count), seed, { setup });
}

export function randomRealPlayout(
  count: number,
  seed: number,
  maximumSteps = 2000,
  values: DerivedValuesMode = "rules",
  recordRefused = false,
) {
  const initial = startReal(count, seed);
  return randomPlayoutFrom(initial.state, seed, maximumSteps, initial.events, values, recordRefused);
}
