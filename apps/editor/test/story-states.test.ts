import { initializeGame, viewFor } from "@web-bg/engine";
import type { GameEvent, GameState } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { tellStory } from "../src/play/story.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

interface TestState {
  id: string;
  name: string;
  side?: "front" | "back";
}

function cardGame(states: readonly TestState[], current: string | null): GameState {
  const project = createDefaultProject();
  const card = project.componentDefinitions.find((definition) => definition.type === "card");
  if (card === undefined || card.appearance?.kind !== "card") throw new Error("Missing card");
  card.appearance.front.title = "Secret Card";
  card.states = states.map((state) => ({ ...state }));
  const state = structuredClone(
    initializeGame(project, "layout-default", createDefaultSeats(2), 42).state,
  );
  const instance = state.components.find((component) => component.id === "card");
  if (instance === undefined) throw new Error("Missing card instance");
  instance.state = current;
  return state;
}

function stateEvents(state: GameState, previous: string | null, next: string | null): GameEvent[] {
  const cause = { moveId: "turn", clauseId: null, effectId: null, parentSequence: null };
  const sequence = state.sequence.nextEventSequence;
  const move: GameEvent = {
    sequence,
    actor: "s1",
    type: "move.applied",
    cause,
    payload: { moveType: "custom.turn" },
    visibility: "public",
    viewers: [],
  };
  const changed: GameEvent = {
    ...move,
    sequence: sequence + 1,
    type: "component.stateChanged",
    payload: { componentId: "card", previous, state: next },
  };
  return [move, changed];
}

function storyTexts(state: GameState, previous: string | null, next: string | null): string[] {
  return tellStory(state, stateEvents(state, previous, next), viewFor(state, "s1")).flatMap(
    (turn) => turn.lines.map((line) => line.text),
  );
}

describe("state changes of face-down cards", () => {
  it("does not tell a change between two back states", () => {
    const state = cardGame(
      [
        { id: "back-a", name: "Back A", side: "back" },
        { id: "back-b", name: "Back B", side: "back" },
      ],
      "back-b",
    );
    expect(storyTexts(state, "back-a", "back-b")).toEqual([]);
  });

  it("tells face down without naming the card or its back states", () => {
    const state = cardGame(
      [
        { id: "front-a", name: "Front A", side: "front" },
        { id: "back-a", name: "Back A", side: "back" },
      ],
      "back-a",
    );
    const texts = storyTexts(state, "front-a", "back-a");
    expect(texts).toContain("A card was turned face down.");
    expect(texts.join(" ")).not.toContain("Secret Card");
    expect(texts.join(" ")).not.toContain("Back A");
  });

  it("tells face up without revealing the previous back state", () => {
    const state = cardGame(
      [
        { id: "back-a", name: "Back A", side: "back" },
        { id: "front-a", name: "Front A", side: "front" },
      ],
      "front-a",
    );
    const texts = storyTexts(state, "back-a", "front-a");
    expect(texts).toContain("A card was turned face up.");
    expect(texts.join(" ")).not.toContain("Back A");
  });

  it("uses shownName and state names for two visible front states", () => {
    const state = cardGame(
      [
        { id: "front-a", name: "Front A", side: "front" },
        { id: "front-b", name: "Front B", side: "front" },
      ],
      "front-b",
    );
    expect(storyTexts(state, "front-a", "front-b")).toContain(
      "Secret Card turned from Front A to Front B.",
    );
  });
});

describe("state changes of other pieces with a back", () => {
  it("tells a turned token without the names of its states", () => {
    const state = cardGame(
      [
        { id: "front-a", name: "Secret front", side: "front" },
        { id: "back-a", name: "Back A", side: "back" },
      ],
      "back-a",
    );
    const definition = state.project.componentDefinitions.find((entry) => entry.type === "card")!;
    const token = state.project.componentDefinitions.find((entry) => entry.type === "token")!;
    definition.type = "token";
    definition.appearance = structuredClone(token.appearance!);
    expect(storyTexts(state, "front-a", "back-a")).toContain("A piece was turned face down.");
    expect(storyTexts(state, "front-a", "back-a").join(" ")).not.toMatch(/Secret|Back A/);
    expect(storyTexts(state, "back-a", "front-a").join(" ")).not.toContain("Back A");
  });
});
