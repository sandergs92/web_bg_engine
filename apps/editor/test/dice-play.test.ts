import { apply, initializeGame, legalMoves, viewFor } from "@web-bg/engine";
import type { GameEvent, GameState } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { readChoices } from "../src/play/choices.js";
import { resolveSelection } from "../src/play/resolve.js";
import { tellStory } from "../src/play/story.js";
import { drawDie } from "../src/table/draw/die.js";
import { layoutTable } from "../src/table/layout.js";
import { buildScene } from "../src/table/scene.js";
import type { Scene } from "../src/table/scene.js";
import { diceFramesAt, mergeDiceMotion, planDiceMotion } from "../src/table/stage/useDiceMotion.js";
import { sceneTooltipText } from "../src/table/stage/tooltipText.js";
import { tablePalette } from "../src/theme/palette.js";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { createDiceProject } from "./fixtures/diceProject.js";
import { fakeContext } from "./fakeContext.js";

function game(): { state: GameState; events: readonly GameEvent[] } {
  const project = createDiceProject();
  const result = initializeGame(project, "dice-layout", createDefaultSeats(2), 42);
  return { state: result.state, events: result.events };
}

function shown(state: GameState) {
  return {
    pieces: new Set(state.components.map((component) => component.id)),
    zones: new Set(state.zones.map((zone) => zone.id)),
  };
}

function sceneFor(state: GameState): Scene {
  const view = viewFor(state, "s1");
  const layout = layoutTable(state, { viewer: "s1", view, play: true });
  return buildScene({
    state,
    layout,
    view,
    viewer: "s1",
    values: view.derivedValues ?? {},
    size: { width: 1120, height: 780 },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    camera: null,
    measure: (text, size) => text.length * size * 0.55,
  });
}

function rollAll(state: GameState) {
  const move = legalMoves(state, "s1").find((candidate) => candidate.label === "Roll");
  if (move === undefined) throw new Error("Missing Roll move");
  return apply(state, move);
}

