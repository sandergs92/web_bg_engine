// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { apply, initializeGame, viewFor } from "@web-bg/engine";
import type { GameState, Move, Project, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";
import {
  buttonMoves,
  componentName,
  componentMoves,
  declineMove,
  moveFor,
  moveForZone,
  moveLabel,
  offeredMoves,
  promptText,
  seatToAct,
  shownName,
  targetCells,
  targetZones,
} from "../src/playMoves.js";
import { formatValue } from "../src/eventSentences.js";

function seats(count = 2): Seat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "human",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}

function sample(name: string, layoutId: string): GameState {
  const project = JSON.parse(readFileSync(
    new URL(`../src/samples/${name}.json`, import.meta.url),
    "utf8",
  )) as Project;
  return initializeGame(project, layoutId, seats(), 42).state;
}

const none = { moveId: null, clauseId: null, effectId: null, parentSequence: null };

function placeCards(
  state: GameState,
  placements: Record<string, readonly string[]>,
): GameState {
  const next = structuredClone(state);
  const requested = new Set(Object.values(placements).flat());
  const affected = new Set(Object.keys(placements));
  const displaced: string[] = [];
  for (const zone of next.zones) {
    const kept: string[] = [];
    for (const id of zone.componentIds) {
      if (requested.has(id)) continue;
      if (affected.has(zone.id)) displaced.push(id);
      else kept.push(id);
    }
    zone.componentIds = kept;
  }
  next.zones.find((zone) => zone.id === "jesterBox")!.componentIds.push(...displaced);
  for (const [zoneId, ids] of Object.entries(placements)) {
    next.zones.find((zone) => zone.id === zoneId)!.componentIds.push(...ids);
  }
  for (const zone of next.zones) {
    for (const [index, id] of zone.componentIds.entries()) {
      const component = next.components.find((candidate) => candidate.id === id)!;
      component.zoneId = zone.id;
      component.position = index;
    }
  }
  return next;
}

function regicideScenario(placements: Record<string, readonly string[]>): GameState {
  return placeCards(sample("regicide", "regicide-layout"), placements);
}

