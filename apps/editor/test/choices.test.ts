// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { apply, initializeGame, viewFor } from "@web-bg/engine";
import type {
  CoreActionMove,
  Expression,
  GameState,
  JsonValue,
  Move,
  Project,
  Seat,
} from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { instruction, legalTargetsFor, readChoices } from "../src/play/choices.js";
import { moveForPlace } from "../src/play/resolve.js";
import { pileSelectionKey } from "../src/table/types.js";
import type { Choices } from "../src/play/choices.js";
import { declineMove, moveLabel, offeredMoves } from "../src/playMoves.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";
import { layoutTable, visiblePieceIds } from "../src/table/layout.js";

function seats(count = 2): Seat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "human",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}

function sample(name: string): GameState {
  const project = JSON.parse(
    readFileSync(new URL(`../src/samples/${name}.json`, import.meta.url), "utf8"),
  ) as Project;
  const layoutId = name === "regicide" ? "regicide-layout" : "ttt-layout";
  return initializeGame(project, layoutId, seats(), 42).state;
}

function allShown(state: GameState) {
  return {
    pieces: new Set(state.components.map((component) => component.id)),
    zones: new Set(state.zones.map((zone) => zone.id)),
  };
}

function layoutShown(state: GameState, seat: string) {
  const layout = layoutTable(state, { viewer: seat, view: viewFor(state, seat), play: true });
  return {
    pieces: new Set(
      layout.zones.flatMap((zone) =>
        zone.pieces.flatMap((piece) => (piece.componentId === null ? [] : [piece.componentId])),
      ),
    ),
    zones: new Set(layout.zones.map((zone) => zone.zoneId)),
  };
}

function placeCards(state: GameState, placements: Record<string, readonly string[]>): GameState {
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
  return placeCards(sample("regicide"), placements);
}

function freePlayPileState(): GameState {
  const project = createDefaultProject();
  const card = project.componentDefinitions.find((candidate) => candidate.type === "card")!;
  card.name = "Hidden card name";
  const layout = project.layouts[0]!;
  layout.components = layout.components.filter((component) => component.id !== "card");
  layout.components.push(
    {
      id: "hidden-bottom",
      definitionId: card.id,
      zoneId: "stack",
      position: 0,
      cell: null,
      state: null,
      owner: null,
      attributes: [],
      childZoneIds: [],
    },
    {
      id: "hidden-top",
      definitionId: card.id,
      zoneId: "stack",
      position: 1,
      cell: null,
      state: null,
      owner: null,
      attributes: [],
      childZoneIds: [],
    },
  );
  layout.zones.find((zone) => zone.id === "hand")!.componentIds = [];
  layout.zones.find((zone) => zone.id === "stack")!.componentIds = ["hidden-bottom", "hidden-top"];
  const stack = project.zoneDefinitions.find((zone) => zone.id === "stack")!;
  stack.visibility = "hidden-from-all";
  stack.name = "Draw pile";
  return initializeGame(project, layout.id, seats(), 42).state;
}

function redactedShown(state: GameState, seat: string) {
  const layout = layoutTable(state, { viewer: seat, view: viewFor(state, seat), play: true });
  return {
    pieces: new Set(
      layout.zones.flatMap((zone) =>
        zone.pieces.flatMap((piece) =>
          piece.componentId === null || zone.hidden ? [] : [piece.componentId],
        ),
      ),
    ),
    zones: new Set(layout.zones.filter((zone) => !zone.hidden).map((zone) => zone.zoneId)),
  };
}

function literal(value: JsonValue): Expression {
  return { kind: "literal", value };
}

function customState(moves: CoreActionMove[], duplicate = false): GameState {
  const project = createDefaultProject();
  project.coreActions.push({
    id: "custom",
    name: "Custom",
    condition: literal(true),
    cost: literal(null),
    moves,
    effectTemplateId: null,
    budgetExempt: true,
    sourceId: "source-rulebook",
  });
  if (duplicate) {
    const layout = project.layouts[0]!;
    const card = layout.components.find((component) => component.id === "card")!;
    layout.components.push({ ...card, id: "card2" });
    layout.zones.find((zone) => zone.id === "hand")!.componentIds.push("card2");
  }
  return initializeGame(project, project.layouts[0]!.id, seats(), 42).state;
}

type PinnedGame = { seats: number; seed: number; moves: Move[] };
const pinnedGames = JSON.parse(
  readFileSync(
    new URL("../../../packages/engine/test/fixtures/regicide-games.json", import.meta.url),
    "utf8",
  ),
) as Record<string, PinnedGame>;