describe("dice and piece choices in Play", () => {
  it("keeps selection moves separate and resolves the chosen payload", () => {
    const { state } = game();
    const choices = readChoices(state, "s1", shown(state));
    expect(choices.selections).toHaveLength(1);
    expect(choices.buttons.map((button) => button.label)).toEqual(["Roll"]);
    const selection = choices.selections[0]!;
    expect(selection.move.payload.dice).toEqual(["die-1", "die-2"]);
    const resolved = resolveSelection(selection, ["die-3", "die-5"]);
    expect(resolved.payload.dice).toEqual(["die-3", "die-5"]);
    expect(selection.move.payload.dice).toEqual(["die-1", "die-2"]);
  });

  it("leaves another move on an ambiguous piece in the action bar", () => {
    const project = createDiceProject();
    project.coreActions.push({
      id: "inspect",
      name: "Inspect",
      condition: { kind: "literal", value: true },
      cost: { kind: "literal", value: null },
      effectTemplateId: null,
      sourceId: "source-rulebook",
      moves: [
        {
          type: "custom.inspect",
          payload: { componentId: { kind: "literal", value: "die-1" } },
        },
      ],
      budgetExempt: true,
    });
    const state = initializeGame(project, "dice-layout", createDefaultSeats(2), 42).state;
    const choices = readChoices(state, "s1", shown(state));
    expect(choices.pieceMoves.has("die-1")).toBe(false);
    expect(choices.buttons.map((button) => button.label)).toContain("Inspect");
    expect(choices.selections).toHaveLength(1);
  });

  it("draws a blank unrolled die and large pips or fitted text", () => {
    const { state } = game();
    const definition = state.project.componentDefinitions[0]!;
    const box = { x: 0, y: 0, width: 60, height: 60 };
    const palette = tablePalette("light");
    const blank = fakeContext();
    drawDie(blank.context, { definition, state: null, box, palette });
    expect(blank.calls.filter((call) => call.name === "arc")).toHaveLength(0);
    expect(blank.texts).toHaveLength(0);
    const rolled = fakeContext();
    drawDie(rolled.context, { definition, state: "face-5", box, palette });
    const pips = rolled.calls.filter((call) => call.name === "arc");
    expect(pips).toHaveLength(5);
    expect(pips[0]?.args[2]).toBeCloseTo(4.8);
    const textDefinition = structuredClone(definition);
    if (textDefinition.appearance?.kind !== "die") throw new Error("Missing die");
    textDefinition.appearance.faces = textDefinition.appearance.faces.map((face) => ({
      ...face,
      value: null,
      text: "A long face",
    }));
    textDefinition.icons = [];
    const text = fakeContext();
    drawDie(text.context, {
      definition: textDefinition,
      state: "face-1",
      box,
      palette,
    });
    expect(text.texts.length).toBeGreaterThan(0);
    const fonts = text.writes.filter((write) => write.name === "font");
    const sizes = fonts.map((write) => {
      const match = String(write.value).match(/([\d.]+)px/);
      return match === null ? 0 : Number(match[1]);
    });
    expect(Math.max(...sizes)).toBeLessThanOrEqual(33);
  });

  it("names a visible die and its rolled value in the tooltip", () => {
    const { state } = game();
    const result = rollAll(state);
    const current = result.state;
    const scene = sceneFor(current);
    const item = scene.items.find(
      (candidate) => candidate.kind === "piece" && candidate.piece.componentId === "die-1",
    );
    if (item?.kind !== "piece") throw new Error("Missing die");
    const layout = layoutTable(current, {
      viewer: "s1",
      view: viewFor(current, "s1"),
      play: true,
    });
    const value = result.events.find((event) => event.type === "component.rolled")?.payload.value;
    expect(
      sceneTooltipText(current, layout, new Set(), item, {
        piece: () => "Die",
        zone: () => "Dice",
      }),
    ).toBe(`Die 1: ${value}`);
  });

  it("animates temporary faces with a stagger and never uses the final face", () => {
    const { state, events } = game();
    const result = rollAll(state);
    const motion = planDiceMotion(
      state,
      result.state,
      [...events, ...result.events],
      sceneFor(result.state),
      1000,
      false,
    );
    expect(motion).not.toBeNull();
    if (motion === null) return;
    expect(motion.items.map((item) => item.delay)).toEqual([0, 60, 120, 180, 240]);
    const frames = diceFramesAt(motion, 1100);
    for (const item of motion.items) {
      const frame = frames.get(item.componentId);
      expect(frame).toBeDefined();
      expect(frame?.state).not.toBe(item.finalState);
    }
    expect(diceFramesAt(motion, motion.end).size).toBe(0);
    expect(
      planDiceMotion(state, result.state, result.events, sceneFor(result.state), 1000, true),
    ).toBeNull();
  });

  it("keeps dice that were not rolled again in flight", () => {
    const project = createDiceProject();
    const selection = project.coreActions.find((action) => action.id === "roll-others")!.moves[0]!
      .select!;
    selection.minimum = { kind: "literal", value: 1 };
    selection.initial = { kind: "literal", value: ["die-2"] };
    const initial = initializeGame(project, "dice-layout", createDefaultSeats(2), 42);
    const first = rollAll(initial.state);
    const firstMotion = planDiceMotion(
      initial.state,
      first.state,
      [...initial.events, ...first.events],
      sceneFor(first.state),
      1000,
      false,
    );
    const secondMove = legalMoves(first.state, "s1").find(
      (candidate) => candidate.label === "Roll the others",
    );
    if (secondMove === undefined) throw new Error("Missing second roll");
    const second = apply(first.state, secondMove);
    const nextMotion = planDiceMotion(
      first.state,
      second.state,
      second.events,
      sceneFor(second.state),
      1100,
      false,
    );
    const merged = mergeDiceMotion(firstMotion, nextMotion, 1100);
    expect(merged).not.toBeNull();
    if (merged === null) return;
    expect(merged.items.map((item) => item.componentId)).toEqual([
      "die-1",
      "die-3",
      "die-4",
      "die-5",
      "die-2",
    ]);
    const frames = diceFramesAt(merged, 1150);
    expect(frames.get("die-1")?.state).not.toBe(
      first.state.components.find((component) => component.id === "die-1")?.state,
    );
    expect(frames.get("die-2")?.state).not.toBe(
      second.state.components.find((component) => component.id === "die-2")?.state,
    );
  });

  it("tells one roll line and names states changed by setState", () => {
    const { state, events } = game();
    const result = rollAll(state);
    const allEvents = [...events, ...result.events];
    const rolls = result.events.filter((event) => event.type === "component.rolled");
    const values = rolls.map((event) => String(event.payload.value));
    const expected =
      values.length === 2
        ? `${values[0]} and ${values[1]}`
        : `${values.slice(0, -1).join(", ")} and ${values.at(-1)}`;
    const story = tellStory(result.state, allEvents, viewFor(result.state, "s1"));
    const texts = story.flatMap((turn) => turn.lines.map((line) => line.text));
    expect(texts.filter((text) => text.startsWith("Player 1 rolled"))).toEqual([
      `Player 1 rolled ${expected}.`,
    ]);
    const roll = rolls[0];
    if (roll === undefined) throw new Error("Missing roll");
    const stateEvent: GameEvent = {
      ...roll,
      type: "component.stateChanged",
      sequence: roll.sequence + 100,
      payload: { componentId: "die-1", previous: null, state: "face-3" },
    };
    const changed = tellStory(
      result.state,
      [...allEvents, stateEvent],
      viewFor(result.state, "s1"),
    );
    expect(changed.flatMap((turn) => turn.lines.map((line) => line.text))).toContain(
      "Die turned from blank to 3.",
    );
  });
});
