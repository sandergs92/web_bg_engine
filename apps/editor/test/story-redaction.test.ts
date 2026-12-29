import { apply, initializeGame, legalMoves, viewFor } from "@web-bg/engine";
import type { GameEvent, GameState } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { tellStory } from "../src/play/story.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { createDiceProject } from "./fixtures/diceProject.js";

function diceGame(): { state: GameState; events: readonly GameEvent[] } {
  const project = createDiceProject();
  const result = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(2), 42);
  return { state: result.state, events: result.events };
}

function event(sequence: number, type: string, payload: GameEvent["payload"]): GameEvent {
  return {
    sequence,
    actor: "s1",
    type,
    cause: { moveId: "move", clauseId: null, effectId: null, parentSequence: null },
    payload,
    visibility: "public",
    viewers: [],
  };
}

describe("roll log redaction", () => {
  it("omits rolls of pieces the viewer cannot see", () => {
    const { state, events } = diceGame();
    const move = legalMoves(state, "s1").find((candidate) => candidate.label === "Roll");
    if (move === undefined) throw new Error("Missing Roll");
    const result = apply(state, move);
    const view = viewFor(result.state, "s1");
    view.components = [];
    const lines = tellStory(result.state, [...events, ...result.events], view).flatMap((turn) =>
      turn.lines.map((line) => line.text),
    );
    expect(lines.some((text) => text.startsWith("Player 1 rolled"))).toBe(false);
  });

  it("says nothing when a card was and remains face down", () => {
    const project = createDefaultProject();
    const definition = project.componentDefinitions.find((candidate) => candidate.id === "card");
    if (definition === undefined) throw new Error("Missing card");
    definition.states = [{ id: "back", name: "Back", side: "back" }];
    const initial = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(2), 42);
    const state = structuredClone(initial.state);
    const card = state.components.find((candidate) => candidate.id === "card");
    if (card === undefined) throw new Error("Missing placed card");
    card.state = "back";
    const events = [
      event(1, "move.applied", { moveType: "custom.roll" }),
      event(2, "component.rolled", {
        componentId: "card",
        previous: "back",
        state: "back",
        value: 7,
      }),
    ];
    const lines = tellStory(state, events, viewFor(state, "s1")).flatMap((turn) =>
      turn.lines.map((line) => line.text),
    );
    expect(lines.some((text) => text.includes("rolled"))).toBe(false);
  });
});
