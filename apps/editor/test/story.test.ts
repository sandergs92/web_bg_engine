// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { GameEvent, Move, PlayerView, SeatId } from "@web-bg/engine";
import { viewFor } from "@web-bg/engine";
import { applyPlayMove, createPlaySession, playView } from "../src/playSession.js";
import type { PlaySession } from "../src/playSession.js";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import { offeredMoves, seatToAct, shownName } from "../src/playMoves.js";
import { tellStory } from "../src/play/story.js";
import type { StoryTurn } from "../src/play/story.js";

interface PinnedGame {
  seats: number;
  seed: number;
  moves: Move[];
}

const pinned = (
  JSON.parse(
    readFileSync(
      new URL("../../../packages/engine/test/fixtures/regicide-games.json", import.meta.url),
      "utf8",
    ),
  ) as { win2: PinnedGame }
).win2;

function sessionFor(sampleId: string, seats = 2, seed = 42): PlaySession {
  const project = samples.find((sample) => sample.id === sampleId)?.load();
  if (project === undefined) throw new Error(`Missing sample ${sampleId}.`);
  return createPlaySession(project, project.layouts[0]!.id, createDefaultSeats(seats), seed);
}

function advance(session: PlaySession, move: Move, player: SeatId): SeatId {
  const next = applyPlayMove(session, move);
  if (
    next.events
      .slice(session.events.length)
      .some((event) => event.type === "move.rejected" || event.type === "move.cancelled")
  ) {
    throw new Error(`Move ${move.id} was refused.`);
  }
  Object.assign(session, next);
  return next.state.pendingDecision?.seatId ?? seatToAct(next.state, player);
}

function replayPinned(until = pinned.moves.length): PlaySession {
  const session = sessionFor("regicide", pinned.seats, pinned.seed);
  let player = seatToAct(session.state, "s1");
  for (const candidate of pinned.moves.slice(0, until)) {
    const move = offeredMoves(session.state, player).find(
      (item) =>
        item.type === candidate.type &&
        JSON.stringify(item.payload) === JSON.stringify(candidate.payload),
    );
    if (move === undefined) throw new Error(`Pinned move was not offered: ${candidate.id}`);
    player = advance(session, move, player);
  }
  return session;
}

function viewed(
  session: PlaySession,
  viewer: SeatId | null,
): {
  events: readonly GameEvent[];
  view: PlayerView | null;
} {
  if (viewer === null) return { events: session.events, view: null };
  const result = playView(session, viewer, false);
  return { events: result.events, view: result.state };
}

function story(session: PlaySession, viewer: SeatId | null = "s1"): StoryTurn[] {
  const { events, view } = viewed(session, viewer);
  return tellStory(session.state, events, view);
}

function texts(turns: readonly StoryTurn[]): string[] {
  return turns.flatMap((turn) => turn.lines.flatMap((line) => [line.text, ...line.details]));
}

function storyEvent(
  sequence: number,
  type: string,
  payload: GameEvent["payload"],
  actor: SeatId | null = "s1",
  moveId: string | null = "m1",
  effectId: string | null = null,
): GameEvent {
  return {
    sequence,
    actor,
    type,
    cause: { moveId, clauseId: null, effectId, parentSequence: null },
    payload,
    visibility: "public",
    viewers: [],
  };
}

function onlyMove(session: PlaySession, type: string): Move {
  const move = offeredMoves(session.state, "s1").find((candidate) => candidate.type === type);
  if (move === undefined) throw new Error(`Missing ${type} move.`);
  return move;
}