function pinnedPosition(name: string, position: number): { state: GameState; seat: string } {
  const game = pinnedGames[name]!;
  let state = initializeGame(
    JSON.parse(
      readFileSync(new URL("../src/samples/regicide.json", import.meta.url), "utf8"),
    ) as Project,
    "regicide-layout",
    seats(game.seats),
    game.seed,
  ).state;
  for (const recorded of game.moves.slice(0, position)) {
    const offered = offeredMoves(state, recorded.actor);
    const found =
      offered.find((move) => JSON.stringify(move) === JSON.stringify(recorded)) ??
      offered.find(
        (move) =>
          move.type === recorded.type &&
          JSON.stringify(move.payload) === JSON.stringify(recorded.payload),
      );
    expect(found, `missing pinned move ${recorded.id}`).toBeDefined();
    state = apply(state, found!).state;
  }
  return { state, seat: game.moves[position]?.actor ?? "s1" };
}

function sameMove(left: Move, right: Move): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function expectReachable(state: GameState, seat: string): void {
  const offered = offeredMoves(state, seat);
  const choices = readChoices(state, seat, layoutShown(state, seat));
  for (const move of offered) {
    const direct =
      [...choices.pieceMoves.values()].some((candidate) => sameMove(candidate, move)) ||
      choices.targetMoves.some((target) => sameMove(target.move, move)) ||
      choices.buttons.some((button) => sameMove(button.move, move));
    const source = [...choices.sources.values()]
      .flat()
      .some((target) => sameMove(target.move, move));
    expect(direct || source, `unreachable ${move.id}`).toBe(true);
  }
}

function blankChoices(): Choices {
  return {
    selections: [],
    pieceMoves: new Map(),
    sources: new Map(),
    piles: new Map(),
    targetMoves: [],
    buttons: [],
    decline: null,
  };
}

const dummy: Move = { id: "dummy", type: "custom.dummy", actor: "s1", payload: {} };

