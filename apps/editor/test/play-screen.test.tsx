import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { viewFor } from "@web-bg/engine";
import type { PlayerView } from "@web-bg/engine";
import { createPlaySession } from "../src/playSession.js";
import type { PlaySession } from "../src/playSession.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import { ActionBar } from "../src/play/ActionBar.js";
import { PlayScreen } from "../src/play/PlayScreen.js";
import { Summary } from "../src/play/Summary.js";
import { StatusBar } from "../src/play/StatusBar.js";
import { seatAvatar } from "../src/play/seatStyle.js";
import { readChoices } from "../src/play/choices.js";
import { ThemeProvider } from "../src/theme/ThemeProvider.js";

const noop = () => undefined;

function sessionFor(sampleId: string, seats = 2): PlaySession {
  const project = samples.find((sample) => sample.id === sampleId)?.load();
  if (project === undefined) throw new Error(`Missing sample ${sampleId}.`);
  return createPlaySession(project, project.layouts[0]!.id, createDefaultSeats(seats), 42);
}

function renderPlay(session: PlaySession): string {
  return renderToStaticMarkup(
    <ThemeProvider>
      <PlayScreen session={session} onSessionChange={noop} onNewGame={noop} onRestartDeal={noop} />
    </ThemeProvider>,
  );
}

