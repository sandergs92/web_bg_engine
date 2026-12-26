import { describe, expect, it } from "vitest";

import { apply, initializeGame, replayGame } from "../src/index.js";
import type {
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  GameState,
  JsonValue,
  PhaseDefinition,
  Project,
  Seat,
  ZoneDefinition,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function zone(id: string, type: ZoneDefinition["type"], perSeat = false): ZoneDefinition {
  return {
    id, name: id, type, shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    host: { kind: "table" }, perSeat, roleGranted: null, visibility: "public",
    owner: null, adjacency: [],
  };
}

function seat(id: string): Seat {
  return { id, kind: "human", displayName: id, attributes: [] };
}

function seats(count: number): Seat[] {
  return Array.from({ length: count }, (_, index) => seat(`s${index + 1}`));
}

function template(
  id: string, compiled: EffectNode, parameters: Record<string, JsonValue> = {},
): EffectTemplateDefinition {
  return {
    id, name: id, textPattern: "", parameters, workspace: {}, compiled, sourceId: "source",
  };
}

function phase(
  id: string, kind: PhaseDefinition["kind"], parentId: string | null, nextPhaseId: string | null,
): PhaseDefinition {
  return {
    id, name: id, kind, parentId, nextPhaseId, active: null, legalMoveIds: [],
    endCondition: l(false), sourceId: "source",
  };
}

function makeProject(): Project {
  const cards = ["c1", "c2", "c3", "c4"].map((id, position) => ({
    id, definitionId: "card", zoneId: "deck", position, cell: null, state: null,
    owner: null, attributes: [], childZoneIds: [],
  }));
  return {
    id: "project", name: "Project", description: "",
    table: { width: 10, height: 10, snapGrid: null },
    rulebook: {
      markdown: "", version: "1",
      sources: [{ id: "source", title: "Source", version: "1", kind: "rulebook" }],
    },
    componentDefinitions: [{
      id: "card", type: "token", size: { width: 1, height: 1 }, quantity: null,
      states: [], attributes: [], icons: [], traits: [], keywords: [], clauses: [],
    }],
    zoneDefinitions: [zone("deck-def", "stack"), zone("hand-def", "pool", true)],
    layouts: [{
      id: "layout", name: "Layout",
      zones: [
        { id: "deck", definitionId: "deck-def", seatId: null, componentIds: cards.map((card) => card.id) },
        { id: "hand", definitionId: "hand-def", seatId: null, componentIds: [] },
      ],
      components: cards, setupScript: [],
    }],
    attributes: [
      { id: "amount", name: "Amount", type: "number", defaultValue: 0 },
      { id: "label", name: "Label", type: "string", defaultValue: "" },
      { id: "first", name: "First", type: "string", defaultValue: "" },
      { id: "second", name: "Second", type: "string", defaultValue: "" },
    ],
    derivedValues: [], coreActions: [], standingRules: [], phases: [],
    effectTemplates: [], vocabulary: [],
  };
}

function value(state: GameState, id: string): JsonValue {
  return state.attributes.find((attribute) => attribute.definitionId === id)?.value ?? null;
}

function dealTemplate(): EffectTemplateDefinition {
  return template("deal", {
    kind: "sequence", nodes: [
      { kind: "shuffle", zoneId: l("deck") },
      {
        kind: "repeat", times: { kind: "count", of: { kind: "seats" } },
        do: {
          kind: "moveComponent",
          componentId: { kind: "at", of: { kind: "components", zoneId: l("deck") }, index: l(0) },
          toZoneId: {
            kind: "perSeatZone", zoneId: l("hand"),
            seatId: { kind: "at", of: { kind: "seats" }, index: { kind: "item" } },
          },
          position: null, cell: null,
        },
      },
    ],
  });
}

function withSetup(project: Project, ...templates: EffectTemplateDefinition[]): Project {
  const result = clone(project);
  result.effectTemplates = templates;
  result.layouts[0]!.setupScript = templates.map((entry, index) => ({
    id: `step-${index}`, effectTemplateId: entry.id, parameters: {},
  }));
  return result;
}

function prompt(seatId: string, attributeId: string, choice: string): EffectNode {
  return {
    kind: "prompt", seatId: l(seatId), prompt: `Choose for ${seatId}`, required: true,
    options: [{ type: "custom.choose", payload: { value: l(choice) } }],
    then: {
      kind: "setAttribute", holder: { kind: "game" }, attributeId,
      value: { kind: "answer", path: ["value"] },
    },
  };
}

describe("game setup", () => {
  it.each([1, 2, 3, 4])("shuffles and deals one card per seat for %i seats", (count) => {
    const project = withSetup(makeProject(), dealTemplate());
    const result = initializeGame(project, "layout", seats(count), 7);
    expect(result.state.pendingDecision).toBeNull();
    expect(result.state.sequence.nextMoveSequence).toBe(1);
    for (let index = 0; index < count; index += 1) {
      expect(result.state.zones.find((entry) => entry.id === `hand::s${index + 1}`)?.componentIds).toHaveLength(1);
    }
    expect(result.state.zones.find((entry) => entry.id === "deck")?.componentIds).toHaveLength(4 - count);
    const setupEvents = result.events.filter((event) => event.type === "zone.shuffled" || event.type === "component.moved");
    expect(setupEvents.length).toBeGreaterThan(0);
    for (const event of setupEvents) {
      expect(event.cause.rule).toEqual({ kind: "setupStep", id: "step-0" });
      expect(event.cause.effectId).toBe("deal");
    }
  });

  it("uses step parameters over template defaults", () => {
    const project = makeProject();
    const entry = template("parameters", {
      kind: "sequence", nodes: [
        { kind: "setAttribute", holder: { kind: "game" }, attributeId: "amount", value: { kind: "parameter", name: "amount" } },
        { kind: "setAttribute", holder: { kind: "game" }, attributeId: "label", value: { kind: "parameter", name: "label" } },
      ],
    }, { amount: 1, label: "default" });
    project.effectTemplates = [entry];
    project.layouts[0]!.setupScript = [{ id: "parameters-step", effectTemplateId: entry.id, parameters: { amount: 4 } }];
    const result = initializeGame(project, "layout", seats(1), 1);
    expect(value(result.state, "amount")).toBe(4);
    expect(value(result.state, "label")).toBe("default");
  });

  it("suspends for two seats and replays their answers", () => {
    const project = makeProject();
    const entry = template("choices", {
      kind: "sequence", nodes: [prompt("s1", "first", "one"), prompt("s2", "second", "two")],
    });
    project.effectTemplates = [entry];
    project.layouts[0]!.setupScript = [{ id: "choices-step", effectTemplateId: entry.id, parameters: {} }];
    const first = initializeGame(project, "layout", seats(2), 3);
    expect(first.state.pendingDecision?.seatId).toBe("s1");
    expect(first.state.pendingDecision?.continuation?.stage).toBe("setup");
    expect(first.events.map((event) => event.type)).toEqual(["game.initialized", "decision.prompted"]);

    const answer1 = first.state.pendingDecision!.options[0]!;
    const second = apply(first.state, answer1);
    expect(second.state.pendingDecision?.seatId).toBe("s2");
    expect(second.state.sequence.nextMoveSequence).toBe(2);
    const answer2 = second.state.pendingDecision!.options[0]!;
    const finished = apply(second.state, answer2);
    expect(finished.state.pendingDecision).toBeNull();
    expect(value(finished.state, "first")).toBe("one");
    expect(value(finished.state, "second")).toBe("two");
    expect(finished.state.sequence.nextMoveSequence).toBe(3);

    const events = [...first.events, ...second.events, ...finished.events];
    const replayed = replayGame(project, "layout", seats(2), 3, [answer1, answer2], events);
    expect(replayed).toEqual({ state: finished.state, events });
  });

  it("treats a required decline as a rejected setup answer", () => {
    const project = makeProject();
    const entry = template("required", prompt("s1", "first", "one"));
    project.effectTemplates = [entry];
    project.layouts[0]!.setupScript = [{ id: "required-step", effectTemplateId: entry.id, parameters: {} }];
    const initial = initializeGame(project, "layout", seats(1), 3);
    const declined = apply(initial.state, { id: "decline", type: "decision.decline", actor: "s1", payload: {} });
    expect(declined.events).toHaveLength(1);
    expect(declined.events[0]?.type).toBe("move.rejected");
    expect(declined.state.pendingDecision?.seatId).toBe("s1");
    const answer = declined.state.pendingDecision!.options[0]!;
    const finished = apply(declined.state, answer);
    expect(finished.state.pendingDecision).toBeNull();
    expect(value(finished.state, "first")).toBe("one");
  });

  it("checks seatRange and reports the count and both bounds", () => {
    const project = makeProject();
    project.seatRange = { minimum: 1, maximum: 4 };
    expect(() => initializeGame(project, "layout", seats(0), 1)).toThrow(/Seat count 0.*seatRange.*minimum 1.*maximum 4/);
    expect(() => initializeGame(project, "layout", seats(5), 1)).toThrow(/Seat count 5.*seatRange.*minimum 1.*maximum 4/);
    expect(initializeGame(project, "layout", seats(4), 1).state.seats).toHaveLength(4);
  });

  it("adds missing seat attributes and validates supplied values", () => {
    const project = makeProject();
    project.seatAttributes = [
      { id: "rank", name: "Rank", type: "number", defaultValue: 2 },
      { id: "name", name: "Name", type: "string", defaultValue: "anonymous" },
    ];
    const supplied = seats(1);
    supplied[0]!.attributes.push({
      id: "rank-instance", definitionId: "rank", name: "Rank", type: "number", value: 9,
    });
    const result = initializeGame(project, "layout", supplied, 1);
    expect(result.state.seats[0]!.attributes).toEqual([
      expect.objectContaining({ id: "rank-instance", definitionId: "rank", value: 9 }),
      expect.objectContaining({ id: "name", definitionId: "name", value: "anonymous" }),
    ]);
    const invalid = clone(project);
    const invalidSeats = seats(1);
    invalidSeats[0]!.attributes.push({
      id: "rank", definitionId: "rank", name: "Rank", type: "string", value: "nine",
    });
    expect(() => initializeGame(invalid, "layout", invalidSeats, 1)).toThrow(/wrong type|must be a safe integer/);
  });

  it("enters the root and first child, keeps turn 1, and throws setup errors", () => {
    const project = makeProject();
    project.phases = [
      phase("root", "round", null, "end"),
      phase("turn", "turn", "root", "end"),
      phase("end", "end", "root", null),
    ];
    project.scoring = { sourceId: "source", score: l(0), endReason: "done" };
    const result = initializeGame(project, "layout", seats(1), 1);
    expect(result.state.phasePointer).toBe("turn");
    expect(result.state.turn).toBe(1);
    expect(result.state.status).toBe("playing");
    expect(result.events.filter((event) => event.type === "phase.entered").map((event) => event.payload.phaseId)).toEqual(["root", "turn"]);
    expect(result.state.sequence.nextMoveSequence).toBe(1);

    const broken = withSetup(makeProject(), template("broken", {
      kind: "if", condition: l(1), then: { kind: "noop" },
    }));
    expect(() => initializeGame(broken, "layout", seats(1), 1)).toThrow(/if condition must be boolean/);
  });

  it("returns an ended game when a setup step ends it", () => {
    const project = withSetup(makeProject(), template("finish", {
      kind: "endGame", reason: "setup-complete",
    }));
    const result = initializeGame(project, "layout", seats(1), 1);
    expect(result.state.status).toBe("ended");
    expect(result.state.endReason).toBe("setup-complete");
    expect(result.events.map((event) => event.type)).toEqual(["game.initialized", "game.ended"]);
    expect(result.state.sequence.nextMoveSequence).toBe(1);
  });

  it("is seed deterministic and changes the deal with another seed", () => {
    const project = withSetup(makeProject(), dealTemplate());
    const first = initializeGame(project, "layout", seats(4), 7);
    const same = initializeGame(project, "layout", seats(4), 7);
    const other = initializeGame(project, "layout", seats(4), 8);
    expect(first).toEqual(same);
    expect(first.state.zones).not.toEqual(other.state.zones);
  });
});
