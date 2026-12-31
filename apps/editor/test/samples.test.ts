import { viewFor } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import { loadSampleProject, sampleSeatCount } from "../src/workspaceState.js";
import { offeredMoves } from "../src/playMoves.js";
import { createPlaySession } from "../src/playSession.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";

describe("project samples", () => {
  it("loads every sample into a fresh, independent project", () => {
    expect(samples.map((sample) => sample.name)).toEqual([
      "Tic-tac-toe",
      "Regicide",
      "Yacht dice",
      "Hex",
      "Dice town",
    ]);
    for (const sample of samples) {
      const first = sample.load();
      const second = sample.load();
      expect(first).toEqual(second);
      expect(first).not.toBe(second);
      expect(first.layouts).not.toBe(second.layouts);
      first.name = "Changed copy";
      first.layouts[0]!.name = "Changed layout";
      expect(second.name).not.toBe("Changed copy");
      expect(second.layouts[0]!.name).not.toBe("Changed layout");
      expect(sample.load()).toEqual(second);
    }
  });

  it("chooses the first layout and a playable default seat count", () => {
    const project = createDefaultProject();
    expect(sampleSeatCount(project)).toBe(2);
    project.seatRange = { minimum: 1, maximum: 4 };
    expect(sampleSeatCount(project)).toBe(2);
    project.seatRange = { minimum: 3, maximum: 4 };
    expect(sampleSeatCount(project)).toBe(3);
    project.seatRange = { minimum: 1, maximum: 1 };
    expect(sampleSeatCount(project)).toBe(1);
    for (const sample of samples) {
      const loaded = loadSampleProject(sample.id);
      expect(loaded.layoutId).toBe(loaded.project.layouts[0]?.id);
      expect(loaded.seats).toHaveLength(sampleSeatCount(loaded.project));
      expect(loaded.state.layoutId).toBe(loaded.layoutId);
    }
    expect(() => loadSampleProject("not-a-sample")).toThrow(/unknown project sample/i);
  });

  it("starts every allowed seat count and offers the acting seat a move", () => {
    for (const sample of samples) {
      const project = sample.load();
      const layoutId = project.layouts[0]!.id;
      const range = project.seatRange;
      const counts =
        range === undefined
          ? [2]
          : Array.from(
              { length: range.maximum - range.minimum + 1 },
              (_, index) => range.minimum + index,
            );
      for (const count of counts) {
        const session = createPlaySession(project, layoutId, createDefaultSeats(count), 42);
        const firstSeat = session.seats[0]!.id;
        const view = viewFor(session.state, firstSeat);
        const actor = view.waitingFor ?? view.activeSeats[0] ?? firstSeat;
        expect(
          offeredMoves(session.state, actor),
          `${sample.id} with ${count} seats`,
        ).not.toHaveLength(0);
      }
    }
  });
});