describe("Play move providers", () => {
  it("offers manual moves and runtime moves only to seats that may act", () => {
    const manualProject = createDefaultProject();
    const manual = initializeGame(
      manualProject, manualProject.layouts[0]!.id, createDefaultSeats(), 42,
    ).state;
    const manualMoves = offeredMoves(manual, "s1");
    expect(manualMoves.length).toBeGreaterThan(0);
    expect(moveFor(componentMoves(manualMoves, "token"), "token", "pool", null))
      .toMatchObject({ type: "component.move", payload: { toZoneId: "pool" } });

    const ticTacToe = sample("tic-tac-toe", "ttt-layout");
    const moves = offeredMoves(ticTacToe, "s1");
    expect(moves).toHaveLength(9);
    expect(offeredMoves(ticTacToe, "s2")).toEqual([]);
    expect(targetZones(moves, "x-1")).toEqual(["board"]);
    const cells = targetCells(moves, "x-1", "board");
    expect(cells).toEqual([
      { row: 0, column: 0 }, { row: 0, column: 1 }, { row: 0, column: 2 },
      { row: 1, column: 0 }, { row: 1, column: 1 }, { row: 1, column: 2 },
      { row: 2, column: 0 }, { row: 2, column: 1 }, { row: 2, column: 2 },
    ]);
    for (const cell of cells) {
      expect(moveFor(moves, "x-1", "board", cell)?.payload.cell).toEqual(cell);
      expect(moveForZone(moves, "board", cell)?.payload.cell).toEqual(cell);
    }
    expect(moveFor(moves, "x-1", "board")).toBeUndefined();
    expect(moveForZone(moves, "board")).toBeUndefined();
    expect(moveFor(moves, "x-1", "board", { row: 3, column: 0 })).toBeUndefined();

    const custom: Move = { id: "custom", type: "custom.act", actor: "s1", payload: {} };
    expect(buttonMoves([...moves, custom])).toEqual([custom]);
  });

  it("uses Regicide's runtime moves and follows prompts and active seats", () => {
    const state = sample("regicide", "regicide-layout");
    const moves = offeredMoves(state, "s1");
    expect(moves.some((move) => move.id.startsWith("play:"))).toBe(true);
    expect(offeredMoves(state, "s2")).toEqual([]);
    expect(seatToAct(state, "s1")).toBe("s1");
    expect(seatToAct(state, "s2")).toBe("s1");

    const prompted = structuredClone(state);
    prompted.pendingDecision = {
      id: "prompt", kind: "prompt", seatId: "s2", moveId: null, cause: none,
      options: [], prompt: "Choose", required: false,
    };
    expect(seatToAct(prompted, "s1")).toBe("s2");
    expect(offeredMoves(prompted, "s1")).toEqual([]);
  });

  it("uses authored labels from real sample states", () => {
    const ticTacToe = sample("tic-tac-toe", "ttt-layout");
    expect(offeredMoves(ticTacToe, "s1").map((move) => moveLabel(ticTacToe, move)))
      .toEqual(Array.from({ length: 9 }, () => "Place a mark"));

    const initial = sample("regicide", "regicide-layout");
    const initialMoves = offeredMoves(initial, "s1");
    const play = initialMoves.find((move) => move.id.startsWith("play:"))!;
    expect(moveLabel(initial, play)).toBe("Play 7 of Hearts");
    const yieldMove = initialMoves.find((move) => move.type === "turn.yield")!;
    expect(moveLabel(initial, yieldMove)).toBe("Yield");

    const paid = apply(initial, play).state;
    const discard = offeredMoves(paid, "s1").find(
      (move) => move.payload.toZoneId === "discard",
    )!;
    expect(moveLabel(paid, discard)).toBe("Discard 7 of Clubs");

    const pair = regicideScenario({
      enemy: ["clubs-king"], castle: ["spades-king"],
      "hand::s1": ["clubs-2", "spades-2", "hearts-2", "hearts-king"],
      "hand::s2": [], attack: [], played: [], discard: [], tavern: [],
    });
    const firstPlay = offeredMoves(pair, "s1").find(
      (move) => move.payload.componentId === "clubs-2",
    )!;
    const attack = apply(pair, firstPlay).state;
    const attackMoves = offeredMoves(attack, "s1");
    const done = attackMoves.find((move) => move.type === "attack.done")!;
    expect(moveLabel(attack, done)).toBe("Attack");
    const join = attackMoves.find((move) => move.payload.componentId === "spades-2")!;
    expect(moveLabel(attack, join)).toBe("Add 2 of Spades");

    const jester = regicideScenario({
      enemy: ["clubs-king"], castle: ["spades-king"], "hand::s1": ["jester-1"],
      "hand::s2": [], attack: [], played: [], discard: [], tavern: [],
    });
    const jesterPlay = offeredMoves(jester, "s1").find(
      (move) => move.payload.componentId === "jester-1",
    )!;
    const choosing = apply(jester, jesterPlay).state;
    expect(offeredMoves(choosing, "s1").map((move) => moveLabel(choosing, move))).toEqual([
      "Player 1", "Player 2",
    ]);

    const flipping = regicideScenario({
      enemy: ["clubs-king"], castle: ["spades-king"], "hand::s1": ["clubs-2"],
      "hand::s2": [], attack: [], played: [], discard: [], tavern: [], jesters: ["jester-1"],
    });
    const flip = offeredMoves(flipping, "s1").find((move) => move.type === "jester.flip")!;
    expect(moveLabel(flipping, flip)).toBe("Flip a Jester");
  });

  it("fills prompt values from the viewer and uses a question mark when hidden", () => {
    const state = structuredClone(sample("regicide", "regicide-layout"));
    const sourceId = state.project.rulebook.sources[0]!.id;
    state.project.derivedValues.push(
      {
        id: "damage",
        name: "Damage",
        formula: { kind: "literal", value: 7 },
        sourceId,
      },
      {
        id: "card",
        name: "Card",
        formula: { kind: "literal", value: "hearts-7" },
        sourceId,
      },
    );
    const view = viewFor(state, "s1");
    view.derivedValues = { damage: 7, card: "hearts-7" };
    expect(promptText(state, view, "{damage} damage: {card}"))
      .toBe("7 damage: 7 of Hearts");
    view.derivedValues = {};
    expect(promptText(state, view, "{damage} damage: {card}"))
      .toBe("? damage: ?");
  });

  it("uses concise fallbacks and preserves unknown label fields", () => {
    const state = sample("regicide", "regicide-layout");
    const yieldMove = offeredMoves(state, "s1").find((move) => move.type === "turn.yield")!;
    const unlabeled = { ...yieldMove };
    delete unlabeled.label;
    expect(moveLabel(state, unlabeled)).toBe("Yield");

    const custom: Move = {
      id: "custom", type: "custom.do_thing", actor: "s1",
      payload: { nil: null, flag: true, rawId: "raw-id" },
    };
    expect(moveLabel(state, custom)).toBe("do thing");
    const labeled = { ...custom, label: "Use {nil} {flag} {rawId} {missing}" };
    expect(moveLabel(state, labeled)).toBe("Use {nil} {flag} {rawId} {missing}");
    const componentLabel = { ...custom, label: "Play {componentId} {missing}" };
    componentLabel.payload = { componentId: "hearts-7" };
    expect(moveLabel(state, componentLabel)).toBe("Play 7 of Hearts {missing}");

    const manualProject = createDefaultProject();
    const manual = initializeGame(
      manualProject, manualProject.layouts[0]!.id, createDefaultSeats(), 42,
    ).state;
    const tokenMove = componentMoves(offeredMoves(manual, "s1"), "token")
      .find((move) => move.payload.toZoneId === "pool")!;
    expect(moveLabel(manual, tokenMove)).toBe("Token to pool");
  });

  it("keeps decline labels and exposes equally good moves as buttons", () => {
    const state = sample("regicide", "regicide-layout");
    const decline = declineMove("s1");
    expect(decline).toEqual({ id: "decline", type: "decision.decline", actor: "s1", payload: {} });
    expect(moveLabel(state, decline)).toBe("Take back");
    const optional = structuredClone(state);
    optional.pendingDecision = {
      id: "prompt", kind: "prompt", seatId: "s1", moveId: null, cause: none,
      options: [], prompt: "Optional", required: false,
    };
    expect(moveLabel(optional, decline)).toBe("Skip");

    const cell = { row: 0, column: 0 };
    const first: Move = {
      id: "first", type: "component.move", actor: "s1",
      payload: { componentId: "x", toZoneId: "z", position: 0, cell },
    };
    const second: Move = {
      ...first, id: "second", payload: { ...first.payload, position: 1 },
    };
    const duplicate: Move = { ...first, id: "duplicate" };
    expect(moveFor([first, second], "x", "z", cell)).toBeUndefined();
    expect(moveFor([first, second], "x", "z")).toBeUndefined();
    expect(buttonMoves([first, second])).toEqual([first, second]);
    expect(moveFor([first, duplicate], "x", "z", cell)).toBe(first);
    expect(buttonMoves([first, duplicate])).toEqual([]);
  });

  it("does not name a card that shows its back", () => {
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((definition) => definition.id === "card")!;
    card.states = [{ id: "down", name: "Down", side: "back" }];
    const layout = project.layouts[0]!;
    const state = initializeGame(project, layout.id, createDefaultSeats(), 1).state;
    expect(shownName(state, "card")).toBe(componentName(state, "card"));
    const components = state.components.map((component) =>
      component.id === "card" ? { ...component, state: "down" } : component);
    const turned = { ...state, components };
    expect(shownName(turned, "card")).toBe("Face-down card");
    const visible = viewFor(turned, "s1");
    expect(formatValue(turned, "card", { visible })).toBe("Face-down card");
  });
});
