import { viewFor } from "@web-bg/engine";
import type { GameEvent } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { eventSentence } from "../src/eventSentences.js";
import { nestEvents } from "../src/play/eventTree.js";
import { tellStory } from "../src/play/story.js";
import { componentName } from "../src/playMoves.js";
import { createPlaySession, playView } from "../src/playSession.js";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";

function sessionFor(sampleId: string) {
  const project = samples.find((sample) => sample.id === sampleId)?.load();
  if (project === undefined) throw new Error(`Missing sample ${sampleId}.`);
  return createPlaySession(project, project.layouts[0]!.id, createDefaultSeats(2), 42);
}

function event(sequence: number, parentSequence: number | null = null): GameEvent {
  return {
    sequence,
    type: `event-${sequence}`,
    actor: null,
    cause: { moveId: null, parentSequence, clauseId: null, effectId: null },
    payload: { sequence },
    visibility: "public",
    viewers: [],
  };
}

describe("nested debug event trees", () => {
  const events = [event(1), event(2, 1), event(3, 2), event(4, 1), event(5, 99)];
  const roots = nestEvents(events);

  it("preserves parent/child/grandchild order and missing-parent roots", () => {
    expect(roots.map((node) => node.event.sequence)).toEqual([1, 5]);
    expect(roots[0]?.children.map((node) => node.event.sequence)).toEqual([2, 4]);
    expect(roots[0]?.children[0]?.children[0]?.event.sequence).toBe(3);
  });

  it("collapses bookkeeping and promotes children only when requested", () => {
    const bookkeeping = (sequence: number, parentSequence: number, type: string): GameEvent => ({
      ...event(sequence, parentSequence),
      type,
    });
    const tree = [
      event(1),
      bookkeeping(2, 1, "window.opened"),
      bookkeeping(3, 2, "effect.queued"),
      event(4, 3),
      event(5, 1),
    ];
    const collapsed = nestEvents(tree, false);
    expect(collapsed.map((node) => node.event.sequence)).toEqual([1]);
    expect(collapsed[0]?.children.map((node) => node.event.sequence)).toEqual([4, 5]);
    const shown = nestEvents(tree, true);
    expect(shown[0]?.children.map((node) => node.event.sequence)).toEqual([2, 5]);
    expect(shown[0]?.children[0]?.children[0]?.children[0]?.event.sequence).toBe(4);
  });
});

describe("Play information privacy", () => {
  it("does not put hidden Regicide card names in the redacted story", () => {
    const session = sessionFor("regicide");
    const view = viewFor(session.state, "s1");
    const hiddenNames = session.state.components
      .filter((component) => !view.components.some((visible) => visible.id === component.id))
      .map((component) => componentName(session.state, component.id))
      .filter((name): name is string => name !== undefined && name !== "Jester");
    const redacted = playView(session, "s1", false);
    const html = JSON.stringify(tellStory(session.state, redacted.events, redacted.state));
    expect(hiddenNames.length).toBeGreaterThan(0);
    for (const name of hiddenNames) expect(html).not.toContain(name);
  });

  it("shows hidden deck order only in the privileged full event stream", () => {
    const session = sessionFor("regicide");
    const full = playView(session, "s1", true);
    const visibleIds = new Set(
      viewFor(session.state, "s1").components.map((component) => component.id),
    );
    const hiddenIds = new Set(
      session.state.components
        .filter((component) => !visibleIds.has(component.id))
        .map((component) => component.id),
    );
    const shuffled = full.events.find(
      (event) =>
        event.type === "zone.shuffled" &&
        Array.isArray(event.payload.order) &&
        (event.payload.order as string[]).some((id) => hiddenIds.has(id)),
    );
    expect(shuffled).toBeDefined();
    const sentence = eventSentence(session.state, shuffled!);
    const hiddenId = (shuffled!.payload.order as string[]).find((id) => hiddenIds.has(id))!;
    const hiddenName = componentName(session.state, hiddenId);
    expect(hiddenName).toBeDefined();
    expect(sentence).toContain(hiddenName!);
    const redacted = playView(session, "s1", false);
    expect(
      redacted.events.find((event) => event.sequence === shuffled!.sequence)?.payload.order,
    ).toBeUndefined();
  });
});
