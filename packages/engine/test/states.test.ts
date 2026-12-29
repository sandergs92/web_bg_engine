import { describe, expect, it } from "vitest";

import {
  CollectedReads,
  apply,
  evaluateExpression,
  initializeGame,
  redactEventsFor,
  replayGame,
  validateRuleDefinitions,
  viewFor,
} from "../src/index.js";
import { availableActions } from "../src/core-actions.js";
import { roll } from "../src/states.js";
import type {
  ComponentDefinition,
  ComponentInstance,
  EffectNode,
  EffectTemplateDefinition,
  EventCause,
  Expression,
  GameEvent,
  GameState,
  JsonValue,
  Move,
  Project,
  Seat,
  ZoneDefinition,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const source = "source";
const faceIds = ["one", "two", "three", "four", "five", "six"];

interface EffectCase {
  id: string;
  type: string;
  compiled: EffectNode;
}

function effectCases(): EffectCase[] {
  return [
    {
      id: "set-die",
      type: "custom.set-die",
      compiled: { kind: "setState", componentId: l("die"), state: l("two") },
    },
    {
      id: "clear-die",
      type: "custom.clear-die",
      compiled: { kind: "setState", componentId: l("die"), state: l(null) },
    },
    {
      id: "roll-die",
      type: "custom.roll-die",
      compiled: { kind: "roll", componentId: l("die") },
    },
    {
      id: "roll-token",
      type: "custom.roll-token",
      compiled: { kind: "roll", componentId: l("token") },
    },
    {
      id: "roll-hidden",
      type: "custom.roll-hidden",
      compiled: { kind: "roll", componentId: l("hidden-die") },
    },
    {
      id: "roll-private",
      type: "custom.roll-private",
      compiled: { kind: "roll", componentId: l("private-die") },
    },
    {
      id: "set-hidden",
      type: "custom.set-hidden",
      compiled: {
        kind: "setState",
        componentId: l("hidden-die"),
        state: l("three"),
      },
    },
  ];
}

function zone(
  id: string,
  visibility: ZoneDefinition["visibility"],
  owner: string | null = null,
): ZoneDefinition {
  return {
    id,
    name: id,
    type: "pool",
    shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility,
    owner,
    adjacency: [],
  };
}

function piece(
  id: string,
  definitionId: string,
  zoneId: string,
  state: string | null,
  position = 0,
): ComponentInstance {
  return {
    id,
    definitionId,
    zoneId,
    position,
    cell: null,
    state,
    owner: null,
    attributes: [],
    childZoneIds: [],
  };
}

function dieDefinition(): ComponentDefinition {
  return {
    id: "die-def",
    type: "die",
    size: { width: 10, height: 10 },
    quantity: null,
    appearance: {
      kind: "die",
      sideCount: 6,
      faces: faceIds.map((id, index) => ({
        id,
        text: String(index + 1),
        icon: null,
        value: index + 1,
      })),
    },
    states: [],
    attributes: [],
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function tokenDefinition(): ComponentDefinition {
  return {
    id: "token-def",
    type: "token",
    size: { width: 10, height: 10 },
    quantity: null,
    states: [{ id: "up", name: "Up" }, { id: "down", name: "Down" }],
    attributes: [],
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function makeProject(): Project {
  const cases = effectCases();
  return {
    id: "project",
    name: "States",
    description: "State and roll fixture",
    table: { width: 100, height: 100, snapGrid: null },
    rulebook: {
      markdown: "",
      version: "1",
      sources: [{ id: source, title: "Source", version: "1", kind: "rulebook" }],
    },
    componentDefinitions: [dieDefinition(), tokenDefinition()],
    zoneDefinitions: [
      zone("public-def", "public"),
      zone("hidden-def", "hidden-from-all"),
      zone("private-def", "owner-only", "s1"),
    ],
    layouts: [{
      id: "layout",
      name: "Layout",
      zones: [
        {
          id: "public",
          definitionId: "public-def",
          seatId: null,
          componentIds: ["die", "token"],
        },
        {
          id: "hidden",
          definitionId: "hidden-def",
          seatId: null,
          componentIds: ["hidden-die"],
        },
        {
          id: "private",
          definitionId: "private-def",
          seatId: null,
          componentIds: ["private-die"],
        },
      ],
      components: [
        piece("die", "die-def", "public", null),
        piece("token", "token-def", "public", "up", 1),
        piece("hidden-die", "die-def", "hidden", null),
        piece("private-die", "die-def", "private", null),
      ],
      setupScript: [],
    }],
    attributes: [],
    derivedValues: [],
    coreActions: cases.map((item) => ({
      id: item.id,
      name: item.id,
      condition: l(true),
      cost: l(0),
      sourceId: source,
      moves: [{ type: item.type, payload: {} }],
      effectTemplateId: `${item.id}-effect`,
      budgetExempt: false,
    })),
    standingRules: [],
    phases: [],
    effectTemplates: cases.map((item): EffectTemplateDefinition => ({
      id: `${item.id}-effect`,
      name: item.id,
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: item.compiled,
      sourceId: source,
    })),
    vocabulary: [],
  };
}

function makeSeats(): Seat[] {
  return [
    { id: "s1", kind: "human", displayName: "One", attributes: [] },
    { id: "s2", kind: "human", displayName: "Two", attributes: [] },
  ];
}

function started(): {
  project: Project;
  seats: Seat[];
  state: GameState;
  events: GameEvent[];
} {
  const project = makeProject();
  const seats = makeSeats();
  const result = initializeGame(project, "layout", seats, 42);
  return { project, seats, state: result.state, events: result.events };
}

function mutableState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

function moveFor(state: GameState, actionId: string): Move {
  const available = availableActions(state, "s1").find(
    (candidate) => candidate.action.id === actionId,
  );
  if (available === undefined) throw new Error(`Missing action ${actionId}.`);
  return available.moves[0]!;
}

function applyAction(state: GameState, actionId: string) {
  return apply(state, moveFor(state, actionId));
}

function component(state: GameState, id: string): ComponentInstance {
  const found = state.components.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`Missing component ${id}.`);
  return found;
}

function onlyEvent(events: readonly GameEvent[], type: string): GameEvent {
  const matches = events.filter((event) => event.type === type);
  expect(matches).toHaveLength(1);
  return matches[0]!;
}

function shown(state: GameState, id: string): JsonValue {
  return evaluateExpression(
    { kind: "shownValue", componentId: l(id) },
    { state },
  );
}

const cause: EventCause = {
  moveId: null,
  clauseId: null,
  effectId: null,
  parentSequence: null,
};

describe("component states and dice", () => {
  it("accepts a die face as a starting state and rejects an unknown one", () => {
    const valid = makeProject();
    valid.layouts[0]!.components.find((candidate) => candidate.id === "die")!.state = "four";
    const result = initializeGame(valid, "layout", makeSeats(), 42);
    expect(component(result.state, "die").state).toBe("four");
    expect(shown(result.state, "die")).toBe(4);

    const invalid = makeProject();
    invalid.layouts[0]!.components.find((candidate) => candidate.id === "die")!.state = "up";
    expect(() => initializeGame(invalid, "layout", makeSeats(), 42))
      .toThrow(/unknown state/i);
  });

  it("sets and clears states, exposes face values, and treats a present state as a no-op", () => {
    const initial = started().state;
    const set = applyAction(initial, "set-die");
    expect(component(set.state, "die").state).toBe("two");
    expect(onlyEvent(set.events, "component.stateChanged").payload).toEqual({
      componentId: "die",
      previous: null,
      state: "two",
    });
    expect(shown(set.state, "die")).toBe(2);
    expect(shown(set.state, "token")).toBeNull();

    const same = applyAction(set.state, "set-die");
    expect(same.events.some((event) => event.type === "component.stateChanged")).toBe(false);
    expect(same.state.components).toEqual(set.state.components);

    const cleared = applyAction(set.state, "clear-die");
    expect(component(cleared.state, "die").state).toBeNull();
    expect(onlyEvent(cleared.events, "component.stateChanged").payload).toEqual({
      componentId: "die",
      previous: "two",
      state: null,
    });
    expect(shown(cleared.state, "die")).toBeNull();
  });

  it("reports shownValue reads like componentState and hides them in player views", () => {
    const initial = mutableState(started().state);
    const reads = new CollectedReads();
    evaluateExpression(
      { kind: "shownValue", componentId: l("hidden-die") },
      { state: initial, reads },
    );
    expect(reads.zones.has("hidden")).toBe(true);

    component(initial, "hidden-die").state = "four";
    initial.project.derivedValues.push(
      {
        id: "public-shown",
        name: "Public shown",
        sourceId: source,
        formula: { kind: "shownValue", componentId: l("die") },
      },
      {
        id: "hidden-shown",
        name: "Hidden shown",
        sourceId: source,
        formula: { kind: "shownValue", componentId: l("hidden-die") },
      },
    );
    const view = viewFor(initial, "s1");
    expect(view.derivedValues?.["public-shown"]).toBeNull();
    expect(view.derivedValues?.["hidden-shown"]).toBeUndefined();
  });

  it("refuses to calculate with a face value that is not a whole number", () => {
    const state = mutableState(started().state);
    component(state, "die").state = "two";
    const definition = state.project.componentDefinitions.find((piece) => piece.type === "die")!;
    if (definition.appearance?.kind !== "die") throw new Error("Expected a die.");
    definition.appearance.faces.find((face) => face.id === "two")!.value = 1.5;
    expect(() =>
      evaluateExpression({ kind: "shownValue", componentId: l("die") }, { state }),
    ).toThrow(/safe integer/);
  });

  it("rolls faces and other states deterministically and replays the full event stream", () => {
    const initial = started();
    const move = moveFor(initial.state, "roll-die");
    const first = apply(initial.state, move);
    const second = apply(initial.state, move);
    expect(second).toEqual(first);
    expect(component(initial.state, "die").state).toBeNull();
    const rolled = onlyEvent(first.events, "component.rolled");
    expect(rolled.payload.componentId).toBe("die");
    expect(rolled.payload.previous).toBeNull();
    expect(faceIds).toContain(rolled.payload.state);
    expect(rolled.payload.value).toBe(faceIds.indexOf(rolled.payload.state as string) + 1);

    const fullEvents = [...initial.events, ...first.events];
    const replayed = replayGame(
      initial.project,
      "layout",
      initial.seats,
      42,
      [move],
      fullEvents,
    );
    expect(replayed.state).toEqual(first.state);
    expect(replayed.events).toEqual(fullEvents);

    const token = applyAction(initial.state, "roll-token");
    expect(["up", "down"]).toContain(component(token.state, "token").state);
    expect(onlyEvent(token.events, "component.rolled").payload.value).toBeNull();
  });

  it("uses an even seeded chance and emits rolls when the same face repeats", () => {
    let state = started().state;
    let previous = component(state, "die").state;
    const counts = new Map<string, number>(faceIds.map((id) => [id, 0]));
    let repeated = 0;
    for (let index = 0; index < 6000; index += 1) {
      const result = roll(state, "die", null, cause);
      const event = result.event;
      if (event === null) throw new Error("A roll must emit an event.");
      const face = event.payload.state;
      if (typeof face !== "string") throw new Error("A roll must select a face ID.");
      counts.set(face, (counts.get(face) ?? 0) + 1);
      const next = component(result.state, "die").state;
      if (next === previous) {
        repeated += 1;
        expect(event.payload.previous).toBe(previous);
      }
      state = result.state;
      previous = next;
    }
    for (const id of faceIds) {
      const share = (counts.get(id) ?? 0) / 6000;
      expect(share).toBeGreaterThanOrEqual(0.14);
      expect(share).toBeLessThanOrEqual(0.19);
    }
    expect(repeated).toBeGreaterThan(0);
  });

  it("validates literal states against all possible pieces and accepts shownValue", () => {
    const valid = makeProject();
    valid.derivedValues.push({
      id: "shown",
      name: "Shown",
      sourceId: source,
      formula: { kind: "shownValue", componentId: l("die") },
    });
    expect(() => validateRuleDefinitions(valid, makeSeats())).not.toThrow();

    const invalid = makeProject();
    const template = invalid.effectTemplates.find(
      (candidate) => candidate.id === "set-die-effect",
    )!;
    template.compiled = {
      kind: "setState",
      componentId: l("die"),
      state: l("up"),
    };
    expect(() => validateRuleDefinitions(invalid, makeSeats()))
      .toThrow(/does not exist on any possible piece/);

    const dynamic = makeProject();
    const dynamicTemplate = dynamic.effectTemplates.find(
      (candidate) => candidate.id === "set-die-effect",
    )!;
    dynamicTemplate.compiled = {
      kind: "setState",
      componentId: { kind: "sourceComponent" },
      state: l("not-declared"),
    };
    expect(() => validateRuleDefinitions(dynamic, makeSeats())).not.toThrow();

    const shared = makeProject();
    shared.layouts[0]!.components.push(piece("shared", "die-def", "public", null));
    shared.layouts.push({
      ...shared.layouts[0]!,
      id: "other",
      components: [piece("shared", "token-def", "public", "up")],
    });
    const sharedTemplate = shared.effectTemplates.find(
      (candidate) => candidate.id === "set-die-effect",
    )!;
    sharedTemplate.compiled = {
      kind: "setState",
      componentId: l("shared"),
      state: l("up"),
    };
    expect(() => validateRuleDefinitions(shared, makeSeats())).not.toThrow();
  });

  it("opens after triggers for both new emitted events", () => {
    const initial = mutableState(started().state);
    const reaction = (
      id: string,
      eventType: string,
      nextState: string,
    ): EffectTemplateDefinition => ({
      id,
      name: id,
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: {
        kind: "setState",
        componentId: l("token"),
        state: l(nextState),
      },
      sourceId: source,
      trigger: {
        eventType,
        timing: "after",
        optional: false,
        order: 0,
        condition: {
          kind: "eq",
          args: [
            { kind: "eventPayload", path: ["componentId"] },
            l("die"),
          ],
        },
      },
    });
    initial.project.effectTemplates.push(
      reaction("roll-reaction", "component.rolled", "up"),
      reaction("state-reaction", "component.stateChanged", "down"),
    );

    const rolled = applyAction(initial, "roll-die");
    expect(component(rolled.state, "token").state).toBe("up");
    expect(rolled.events.some((event) =>
      event.type === "effect.resolved" && event.payload.templateId === "roll-reaction"
    )).toBe(true);

    const set = applyAction(rolled.state, "set-die");
    expect(component(set.state, "token").state).toBe("down");
    expect(set.events.some((event) =>
      event.type === "effect.resolved" && event.payload.templateId === "state-reaction"
    )).toBe(true);
  });

  it("redacts state and roll events unless the viewer can see the piece zone", () => {
    const initial = started().state;
    const publicRoll = applyAction(initial, "roll-die");
    for (const seat of ["s1", "s2"]) {
      const events = redactEventsFor(publicRoll.events, publicRoll.state, seat);
      expect(onlyEvent(events, "component.rolled").payload.componentId).toBe("die");
    }

    const hiddenRoll = applyAction(initial, "roll-hidden");
    expect(onlyEvent(hiddenRoll.events, "component.rolled").visibility)
      .toBe("hidden-from-all");
    for (const seat of ["s1", "s2"]) {
      const events = redactEventsFor(hiddenRoll.events, hiddenRoll.state, seat);
      expect(events.some((event) => event.type === "component.rolled")).toBe(false);
    }

    const privateRoll = applyAction(initial, "roll-private");
    const authoritative = onlyEvent(privateRoll.events, "component.rolled");
    expect(authoritative.visibility).toBe("owner-only");
    expect(authoritative.viewers).toEqual(["s1"]);
    const ownerEvents = redactEventsFor(privateRoll.events, privateRoll.state, "s1");
    expect(onlyEvent(ownerEvents, "component.rolled").payload.componentId)
      .toBe("private-die");
    const otherEvents = redactEventsFor(privateRoll.events, privateRoll.state, "s2");
    expect(otherEvents.some((event) => event.type === "component.rolled")).toBe(false);

    const hiddenSet = applyAction(initial, "set-hidden");
    for (const seat of ["s1", "s2"]) {
      const events = redactEventsFor(hiddenSet.events, hiddenSet.state, seat);
      expect(events.some((event) => event.type === "component.stateChanged")).toBe(false);
    }
  });
});