describe("readChoices", () => {
  it("offers hidden pile draws and shuffles without exposing the top piece", () => {
    const state = freePlayPileState();
    const choices = readChoices(state, "s1", redactedShown(state, "s1"));
    const pile = choices.piles.get("stack");
    expect(pile).toBeDefined();
    const draw = pile?.find((target) => target.action === "draw");
    expect(draw?.zoneId).toBe("hand::s1");
    expect(draw?.move.payload.componentId).toBe("hidden-top");
    expect(pile?.some((target) => target.action === "shuffle")).toBe(true);
    expect(choices.pieceMoves.size).toBe(0);
    expect(choices.targetMoves).toEqual([]);
    expect(choices.buttons).toEqual([]);
    const selected = pileSelectionKey("stack");
    expect(legalTargetsFor(choices, selected).some((target) => target.action === "shuffle")).toBe(
      false,
    );
    expect(moveForPlace(choices, selected, "hand::s1", null)).toBe(draw?.move);
    expect(instruction(state, "s1", choices)).toBe("Move any piece.");
  });

  it("lets tic-tac-toe cells answer without off-table buttons or sources", () => {
    const state = sample("tic-tac-toe");
    const choices = readChoices(state, "s1", layoutShown(state, "s1"));
    expect(choices.targetMoves).toHaveLength(9);
    expect(choices.buttons).toEqual([]);
    expect(choices.pieceMoves.size).toBe(0);
    expect(choices.sources.size).toBe(0);
    expect(legalTargetsFor(choices, null)).toBe(choices.targetMoves);
    expect(legalTargetsFor(choices, "x-1")).toEqual([]);
    expect(instruction(state, "s1", choices)).toBe("Choose a place.");
  });

  it("puts Regicide hand cards on pieces and Yield on the action bar", () => {
    const state = sample("regicide");
    const choices = readChoices(state, "s1", layoutShown(state, "s1"));
    expect(choices.pieceMoves.size).toBe(7);
    expect(choices.sources.size).toBe(7);
    expect(choices.targetMoves).toEqual([]);
    expect(choices.buttons.map((button) => button.label)).toEqual(["Yield"]);
    expect(instruction(state, "s1", choices)).toBe("Choose a piece or an action.");
  });

  it("handles join and damage prompts, including take-back and prompt values", () => {
    const join = pinnedPosition("win2", 25);
    const joinChoices = readChoices(join.state, join.seat, layoutShown(join.state, join.seat));
    expect(joinChoices.pieceMoves.size).toBe(1);
    expect(joinChoices.buttons.map((button) => button.label)).toEqual(["Attack"]);
    expect(joinChoices.decline).toEqual(declineMove(join.seat));
    expect(moveLabel(join.state, joinChoices.decline!)).toBe("Take back");
    expect(instruction(join.state, join.seat, joinChoices)).toBe(
      "Add a card to the attack, or attack now.",
    );

    const damage = pinnedPosition("win2", 1);
    const damageChoices = readChoices(
      damage.state,
      damage.seat,
      layoutShown(damage.state, damage.seat),
    );
    expect(damageChoices.pieceMoves.size).toBeGreaterThan(0);
    expect(damageChoices.buttons).toEqual([]);
    expect(damageChoices.decline).toBeNull();
    expect(instruction(damage.state, damage.seat, damageChoices)).not.toContain("{damageLeft}");
  });

  it("uses buttons for seat choices and Skip for an optional prompt", () => {
    const jester = regicideScenario({
      enemy: ["clubs-king"],
      "castle-deck": ["spades-king"],
      "hand::s1": ["jester-1"],
      "hand::s2": [],
      attack: [],
      "played-cards": [],
      "discard-pile": [],
      "tavern-deck": [],
    });
    const play = offeredMoves(jester, "s1").find(
      (move) => move.payload.componentId === "jester-1",
    )!;
    const choosing = apply(jester, play).state;
    const choosingChoices = readChoices(choosing, "s1", layoutShown(choosing, "s1"));
    expect(choosingChoices.buttons.map((button) => button.label)).toEqual(["Player 1", "Player 2"]);
    expect(choosingChoices.pieceMoves.size).toBe(0);

    const flipping = regicideScenario({
      enemy: ["clubs-king"],
      "castle-deck": ["spades-king"],
      "hand::s1": ["clubs-2"],
      "hand::s2": [],
      attack: [],
      "played-cards": [],
      "discard-pile": [],
      "tavern-deck": [],
      "jester-pool": ["jester-1"],
    });
    const flipPlay = offeredMoves(flipping, "s1").find(
      (move) => move.payload.componentId === "clubs-2",
    )!;
    const flipped = apply(flipping, flipPlay).state;
    const flipChoices = readChoices(flipped, "s1", layoutShown(flipped, "s1"));
    expect(flipChoices.buttons.map((button) => button.label)).toContain("Flip a Jester");
    expect(flipChoices.decline).toEqual(declineMove("s1"));
    expect(moveLabel(flipped, flipChoices.decline!)).toBe("Skip");
  });

  it("recognizes zone and cell payloads without move-type special cases", () => {
    const zone = customState([
      {
        type: "custom.zone",
        label: "Zone",
        payload: { zoneId: literal("pool") },
      },
    ]);
    const zoneChoices = readChoices(zone, "s1", allShown(zone));
    expect(zoneChoices.targetMoves).toHaveLength(1);
    expect(zoneChoices.targetMoves[0]).toMatchObject({ zoneId: "pool", cell: null });
    expect(zoneChoices.buttons).toEqual([]);

    const cell = customState([
      {
        type: "custom.cell",
        label: "Cell",
        payload: { zoneId: literal("grid"), cell: literal({ row: 1, column: 2 }) },
      },
    ]);
    const cellChoices = readChoices(cell, "s1", allShown(cell));
    expect(cellChoices.targetMoves[0]).toMatchObject({
      zoneId: "grid",
      cell: { row: 1, column: 2 },
    });
  });

  it("aliases identical pieces unless another option names the alias", () => {
    const state = customState(
      [
        {
          type: "custom.pick",
          label: "Pick",
          payload: { componentId: literal("card") },
        },
      ],
      true,
    );
    const choices = readChoices(state, "s1", allShown(state));
    expect([...choices.pieceMoves.keys()]).toEqual(["card", "card2"]);
    expect(choices.pieceMoves.get("card2")).toEqual(choices.pieceMoves.get("card"));

    const named = customState(
      [
        { type: "custom.first", payload: { componentId: literal("card") } },
        { type: "custom.second", payload: { componentId: literal("card2") } },
      ],
      true,
    );
    const namedChoices = readChoices(named, "s1", allShown(named));
    expect(namedChoices.pieceMoves.get("card")?.type).toBe("custom.first");
    expect(namedChoices.pieceMoves.get("card2")?.type).toBe("custom.second");
  });

  it("does not alias pieces whose attribute values differ", () => {
    const state = structuredClone(
      customState(
        [
          {
            type: "custom.pick",
            label: "Pick",
            payload: { componentId: literal("card") },
          },
        ],
        true,
      ),
    );
    const second = state.components.find((component) => component.id === "card2");
    if (second === undefined) throw new Error("Missing second card");
    second.attributes = second.attributes.map((attribute) =>
      attribute.definitionId === "rank" ? { ...attribute, value: 2 } : attribute,
    );
    const choices = readChoices(state, "s1", allShown(state));
    expect(choices.pieceMoves.has("card")).toBe(true);
    expect(choices.pieceMoves.has("card2")).toBe(false);
  });

  it("leaves an unchoosable hidden piece to an off-table button", () => {
    const state = customState([
      {
        type: "component.move",
        payload: {
          componentId: literal("card"),
          toZoneId: literal("stack"),
          position: literal(null),
          cell: literal(null),
        },
      },
    ]);
    const layout = layoutTable(state, { viewer: "s1", view: viewFor(state, "s1"), play: true });
    const piece = layout.zones
      .flatMap((zone) => zone.pieces)
      .find((candidate) => candidate.componentId === "card");
    if (piece === undefined) throw new Error("Missing card layout piece");
    piece.choosable = false;
    const zones = new Set(
      layout.zones.filter((zone) => !zone.hidden).map((zone) => zone.zoneId),
    );
    zones.delete("stack");
    const shown = { pieces: visiblePieceIds(state, layout), zones };
    expect(shown.pieces.has("card")).toBe(false);
    const choices = readChoices(state, "s1", shown);
    expect(choices.buttons.some((button) => button.offTable === "card")).toBe(true);
  });

  it("makes ambiguous options buttons and marks off-table pieces", () => {
    const ambiguous = customState([
      { type: "custom.one", payload: { componentId: literal("card"), value: literal(1) } },
      { type: "custom.two", payload: { componentId: literal("card"), value: literal(2) } },
    ]);
    const ambiguousChoices = readChoices(ambiguous, "s1", allShown(ambiguous));
    expect(ambiguousChoices.pieceMoves.size).toBe(0);
    expect(ambiguousChoices.buttons.map((button) => button.move.type)).toEqual([
      "custom.one",
      "custom.two",
    ]);

    const offTable = customState([
      {
        type: "custom.pick",
        payload: { componentId: literal("card") },
      },
    ]);
    const choices = readChoices(offTable, "s1", {
      pieces: new Set(),
      zones: new Set(offTable.zones.map((zone) => zone.id)),
    });
    expect(choices.buttons).toHaveLength(1);
    expect(choices.buttons[0]?.offTable).toBe("card");
  });

  it("covers every offered move at every pinned win2 position", () => {
    const game = pinnedGames.win2!;
    let state = initializeGame(
      JSON.parse(
        readFileSync(new URL("../src/samples/regicide.json", import.meta.url), "utf8"),
      ) as Project,
      "regicide-layout",
      seats(game.seats),
      game.seed,
    ).state;
    for (const recorded of game.moves) {
      expectReachable(state, recorded.actor);
      const offered = offeredMoves(state, recorded.actor);
      const found =
        offered.find((move) => sameMove(move, recorded)) ??
        offered.find(
          (move) =>
            move.type === recorded.type &&
            JSON.stringify(move.payload) === JSON.stringify(recorded.payload),
        );
      expect(found, `missing pinned move ${recorded.id}`).toBeDefined();
      state = apply(state, found!).state;
    }
    expect(state.status).toBe("ended");
  }, 60_000);
});

describe("instruction", () => {
  it("uses the action-bar sentences and waiting and ended states", () => {
    const state = sample("tic-tac-toe");
    const blank = blankChoices();
    expect(instruction(state, "s1", blank)).toBe("Nothing to do.");
    expect(instruction(state, "s2", blank)).toBe("Waiting for Player 1.");
    const pieces = { ...blank, pieceMoves: new Map([["x-1", dummy]]) };
    expect(instruction(state, "s1", pieces)).toBe("Choose a piece to play.");
    const places = {
      ...blank,
      targetMoves: [{ zoneId: "board", cell: { row: 0, column: 0 }, move: dummy }],
    };
    expect(instruction(state, "s1", places)).toBe("Choose a place.");
    const buttons = { ...blank, buttons: [{ move: dummy, label: "Go", offTable: null }] };
    expect(instruction(state, "s1", buttons)).toBe("Choose an action.");
    expect(instruction(state, "s1", { ...pieces, buttons: buttons.buttons })).toBe(
      "Choose a piece or an action.",
    );
    const ended = structuredClone(state);
    ended.status = "ended";
    expect(instruction(ended, "s1", blank)).toBe("");
  });
});
