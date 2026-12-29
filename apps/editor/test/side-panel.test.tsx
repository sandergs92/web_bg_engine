// @ts-expect-error The editor tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { viewFor } from "@web-bg/engine";
import type { GameEvent, PlayerView } from "@web-bg/engine";
import { DebugDrawer } from "../src/shell/DebugDrawer.js";
import type { DebugMoveControls } from "../src/shell/DebugDrawer.js";
import { SidePanel, TableTab, tableModel } from "../src/play/SidePanel.js";
import { Markdown } from "../src/play/markdown.js";
import { createPlaySession, playView } from "../src/playSession.js";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import { ThemeProvider } from "../src/theme/ThemeProvider.js";

const noop = () => undefined;

function sessionFor(sampleId: string) {
  const project = samples.find((sample) => sample.id === sampleId)?.load();
  if (project === undefined) throw new Error(`Missing sample ${sampleId}.`);
  return createPlaySession(project, project.layouts[0]!.id, createDefaultSeats(2), 42);
}

function renderPanel(sampleId: string): string {
  const session = sessionFor(sampleId);
  const viewed = playView(session, "s1", false);
  return renderToStaticMarkup(
    <ThemeProvider>
      <SidePanel
        state={session.state}
        events={viewed.events}
        view={viewed.state}
        tableView={viewed.state}
      />
    </ThemeProvider>,
  );
}

function renderDebug(
  session: ReturnType<typeof sessionFor>,
  events: readonly GameEvent[],
  visible: PlayerView,
  seeEverything = false,
  showTimingWindows = true,
): string {
  const controls: DebugMoveControls = {
    moveText: "{}",
    validationError: null,
    onMoveTextChange: noop,
    onApplyMove: noop,
    events,
    state: session.state,
    visible,
  };
  return renderToStaticMarkup(
    <ThemeProvider>
      <DebugDrawer
        opened={true}
        onClose={noop}
        seeEverything={seeEverything}
        onSeeEverythingChange={noop}
        showTimingWindows={showTimingWindows}
        onShowTimingWindowsChange={noop}
        showHelperValues={false}
        onShowHelperValuesChange={noop}
        showInternalNames={false}
        onShowInternalNamesChange={noop}
        seed={42}
        controls={controls}
      />
    </ThemeProvider>,
  );
}

describe("Play side panel", () => {
  it("hides an empty Table tab and renders the log and rules tabs", () => {
    const html = renderPanel("tic-tac-toe");
    expect(html).toContain("Log");
    expect(html).not.toContain("-tab-table");
    expect(html).toContain("Rules");
    expect(html).toContain("The game was set up.");
    expect(html).toContain("Collapse side panel");
  });

  it("keeps per-seat values available and uses a real disclosure button", () => {
    const html = renderPanel("regicide");
    expect(html).toContain("-tab-table");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="story-details-setup"');
    expect(html).toContain("Details for The game was set up.");
    expect(html).not.toContain("tabler-icon-dots");
  });

  it("shows only the scores the player view holds", () => {
    const session = sessionFor("tic-tac-toe");
    const project = structuredClone(session.state.project);
    project.scoring!.showScores = true;
    const state = { ...session.state, project, scores: { s1: 7731, s2: 3 } };
    const panel = (scores: { [seat: string]: number }) => {
      const view = { ...playView(session, "s1", false).state, scores };
      return renderToStaticMarkup(
        <ThemeProvider>
          <TableTab state={state} view={view} model={tableModel(state, view)} />
        </ThemeProvider>,
      );
    };
    expect(panel({ s1: 7731, s2: 3 })).toContain("7731");
    expect(panel({})).toContain("Scoreboard");
    expect(panel({})).not.toContain("7731");
  });

  it("redacts debug names unless See everything is on", () => {
    const session = sessionFor("regicide");
    const event: GameEvent = {
      sequence: 1,
      actor: "s1",
      type: "component.moved",
      cause: { moveId: "m1", clauseId: null, effectId: null, parentSequence: null },
      payload: {
        componentId: "hearts-9",
        fromZoneId: "hand::s1",
        toZoneId: "discard-pile",
        position: null,
        cell: null,
      },
      visibility: "public",
      viewers: [],
    };
    const visible = viewFor(session.state, "s1");
    const redacted = renderDebug(session, [event], visible);
    expect(redacted).toContain("#1");
    expect(redacted).not.toContain("hearts-9");
    expect(redacted).not.toContain("9 of Hearts");
    const full = renderDebug(session, [event], visible, true);
    expect(full).toContain("hearts-9");
  });

  it("restores the Timing windows switch in the debug log", () => {
    const session = sessionFor("regicide");
    const events: GameEvent[] = [
      {
        sequence: 1,
        actor: null,
        type: "window.opened",
        cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
        payload: {
          windowId: "w1",
          windowName: "Before move",
          timing: "when",
          moveType: "component.move",
        },
        visibility: "public",
        viewers: [],
      },
      {
        sequence: 2,
        actor: "s1",
        type: "component.moved",
        cause: { moveId: "m1", clauseId: null, effectId: null, parentSequence: 1 },
        payload: {
          componentId: null,
          fromZoneId: "hand::s1",
          toZoneId: "discard-pile",
          position: null,
          cell: null,
        },
        visibility: "public",
        viewers: [],
      },
    ];
    const visible = viewFor(session.state, "s1");
    const hidden = renderDebug(session, events, visible, false, false);
    const shown = renderDebug(session, events, visible, false, true);
    expect(hidden).not.toContain("Before move");
    expect(shown).toContain("Before move");
  });

  it("uses 14 px semibold text for the player's own move", () => {
    const css = readFileSync(new URL("../src/play/SidePanel.module.css", import.meta.url), "utf8");
    expect(css).toMatch(
      /\.moveStart \.lineButton\s*\{[^}]*font-weight: var\(--mantine-font-weight-semibold\)/s,
    );
    expect(css).toMatch(/\.lineButton\s*\{[^}]*font-size: var\(--mantine-font-size-sm\)/s);
  });

  it("renders markdown formatting without injecting HTML", () => {
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <Markdown
          markdown={[
            "# Rules",
            "",
            "A **bold** and *italic* word.",
            "",
            "- one",
            "- two",
            "",
            "| A | B |",
            "| --- | --- |",
            "| 1 | 2 |",
            "",
            "<img src=x onerror=alert(1)>",
          ].join("\n")}
        />
      </ThemeProvider>,
    );
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain("<table");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
  });
});