describe("tellStory", () => {
  it("tells a placed X with one-based grid coordinates", () => {
    const session = sessionFor("tic-tac-toe");
    const move = offeredMoves(session.state, "s1")[0]!;
    advance(session, move, "s1");
    expect(texts(story(session))).toContain("Player 1 placed X on row 1, column 1.");
    expect(texts(story(session))[0]).toBe("The game was set up.");
  });

  it("names grid cells in movement consequences", () => {
    const session = sessionFor("hex");
    const first = offeredMoves(session.state, "s1").find(
      (candidate) =>
        candidate.type === "component.move" &&
        JSON.stringify(candidate.payload.cell) === JSON.stringify({ row: 5, column: 3 }),
    );
    if (first === undefined) throw new Error("Missing the D2 placement.");
    advance(session, first, "s1");
    const swap = offeredMoves(session.state, "s2").find(
      (candidate) => candidate.type === "custom.swap",
    );
    if (swap === undefined) throw new Error("Missing the opening swap.");
    advance(session, swap, "s2");
    const lines = texts(story(session));
    expect(lines).toContain("Blue counter: Player 2's supply → B4");
    expect(lines).toContain("Red counter: D2 → Player 1's supply");
    // The board is public here; for a viewer who cannot see it, no cell is told.
    const { events, view } = viewed(session, "s1");
    const blind = structuredClone(view!);
    blind.zones = blind.zones.filter((zone) => !zone.id.startsWith("board"));
    const hidden = texts(tellStory(session.state, events, blind)).join("\n");
    expect(hidden).toContain("Red counter");
    expect(hidden).not.toContain("D2 →");
  });

  it("tells the first cell of a piece that moves twice, and no cell it cannot know", () => {
    const session = sessionFor("hex");
    const board = session.state.zones.find((zone) => zone.id.startsWith("board"))!.id;
    const id = session.state.components[0]!.id;
    const moved = (
      sequence: number,
      from: string,
      to: string,
      cell: { row: number; column: number } | null,
      moveId = "m1",
    ) =>
      storyEvent(
        sequence,
        "component.moved",
        { componentId: id, fromZoneId: from, toZoneId: to, position: 0, cell },
        "s1",
        moveId,
        "effect",
      );
    const applied = storyEvent(2, "move.applied", { moveType: "custom.push" }, "s1", "m2");
    const twice = [
      moved(1, "supply::s1", board, { row: 5, column: 3 }),
      applied,
      moved(3, board, board, { row: 4, column: 3 }, "m2"),
      moved(4, board, board, { row: 3, column: 3 }, "m2"),
    ];
    const lines = texts(tellStory(session.state, twice, null)).join("\n");
    expect(lines).toMatch(/D2 (→|to) D4/);
    expect(lines).not.toContain("D3");

    const direct = (cells: { row: number; column: number }[]) => [
      moved(1, "supply::s1", board, { row: 5, column: 3 }),
      storyEvent(2, "move.applied", { moveType: "component.move" }, "s1", "m2"),
      ...cells.map((cell, index) => ({
        ...moved(3 + index, board, board, cell, "m2"),
        cause: { moveId: "m2", clauseId: null, effectId: null, parentSequence: null },
      })),
    ];
    const step = texts(tellStory(session.state, direct([{ row: 3, column: 3 }]), null));
    expect(step).toContain("Player 1 moved Red counter from D2 to D4.");
    const there = [
      { row: 4, column: 3 },
      { row: 5, column: 3 },
    ];
    const back = texts(tellStory(session.state, direct(there), null));
    expect(back).toContain("Player 1 moved Red counter back to D2.");

    // The event that brought the piece back to the board is missing.
    const gap = [
      moved(1, "supply::s1", board, { row: 5, column: 3 }, "m0"),
      moved(2, board, "supply::s1", null, "m0"),
      applied,
      moved(4, board, "supply::s2", null, "m2"),
    ];
    const told = texts(tellStory(session.state, gap, null)).join("\n");
    const last = told.slice(told.lastIndexOf("Player 2's supply") - 60);
    expect(last).toContain("Player 2's supply");
    expect(last).not.toContain("D2");
  });

  it("nets a Hearts attack through helper zones without naming Healing", () => {
    const session = replayPinned(21);
    const lines = texts(story(session, null));
    expect(lines).toContain("10 cards: Discard pile → Tavern deck");
    expect(
      lines.filter((line) => line.includes("10 cards") && line.includes("Tavern deck")),
    ).toHaveLength(1);
    expect(lines).toContain("Damage 0 of 20 · Attack 10 · Shields 0 · Immune to clubs");
    expect(lines.some((line) => line.includes("Healing"))).toBe(false);
    for (const helper of ["Damage dealt", "Draws left", "Current player", "Attack value"]) {
      expect(lines.some((line) => line.includes(helper))).toBe(false);
    }
  });

  it("matches known and unnamed helper-zone flows in FIFO order", () => {
    const session = sessionFor("regicide");
    const events = [
      storyEvent(1, "move.applied", { moveType: "component.move" }),
      storyEvent(
        2,
        "component.moved",
        {
          componentId: "hearts-9",
          fromZoneId: "discard-pile",
          toZoneId: "healing",
        },
        "s1",
        "m1",
        "effect-6-hearts",
      ),
      storyEvent(
        3,
        "component.moved",
        {
          componentId: "clubs-2",
          fromZoneId: "played-cards",
          toZoneId: "healing",
        },
        "s1",
        "m1",
        "effect-6-hearts",
      ),
      storyEvent(
        4,
        "component.moved",
        {
          componentId: "diamonds-8",
          fromZoneId: "played-cards",
          toZoneId: "healing",
        },
        "s1",
        "m1",
        "effect-6-hearts",
      ),
      ...[5, 6, 7].map((sequence) =>
        storyEvent(
          sequence,
          "component.moved",
          {
            componentId: null,
            fromZoneId: "healing",
            toZoneId: "tavern-deck",
          },
          null,
          null,
          "effect-6-hearts",
        ),
      ),
    ];
    const lines = texts(tellStory(session.state, events, null));
    expect(lines).toContain("1 card: Discard pile → Tavern deck");
    expect(lines).toContain("2 cards: Played against this enemy → Tavern deck");
    expect(lines.some((line) => line.includes("a place"))).toBe(false);
  });

  it("counts a draw for the other seat without revealing the drawn card", () => {
    const session = replayPinned(6);
    const drawingSeat = texts(story(session, "s1"));
    const otherSeat = texts(story(session, "s2"));
    expect(drawingSeat).toContain("10 of Spades: Tavern deck → Player 1's hand");
    expect(otherSeat).toContain("1 card: Tavern deck → Player 1's hand");
    expect(otherSeat.some((line) => line.includes("10 of Spades"))).toBe(false);
  });

  it("ends a journey at a hidden shown zone and starts a new one there", () => {
    const session = sessionFor("regicide");
    const events = [
      storyEvent(1, "move.applied", { moveType: "component.move" }),
      ...Array.from({ length: 14 }, (_, index) =>
        storyEvent(
          index + 2,
          "component.moved",
          { componentId: null, fromZoneId: "discard-pile", toZoneId: "tavern-deck" },
          "s1",
          "m1",
          "effect-6-hearts",
        ),
      ),
      ...Array.from({ length: 5 }, (_, index) =>
        storyEvent(
          index + 16,
          "component.moved",
          { componentId: null, fromZoneId: "tavern-deck", toZoneId: "hand::s1" },
          "s1",
          "m1",
          "effect-6-diamonds",
        ),
      ),
    ];
    const view = playView(session, "s1", false).state;
    const lines = texts(tellStory(session.state, events, view));
    expect(lines).toContain("14 cards: Discard pile → Tavern deck");
    expect(lines).toContain("5 cards: Tavern deck → Player 1's hand");
    expect(lines).not.toContain("14 cards: Discard pile → Player 1's hand");
  });

  it("only pairs helper-zone flows after the piece went in", () => {
    const session = sessionFor("regicide");
    const events = [
      storyEvent(1, "move.applied", { moveType: "component.move" }),
      storyEvent(
        2,
        "component.moved",
        { componentId: null, fromZoneId: "healing", toZoneId: "tavern-deck" },
        "s1",
        "m1",
        "effect-6-hearts",
      ),
      storyEvent(
        3,
        "component.moved",
        { componentId: "hearts-9", fromZoneId: "discard-pile", toZoneId: "healing" },
        "s1",
        "m1",
        "effect-6-hearts",
      ),
      storyEvent(
        4,
        "component.moved",
        { componentId: null, fromZoneId: "healing", toZoneId: "discard-pile" },
        "s1",
        "m1",
        "effect-6-hearts",
      ),
    ];
    const lines = texts(tellStory(session.state, events, null));
    expect(lines).toContain("1 card: → Tavern deck");
    expect(lines).not.toContain("1 card: Discard pile → Tavern deck");
  });

  it("tells a whole turn of the pinned game step by step, for both players", () => {
    const session = replayPinned();
    const turn = (viewer: SeatId) =>
      story(session, viewer)
        .find((candidate) => candidate.turn === 29)
        ?.lines.map((line) => line.text);
    const shared = [
      "Player 2 played the Ace of Hearts.",
      "Queen of Diamonds: Player 2's hand → Played against this enemy",
      // Hearts shuffles 28 cards and puts 12 back; only what really went is told.
      "16 cards: Discard pile → Tavern deck",
      "4 cards: Tavern deck → Player 2's hand",
      "5 cards: Tavern deck → Player 1's hand",
      "6 of Diamonds, 9 of Spades and 5 of Diamonds: Player 2's hand → Discard pile",
      "Damage 25 of 40",
    ];
    expect(turn("s1")).toEqual(shared);
    expect(turn("s2")).toEqual(shared);
  });

  it("keeps drawing a card and discarding it in the same turn apart", () => {
    const turn = story(replayPinned(), "s1").find((candidate) => candidate.turn === 28);
    expect(turn?.lines.map((line) => line.text)).toEqual([
      "Player 1 played the 9 of Diamonds.",
      "5 cards: Tavern deck → Player 1's hand",
      "4 cards: Tavern deck → Player 2's hand",
      "4 cards: Player 1's hand → Discard pile",
      "Damage 9 of 40",
    ]);
  });

  it("ends the player's own move in a pile that hides it", () => {
    const session = sessionFor("regicide");
    const view = playView(session, "s1", false).state;
    const moved = (sequence: number, fromZoneId: string, toZoneId: string) =>
      storyEvent(sequence, "component.moved", { componentId: "hearts-9", fromZoneId, toZoneId });
    const events = [
      storyEvent(1, "move.applied", { moveType: "component.move" }),
      moved(2, "discard-pile", "tavern-deck"),
      moved(3, "tavern-deck", "hand::s1"),
    ];
    const lines = texts(tellStory(session.state, events, view));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/9 of Hearts from .*Discard pile to .*Tavern deck\.$/);
    expect(lines[1]).toMatch(/9 of Hearts from .*Tavern deck to Player 1's hand\.$/);
  });

  it("tells two direct steps through a helper zone once", () => {
    const session = sessionFor("regicide");
    const moved = (sequence: number, fromZoneId: string, toZoneId: string) =>
      storyEvent(sequence, "component.moved", { componentId: "hearts-9", fromZoneId, toZoneId });
    const events = [
      storyEvent(1, "move.applied", { moveType: "component.move" }),
      moved(2, "discard-pile", "healing"),
      moved(3, "healing", "enemy"),
    ];
    const lines = texts(tellStory(session.state, events, null));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/9 of Hearts from .*Discard pile to .*Enemy\.$/);
  });

  it("tells prompt answers as movements instead of played actions", () => {
    const session = replayPinned(3);
    const lines = texts(story(session, "s1"));
    expect(lines).toContain("2 of Clubs and 8 of Diamonds: Player 1's hand → Discard pile");
    expect(lines).not.toContain("Player 1 played the 2 of Clubs.");
  });

  it("does not resolve hidden IDs in end reasons to names", () => {
    const session = sessionFor("regicide");
    const otherHand = session.state.zones.find((zone) => zone.id === "hand::s2");
    const hiddenId = otherHand?.componentIds[0];
    if (hiddenId === undefined) throw new Error("Missing hidden component.");
    const ended: GameEvent = {
      sequence: session.state.sequence.nextEventSequence,
      actor: null,
      type: "game.ended",
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      payload: {
        reason: `Defeat ${hiddenId}`,
        ranking: [],
        ranks: { s1: 2, s2: 2 },
        results: { s1: "loss", s2: "loss" },
      },
      visibility: "public",
      viewers: [],
    };
    const state = {
      ...session.state,
      status: "ended" as const,
      results: { s1: "loss" as const, s2: "loss" as const },
      ranks: { s1: 2, s2: 2 },
      endReason: `Defeat ${hiddenId}`,
    };
    const view: PlayerView = {
      ...viewFor(state, "s1"),
      status: "ended",
      results: state.results,
      ranks: state.ranks,
      endReason: state.endReason,
    };
    const redacted = texts(tellStory(state, [...session.events, ended], view));
    const end = redacted.find((text) => text.includes("Defeat"));
    expect(end).toContain("a card");
    expect(end).not.toContain(hiddenId);
    const full = texts(tellStory(state, [...session.events, ended], null));
    const fullEnd = full.find((text) => text.includes("Defeat"));
    expect(fullEnd).toContain(shownName(state, hiddenId));
    expect(fullEnd).not.toContain(hiddenId);
  });

  it("calls a hidden card a card in a game that has only cards", () => {
    const session = sessionFor("regicide");
    const view = playView(session, "s1", false).state;
    view.components = [];
    const events = [
      storyEvent(1, "move.applied", { moveType: "component.move" }),
      storyEvent(
        2,
        "component.moved",
        { componentId: null, fromZoneId: "discard-pile", toZoneId: "tavern-deck" },
        "s1",
        "m1",
        "effect-6-hearts",
      ),
    ];
    const lines = texts(tellStory(session.state, events, view));
    expect(lines).toContain("1 card: Discard pile → Tavern deck");
  });

  it("tells both sides of a transfer once with their last values", () => {
    const session = sessionFor("dice-town", 2, 42);
    const transfer = (sequence: number, fromValue: number, toValue: number) =>
      storyEvent(
        sequence,
        "attribute.transferred",
        {
          fromHolder: { kind: "seat", seatId: "s1" },
          fromAttributeId: "coins",
          toHolder: { kind: "seat", seatId: "s2" },
          toAttributeId: "coins",
          definitionId: "coins",
          amount: 2,
          fromValue,
          toValue,
        },
        "s1",
        "m1",
      );
    const events = [
      storyEvent(1, "move.applied", { moveType: "town.go-on" }, "s1", "m1"),
      transfer(2, 1, 5),
      transfer(3, 0, 6),
    ];
    const lines = texts(tellStory(session.state, events, null));
    expect(lines).toContain("Player 1: Coins 0 · Player 2: Coins 6");
    expect(lines.join("\n")).not.toContain("Coins 1");
    expect(lines.join("\n")).not.toContain("Coins 5");
  });

  it("says nothing of a player's helper attribute", () => {
    const session = sessionFor("dice-town", 2, 42);
    const state = structuredClone(session.state);
    for (const definition of state.project.seatAttributes ?? []) {
      if (definition.id === "coins") definition.audience = "helper";
    }
    const events = [
      storyEvent(1, "move.applied", { moveType: "town.go-on" }, "s1", "m1"),
      storyEvent(2, "attribute.changed", {
        holder: { kind: "seat", seatId: "s1" },
        attributeId: "coins",
        definitionId: "coins",
        value: 42,
      }, "s1", "m1"),
    ];
    expect(texts(tellStory(state, events, null)).join("\n")).not.toContain("42");
  });

  it("calls a hidden piece a piece when the game has several kinds", () => {
    const session = sessionFor("dice-town", 2, 42);
    const secret = session.state.components.find((piece) => piece.definitionId === "die-1")!;
    const results = { s1: "loss" as const, s2: "loss" as const };
    const outcome = { results, ranks: { s1: 2, s2: 2 }, endReason: `Defeat ${secret.id}` };
    const state = { ...structuredClone(session.state), status: "ended" as const, ...outcome };
    state.project.scoring!.shared = true;
    const view: PlayerView = { ...viewFor(state, "s1"), status: "ended", ...outcome };
    view.components = view.components.filter((piece) => piece.definitionId !== "die-1");
    const ended = storyEvent(
      session.state.sequence.nextEventSequence,
      "game.ended",
      { reason: outcome.endReason, ranking: [], ranks: outcome.ranks, results },
      null,
      null,
    );
    const end = texts(tellStory(state, [...session.events, ended], view)).find((text) =>
      text.includes("Defeat"),
    );
    expect(end).toContain("a piece");
    expect(end).not.toContain("a card");
  });

  it("names players on shared value lines", () => {
    const session = sessionFor("dice-town", 2, 42);
    const events = [
      storyEvent(1, "move.applied", { moveType: "town.go-on" }, "s1", "m1"),
      storyEvent(
        2,
        "attribute.changed",
        { holder: { kind: "seat", seatId: "s1" }, attributeId: "coins", value: 2 },
        "s1",
        "m1",
      ),
      storyEvent(
        3,
        "attribute.changed",
        { holder: { kind: "seat", seatId: "s2" }, attributeId: "coins", value: 7 },
        "s2",
        "m1",
      ),
    ];
    expect(texts(tellStory(session.state, events, null))).toContain(
      "Player 1: Coins 2 · Player 2: Coins 7",
    );
  });

  it("keeps the last net value once per player and value", () => {
    const session = sessionFor("dice-town", 2, 42);
    const events = [
      storyEvent(
        1,
        "attribute.changed",
        { holder: { kind: "seat", seatId: "s1" }, attributeId: "coins", value: 3 },
        "s1",
        "before",
      ),
      storyEvent(2, "move.applied", { moveType: "town.go-on" }, "s1", "m1"),
      ...[2, 4, 4].map((value, index) =>
        storyEvent(
          index + 3,
          "attribute.changed",
          { holder: { kind: "seat", seatId: "s1" }, attributeId: "coins", value },
          "s1",
          "m1",
        ),
      ),
      storyEvent(
        6,
        "attribute.changed",
        { holder: { kind: "seat", seatId: "s2" }, attributeId: "coins", value: 7 },
        "s2",
        "m1",
      ),
      storyEvent(
        7,
        "derived.changed",
        { derivedValueId: "coinCount", seatId: "s1", value: 4 },
        "s1",
        "m1",
      ),
      storyEvent(
        8,
        "derived.changed",
        { derivedValueId: "coinCount", seatId: "s2", value: 7 },
        "s2",
        "m1",
      ),
    ];
    const turn = tellStory(session.state, events, null).find((candidate) => candidate.turn === 1);
    const lines = turn?.lines.map((line) => line.text) ?? [];
    expect(lines).toContain("Player 1: Coins 4 · Player 2: Coins 7");
    expect(lines.join("\n")).not.toContain("Coins 2");
    expect(lines.join("\n").match(/Player 1: Coins/g)).toHaveLength(1);
  });

  it("omits a value that returns to its starting state within one line", () => {
    const session = sessionFor("dice-town", 2, 42);
    const events = [
      storyEvent(
        1,
        "attribute.changed",
        { holder: { kind: "seat", seatId: "s1" }, attributeId: "coins", value: 3 },
        "s1",
        "before",
      ),
      storyEvent(2, "move.applied", { moveType: "town.go-on" }, "s1", "m1"),
      storyEvent(
        3,
        "attribute.changed",
        { holder: { kind: "seat", seatId: "s1" }, attributeId: "coins", value: 2 },
        "s1",
        "m1",
      ),
      storyEvent(
        4,
        "attribute.changed",
        { holder: { kind: "seat", seatId: "s1" }, attributeId: "coins", value: 3 },
        "s1",
        "m1",
      ),
      storyEvent(
        5,
        "attribute.changed",
        { holder: { kind: "seat", seatId: "s1" }, attributeId: "coins", value: 3 },
        "s1",
        "m1",
      ),
    ];
    const turn = tellStory(session.state, events, null).find((candidate) => candidate.turn === 1);
    expect(turn?.lines.some((line) => line.text.includes("Coins"))).toBe(false);
  });

  it("does not prefix a single player's value", () => {
    const session = sessionFor("dice-town", 2, 42);
    const events = [
      storyEvent(1, "move.applied", { moveType: "town.go-on" }, "s1", "m1"),
      storyEvent(
        2,
        "attribute.changed",
        { holder: { kind: "seat", seatId: "s2" }, attributeId: "coins", value: 7 },
        "s2",
        "m1",
      ),
    ];
    const lines = texts(tellStory(session.state, events, null));
    expect(lines).toContain("Coins 7");
    expect(lines).not.toContain("Player 2: Coins 7");
  });

  it("does not fill old prompt placeholders with current values", () => {
    const session = sessionFor("regicide");
    const events = [
      storyEvent(1, "move.applied", { moveType: "turn.yield" }),
      storyEvent(2, "decision.prompted", {
        decisionId: "d1",
        seatId: "s1",
        prompt: "Discard a card. {damageLeft} damage left to cover.",
        required: false,
      }),
      storyEvent(3, "decision.answered", {
        decisionId: "d1",
        seatId: "s1",
        moveType: "decision.decline",
        declined: true,
      }),
    ];
    const lines = texts(tellStory(session.state, events, playView(session, "s1", false).state));
    expect(lines).toContain("Player 1 passed on: Discard a card.");
    expect(lines.some((line) => line.includes("damage left"))).toBe(false);
  });

  it("tells a yield as an action", () => {
    const session = sessionFor("regicide");
    advance(session, onlyMove(session, "turn.yield"), "s1");
    expect(texts(story(session))).toContain("Player 1: Yield.");
  });

  it("shares the summary wording for a normal win and a shared victory", () => {
    const ttt = sessionFor("tic-tac-toe");
    let player = "s1";
    for (const cell of [
      { row: 0, column: 0 },
      { row: 1, column: 0 },
      { row: 0, column: 1 },
      { row: 1, column: 1 },
      { row: 0, column: 2 },
    ]) {
      const move = offeredMoves(ttt.state, player).find((candidate) => {
        if (candidate.type !== "component.move") return false;
        const address = candidate.payload.cell;
        return (
          typeof address === "object" &&
          address !== null &&
          !Array.isArray(address) &&
          "row" in address &&
          "column" in address &&
          address.row === cell.row &&
          address.column === cell.column
        );
      });
      if (move === undefined) throw new Error("Missing winning move.");
      player = advance(ttt, move, player);
    }
    expect(texts(story(ttt))).toContain("Player 1 wins.");
    const regicide = replayPinned();
    for (const viewer of ["s1", "s2", null] as const) {
      expect(texts(story(regicide, viewer))).toContain("You won together: Victory.");
    }
  });

  it("tells a shared defeat with its reason", () => {
    const session = sessionFor("regicide");
    const ended: GameEvent = {
      sequence: session.state.sequence.nextEventSequence,
      actor: null,
      type: "game.ended",
      cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
      payload: {
        reason: "Defeat: the damage could not be covered",
        ranking: [],
        ranks: { s1: 2, s2: 2 },
        results: { s1: "loss", s2: "loss" },
      },
      visibility: "public",
      viewers: [],
    };
    const state = {
      ...session.state,
      status: "ended" as const,
      results: { s1: "loss" as const, s2: "loss" as const },
      ranks: { s1: 2, s2: 2 },
      endReason: "Defeat: the damage could not be covered",
    };
    const view: PlayerView = {
      ...viewFor(state, "s1"),
      status: "ended",
      results: state.results,
      ranks: state.ranks,
      endReason: state.endReason,
    };
    const lines = texts(tellStory(state, [...session.events, ended], view));
    expect(lines).toContain("You lost together: Defeat: the damage could not be covered.");
  });

  it("does not put project IDs in any story text throughout the pinned game", () => {
    const session = sessionFor("regicide", pinned.seats, pinned.seed);
    let player = seatToAct(session.state, "s1");
    const ids = new Set<string>(["s1", "s2"]);
    for (const component of session.state.components) ids.add(component.id);
    for (const zone of session.state.zones) ids.add(zone.id);
    for (const definition of session.state.project.componentDefinitions) ids.add(definition.id);
    for (const definition of session.state.project.zoneDefinitions) ids.add(definition.id);
    for (const candidate of pinned.moves) {
      const move = offeredMoves(session.state, player).find(
        (item) =>
          item.type === candidate.type &&
          JSON.stringify(item.payload) === JSON.stringify(candidate.payload),
      );
      if (move === undefined) throw new Error(`Pinned move was not offered: ${candidate.id}`);
      player = advance(session, move, player);
      for (const viewer of ["s1", "s2", null] as const) {
        for (const text of texts(story(session, viewer))) {
          const leaked = [...ids].filter(
            (id) =>
              (id.includes("-") || id.includes(":") || id === "s1" || id === "s2") &&
              text.includes(id),
          );
          expect(leaked, text).toEqual([]);
        }
      }
    }
  });
});
