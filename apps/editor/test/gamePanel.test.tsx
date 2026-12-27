// @ts-expect-error Node types are not installed in this test project.
import { readFileSync } from "node:fs";
import { viewFor } from "@web-bg/engine";
import type { GameState, Project, Seat } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PlayMode, { EventItems, GamePanel, nestEvents } from "../src/PlayMode.js";
import { eventSentence } from "../src/eventSentences.js";
import { componentName } from "../src/playMoves.js";
import { offeredMoves } from "../src/playMoves.js";
import { applyPlayMove, createPlaySession, playView } from "../src/playSession.js";
import { createDefaultSeats } from "../src/project.js";

function sample(name: string, layoutId: string, seats: readonly Seat[] = createDefaultSeats()) {
  const project = JSON.parse(readFileSync(
    new URL(`../src/samples/${name}.json`, import.meta.url), "utf8",
  )) as Project;
  return { project, session: createPlaySession(project, layoutId, seats, 42) };
}

function panel(state: GameState, player = "s1"): string {
  return renderToStaticMarkup(<GamePanel state={state} view={viewFor(state, player)} />);
}

function playTicTacToe() {
  const { project, session: initial } = sample("tic-tac-toe", "ttt-layout");
  let session = initial;
  const sequence = [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]] as const;
  for (const [index, [row, column]] of sequence.entries()) {
    const actor = index % 2 === 0 ? "s1" : "s2";
    const move = offeredMoves(session.state, actor).find((candidate) => {
      const cell = candidate.payload.cell;
      return typeof cell === "object" && cell !== null && !Array.isArray(cell) &&
        cell.row === row && cell.column === column;
    });
    if (move === undefined) throw new Error("Missing tic-tac-toe move");
    session = applyPlayMove(session, move);
  }
  return { project, session };
}

function playRegicideToEnd() {
  const { project, session: initial } = sample("regicide", "regicide-layout");
  let session = initial;
  for (let index = 0; index < 100 && session.state.status !== "ended"; index += 1) {
    const view = viewFor(session.state, "s1");
    const actor = view.waitingFor ?? view.activeSeats[0];
    if (actor === undefined) throw new Error("Regicide has no active seat");
    const moves = offeredMoves(session.state, actor);
    const move = moves.find((candidate) => candidate.type !== "decision.decline") ?? moves[0];
    if (move === undefined) throw new Error("Regicide has no legal move");
    session = applyPlayMove(session, move);
  }
  if (session.state.status !== "ended") throw new Error("Regicide did not end");
  return { project, session };
}

describe("Game panel", () => {
  it("shows a running tic-tac-toe turn, phase, named values, and expand-only lines", () => {
    const { session } = sample("tic-tac-toe", "ttt-layout");
    const html = panel(session.state);
    expect(html).toContain("Turn 1");
    expect(html).toContain("Phase Turn");
    for (const name of ["Lines", "Winning lines", "Winner", "Board full"]) {
      expect(html).toContain(name);
    }
    expect(html).toContain('<details class="derived-records">');
    expect(html).not.toContain('<details class="derived-records" open');
    expect(html).toContain("<summary>Lines</summary>");
  });

  it("shows the first-line result, end reason, scores, ranks, and every result", () => {
    const { session } = playTicTacToe();
    const html = panel(session.state);
    expect(session.state.status).toBe("ended");
    expect(html.indexOf("Game over.")).toBeLessThan(html.indexOf("Turn "));
    expect(html).toContain("Player 1: win");
    expect(html).toContain("Player 2: loss");
    expect(html).toContain("Scores and ranking");
    expect(html).toContain("score 1");
    expect(html).toContain("rank 1");
    expect(html).toContain("Phase End");
  });

  it("shows running Regicide phase and per-seat derived values with seat names", () => {
    const { session } = sample("regicide", "regicide-layout");
    const html = panel(session.state);
    expect(html).toContain("Phase Play or yield");
    expect(html).toContain("Player 1 — Maximum hand");
    expect(html).toContain("Player 2 — Maximum hand");
  });

  it("shows an actual ended Regicide result and outcome", () => {
    const { session } = playRegicideToEnd();
    const html = panel(session.state);
    expect(html).toContain("Defeat: the damage could not be covered.");
    expect(html).toContain("Player 1: loss");
    expect(html).toContain("Player 2: loss");
    expect(html).toContain("Scores and ranking");
  });
});

describe("Play information privacy", () => {
  it("shows scores and ranking only when the view has them", () => {
    const { session } = sample("tic-tac-toe", "ttt-layout");
    const state = structuredClone(session.state);
    state.scores = { s1: 77, s2: 3 };
    const view = { ...viewFor(state, "s1"), scores: {}, ranking: [], ranks: {} };
    const html = renderToStaticMarkup(<GamePanel state={state} view={view} />);
    expect(html).not.toContain("77");
    expect(html).not.toContain("Scores and ranking");
  });

  it("does not put hidden Regicide card names in the panel or redacted log", () => {
    const { project, session } = sample("regicide", "regicide-layout");
    const view = viewFor(session.state, "s1");
    const hiddenNames = session.state.components
      .filter((component) => !view.components.some((visible) => visible.id === component.id))
      .map((component) => componentName(session.state, component.id))
      // Rules such as "Flip a Jester" say this word without telling where a Jester is.
      .filter((name): name is string => name !== undefined && name !== "Jester");
    const redacted = playView(session, "s1", false);
    const html = panel(session.state) + renderToStaticMarkup(<EventItems
      nodes={nestEvents(redacted.events, false)}
      state={session.state}
      visible={redacted.state}
    />);
    expect(hiddenNames.length).toBeGreaterThan(0);
    for (const name of hiddenNames) expect(html).not.toContain(name);
    const playHtml = renderToStaticMarkup(<PlayMode
      project={project}
      layoutId="regicide-layout"
      seats={session.seats}
      initialSession={session}
    />);
    for (const name of hiddenNames) expect(playHtml).not.toContain(name);
    expect(playHtml).toContain('<input type="checkbox"/>Full local log (privileged)');
  });

  it("shows hidden deck order only in the privileged full event stream", () => {
    const { session } = sample("regicide", "regicide-layout");
    const full = playView(session, "s1", true);
    const visibleIds = new Set(viewFor(session.state, "s1").components.map((component) => component.id));
    const hiddenIds = new Set(session.state.components
      .filter((component) => !visibleIds.has(component.id)).map((component) => component.id));
    const shuffled = full.events.find((event) => event.type === "zone.shuffled" &&
      Array.isArray(event.payload.order) &&
      (event.payload.order as string[]).some((id) => hiddenIds.has(id)));
    expect(shuffled).toBeDefined();
    const sentence = eventSentence(session.state, shuffled!);
    const hiddenId = (shuffled!.payload.order as string[]).find((id) => hiddenIds.has(id))!;
    const hiddenName = componentName(session.state, hiddenId);
    expect(hiddenName).toBeDefined();
    expect(sentence).toContain(hiddenName!);
    const redacted = playView(session, "s1", false);
    expect(redacted.events.find((event) => event.sequence === shuffled!.sequence)?.payload.order)
      .toBeUndefined();
  });
});
