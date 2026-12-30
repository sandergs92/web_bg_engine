import { describe, it } from "vitest";
import { randomPlayout } from "./yachtPlayout.js";

describe("Yacht random playout", () => {
  it("24 games across player counts and both values modes", () => {
    let index = 0;
    for (const values of ["all", "rules"] as const) {
      for (const seats of [1, 2, 4]) {
        for (let copy = 0; copy < 4; copy += 1) {
          randomPlayout(seats, 1000 + index, values);
          index += 1;
        }
      }
    }
  }, 120000);
});