describe("Play screen", () => {
  it("server-renders the table, bars, seat strip and available tabs for both games", () => {
    for (const [sampleId, expected] of [
      ["tic-tac-toe", "Place a mark"],
      ["regicide", "Choose a piece"],
    ] as const) {
      const html = renderPlay(sessionFor(sampleId));
      expect(html).toContain("Play table");
      expect(html).toContain("Players");
      expect(html).toContain("Actions");
      expect(html).toContain("Log");
      if (sampleId === "regicide") expect(html).toContain("-tab-table");
      else expect(html).not.toContain("-tab-table");
      expect(html).toContain("Rules");
      expect(html).toContain("Player 1&#x27;s turn");
      expect(html).not.toContain("Your turn");
      expect(html).toContain(expected);
    }
  });

  it("uses seat numbers for duplicate initials and omits hand counters without hands", () => {
    const session = sessionFor("tic-tac-toe");
    expect(seatAvatar(session.state, 0)).toBe("1");
    expect(seatAvatar(session.state, 1)).toBe("2");
    const html = renderPlay(session);
    expect(html).not.toContain("tabler-icon-cards");
    const regicide = renderPlay(sessionFor("regicide"));
    expect(regicide).not.toContain("Maximum hand:");
  });

  it("uses free-play texts without a player, turn or to-act marker", () => {
    const project = createDefaultProject();
    const session = createPlaySession(project, project.layouts[0]!.id, createDefaultSeats(2), 42);
    const html = renderPlay(session);
    expect(html).toContain("Free play");
    expect(html).toContain("Move any piece.");
    expect(html).not.toContain("to act");
    expect(html).not.toContain("Player 1&#x27;s turn");
    expect(html).not.toContain("Turn 1");
  });

  it("shows only Game over in the ended status", () => {
    const session = sessionFor("tic-tac-toe");
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <StatusBar
          state={{ ...session.state, status: "ended" }}
          viewer="s1"
          actor="s1"
          follow={true}
        />
      </ThemeProvider>,
    );
    expect(html).toContain("Game over");
    expect(html).not.toContain("Final result");
    expect(html).not.toContain("Turn");
    expect(html).not.toContain("seatInitial");
  });

  it("does not put the other seat's hidden hand names in the page", () => {
    const session = sessionFor("regicide");
    const otherHand = session.state.zones.find((zone) => zone.id === "hand::s2");
    expect(otherHand).toBeDefined();
    const html = renderPlay(session);
    for (const componentId of otherHand!.componentIds) {
      const component = session.state.components.find((candidate) => candidate.id === componentId);
      const definition = session.state.project.componentDefinitions.find(
        (candidate) => candidate.id === component?.definitionId,
      );
      const title =
        definition?.appearance?.kind === "card" ? definition.appearance.front.title : null;
      if (title !== null && title.length > 0) expect(html).not.toContain(title);
      expect(html).not.toContain(componentId);
    }
  });

  it("renders a refusal as an announced danger message in the action bar", () => {
    const session = sessionFor("tic-tac-toe");
    const choices = readChoices(session.state, "s1", { pieces: new Set(), zones: new Set() });
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <ActionBar
          choices={choices}
          labelFor={() => null}
          declineLabel="Skip"
          instruction="Choose a place."
          refusal="That move is not possible now."
          bottom={0}
          overflowBottom={64}
          onMove={noop}
        />
      </ThemeProvider>,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("That move is not possible now.");
  });

  it("renders winner, differing results, scores and summary actions from a player view", () => {
    const session = sessionFor("tic-tac-toe");
    const view: PlayerView = {
      ...viewFor(session.state, "s1"),
      status: "ended",
      results: { s1: "win", s2: "loss" },
      scores: { s1: 1, s2: 0 },
      ranking: ["s1", "s2"],
      ranks: { s1: 1, s2: 2 },
      endReason: "Three in a row",
    };
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <Summary
          state={session.state}
          view={view}
          bottom={0}
          onNewGame={noop}
          onRestartDeal={noop}
        />
      </ThemeProvider>,
    );
    expect(html).toContain("Player 1 wins");
    expect(html).toContain("Three in a row");
    expect(html).toContain("1st");
    expect(html).toContain("2nd");
    expect(html).toContain("Player 1");
    expect(html).toContain("Player 2");
    expect(html).not.toContain("summaryResult");
    expect(html).toContain("New game");
    expect(html).toContain("Restart this deal");
  });

  it("shows equal places once each with trophies and the reason once", () => {
    const session = sessionFor("tic-tac-toe");
    const view: PlayerView = {
      ...viewFor(session.state, "s1"),
      status: "ended",
      results: { s1: "draw", s2: "draw" },
      ranking: ["s2", "s1"],
      ranks: { s1: 1, s2: 1 },
      endReason: "Shared win",
    };
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <Summary
          state={session.state}
          view={view}
          bottom={0}
          onNewGame={noop}
          onRestartDeal={noop}
        />
      </ThemeProvider>,
    );
    expect(html.match(/>1st</g)).toHaveLength(2);
    expect(html).not.toContain("Tied");
    expect(html.match(/aria-label="First place"/g)).toHaveLength(2);
    expect(html.match(/Shared win/g)).toHaveLength(1);
    expect(html.indexOf("Player 2")).toBeLessThan(html.indexOf("Player 1"));
  });

  it("adds result words when the places do not tell them", () => {
    const session = sessionFor("tic-tac-toe");
    const view: PlayerView = {
      ...viewFor(session.state, "s1"),
      status: "ended",
      results: { s1: "win", s2: "draw" },
      ranking: ["s1", "s2"],
      ranks: { s1: 1, s2: 2 },
      endReason: "Result",
    };
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <Summary
          state={session.state}
          view={view}
          bottom={0}
          onNewGame={noop}
          onRestartDeal={noop}
        />
      </ThemeProvider>,
    );
    expect(html).toContain(">draw<");
    expect(html).toContain("2nd");
  });

  it("keeps result words when no places are available", () => {
    const session = sessionFor("tic-tac-toe");
    const view: PlayerView = {
      ...viewFor(session.state, "s1"),
      status: "ended",
      results: { s1: "win", s2: "loss" },
      endReason: "Result",
    };
    delete view.ranking;
    delete view.ranks;
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <Summary
          state={session.state}
          view={view}
          bottom={0}
          onNewGame={noop}
          onRestartDeal={noop}
        />
      </ThemeProvider>,
    );
    expect(html).toContain("summaryResult");
    expect(html).toContain("win");
    expect(html).toContain("loss");
    expect(html).not.toContain("summaryPlace");
  });

  it("shows only the scores the player view holds", () => {
    const session = sessionFor("tic-tac-toe");
    const project = structuredClone(session.state.project);
    project.scoring!.showScores = true;
    const state = { ...session.state, project, scores: { s1: 7731, s2: 3 } };
    const summary = (scores: PlayerView["scores"]) => {
      const view = { ...viewFor(state, "s1"), status: "ended" as const, scores };
      return renderToStaticMarkup(
        <ThemeProvider>
          <Summary
            state={state}
            view={view as PlayerView}
            bottom={0}
            onNewGame={noop}
            onRestartDeal={noop}
          />
        </ThemeProvider>,
      );
    };
    expect(summary({ s1: 7731, s2: 3 })).toContain("7731");
    expect(summary({})).not.toContain("7731");
  });
});
