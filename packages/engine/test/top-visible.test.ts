import { afterEach, describe, expect, it } from "vitest";

import {
  CollectedReads,
  apply,
  evaluateExpression,
  legalMoves,
  possibleMoves,
  redactEventsFor,
  replayMoves,
  validatePresentation,
  validateRuleDefinitions,
  viewFor,
} from "../src/index.js";
import { DerivedMemo, derivedMemoKey } from "../src/derived-memo.js";
import { readsUseTopVisible, unionAudiences } from "../src/read-tracker.js";
import type { ReadTracker } from "../src/read-tracker.js";
import { markProjectDefinitionsStable } from "../src/project-definitions.js";
import { openWindow } from "../src/windows.js";
import { setComponentIndexEnabled } from "../src/component-index.js";
import { setDerivedMemoEnabled } from "../src/derived-memo.js";
import { runEffect } from "../src/effects.js";
import type { EffectScope } from "../src/effects.js";
import { startModifier } from "../src/modifiers.js";
import { createRun } from "../src/runtime.js";
import { updateScores } from "../src/scoring.js";
import { executeRun } from "../src/transaction.js";
import type { RunBody } from "../src/transaction.js";
import { expressionState } from "./expressionFixtures.js";
import type {
  ComponentInstance,
  EffectNode,
  Expression,
  GameEvent,
  GameState,
  JsonValue,
  ModifierTemplate,
  Move,
  ZoneDefinition,
} from "../src/types.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const none = { moveId: null, clauseId: null, effectId: null, parentSequence: null };

function piece(id: string, zoneId: string, position: number, points: number): ComponentInstance {
  return {
    id,
    definitionId: "piece",
    zoneId,
    position,
    cell: null,
    state: null,
    owner: null,
    attributes: [
      { id: `${id}-data`, definitionId: "data", name: "Data", type: "json", value: id },
      { id: `${id}-points`, definitionId: "points", name: "Points", type: "number", value: points },
    ],
    childZoneIds: [],
  };
}

function zoneDefinition(
  id: string,
  visibility: ZoneDefinition["visibility"],
  topVisible = false,
): ZoneDefinition {
  return {
    id,
    name: id,
    type: "stack",
    visibility,
    perSeat: false,
    owner: visibility === "owner-only" ? "s1" : null,
    topVisible,
    shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    host: { kind: "table" },
    roleGranted: null,
    adjacency: [],
  };
}

function fixture(): GameState {
  const state = copy(expressionState());
  state.seats.push({ id: "s3", kind: "human", displayName: "Third", attributes: [] });
  const definition = state.project.componentDefinitions[0]!;
  definition.states = [
    { id: "front", name: "Front", side: "front" },
    { id: "back", name: "Back", side: "back" },
  ];
  definition.attributes.push({
    id: "points", name: "Points", type: "number", defaultValue: 0,
  });
  state.project.zoneDefinitions.push(
    zoneDefinition("pile-def", "owner-only", true),
    zoneDefinition("secret-def", "hidden-from-all", true),
    zoneDefinition("public-def", "public"),
    zoneDefinition("hidden-target-def", "hidden-from-all"),
  );
  state.zones = state.zones.filter((zone) => zone.id.startsWith("hand::"));
  state.zones.push(
    { id: "pile", definitionId: "pile-def", seatId: null, componentIds: ["lower", "top"] },
    { id: "secret", definitionId: "secret-def", seatId: null, componentIds: ["secret-lower", "secret-top"] },
    { id: "public", definitionId: "public-def", seatId: null, componentIds: [] },
    { id: "hidden-target", definitionId: "hidden-target-def", seatId: null, componentIds: [] },
  );
  state.components = [
    piece("lower", "pile", 0, 1),
    piece("top", "pile", 1, 2),
    piece("secret-lower", "secret", 0, 3),
    piece("secret-top", "secret", 1, 4),
  ];
  state.project.coreActions = [];
  state.project.derivedValues = [];
  state.project.effectTemplates = [];
  state.project.phases = [];
  delete state.project.scoring;
  state.phasePointer = null;
  state.pendingDecision = null;
  state.openWindows = [];
  state.modifiers = [];
  state.turnEvents = [];
  state.scores = {};
  state.ranking = [];
  state.ranks = {};
  state.results = {};
  state.status = "playing";
  return state;
}

function derived(id: string, formula: Expression) {
  return { id, name: id, sourceId: "source", formula };
}

function atPile(index: number): Expression {
  return {
    kind: "at",
    of: { kind: "components", zoneId: l("pile") },
    index: l(index),
  };
}

function componentAttribute(id: string, attributeId = "points"): Expression {
  return {
    kind: "attribute",
    holder: { kind: "component", componentId: l(id) },
    attributeId,
  };
}

function score(state: GameState) {
  const run = createRun("settle", state, null, []);
  updateScores(run);
  return run;
}

function endGame(state: GameState) {
  const run = createRun("move", state, null, []);
  try {
    runEffect(run, { kind: "endGame", reason: "done" }, modifierScope());
  } catch {
    // GameOver is the expected way finishGame leaves the effect run.
  }
  return run;
}

function modifierTemplate(sourceId: string): ModifierTemplate {
  return {
    id: "modified-template",
    sourceId: l(sourceId),
    ruleId: "modified",
    ruleSourceId: "source",
    scope: { kind: "all" },
    duration: { kind: "events", count: 100 },
    value: l(7),
  };
}

function modifierScope(): EffectScope {
  return { sourceComponentId: null, event: null, parameters: {}, cause: none };
}

afterEach(() => {
  setDerivedMemoEnabled(true);
  setComponentIndexEnabled(true);
});

describe("topVisible player views", () => {
  it("shows only the face-up top to other seats and keeps lower counts public", () => {
    const state = fixture();
    const owner = viewFor(state, "s1");
    const other = viewFor(state, "s2");
    const nobody = viewFor(state, "s3");
    expect(owner.zones.find((zone) => zone.id === "pile")?.componentIds).toEqual(["lower", "top"]);
    for (const view of [other, nobody]) {
      expect(view.zones.find((zone) => zone.id === "pile")?.componentIds).toEqual(["top"]);
      expect(view.components.filter((component) => component.zoneId === "pile").map((component) => component.id))
        .toEqual(["top"]);
      expect(view.hiddenZones?.find((zone) => zone.zoneId === "pile")?.count).toBe(1);
      expect(view.zones.find((zone) => zone.id === "secret")?.componentIds).toEqual(["secret-top"]);
      expect(view.hiddenZones?.find((zone) => zone.zoneId === "secret")?.count).toBe(1);
    }
    expect(owner.hiddenZones?.find((zone) => zone.zoneId === "pile")).toBeUndefined();
    expect(owner.hiddenZones?.find((zone) => zone.zoneId === "secret")?.count).toBe(1);
  });

  it("does not expose a face-down top to anyone but the zone owner", () => {
    const state = fixture();
    state.components.find((component) => component.id === "top")!.state = "back";
    state.components.find((component) => component.id === "secret-top")!.state = "back";
    expect(viewFor(state, "s1").components.map((component) => component.id))
      .toEqual(expect.arrayContaining(["lower", "top"]));
    expect(viewFor(state, "s1").components.some((component) => component.zoneId === "secret")).toBe(false);
    for (const player of ["s2", "s3"]) {
      const view = viewFor(state, player);
      expect(view.components.some((component) => component.zoneId === "pile")).toBe(false);
      expect(view.components.some((component) => component.zoneId === "secret")).toBe(false);
      expect(view.hiddenZones?.find((zone) => zone.zoneId === "pile")?.count).toBe(2);
      expect(view.hiddenZones?.find((zone) => zone.zoneId === "secret")?.count).toBe(2);
    }
  });
});

describe("topVisible reads and named values", () => {
  it("distinguishes top, lower, whole-zone and count reads, including memo replay", () => {
    const state = fixture();
    state.project.derivedValues = [
      derived("top", atPile(-1)),
      derived("lower", atPile(0)),
      derived("whole", { kind: "components", zoneId: l("pile") }),
      derived("count", { kind: "zoneCount", zoneId: l("pile") }),
      derived("nested", { kind: "derived", derivedValueId: "top" }),
      derived("topState", { kind: "componentState", componentId: l("top") }),
      derived("lowerState", { kind: "componentState", componentId: l("lower") }),
      derived("secretTop", {
        kind: "at",
        of: { kind: "components", zoneId: l("secret") },
        index: l(-1),
      }),
      derived("secretLower", {
        kind: "at",
        of: { kind: "components", zoneId: l("secret") },
        index: l(0),
      }),
      derived("secretCount", { kind: "zoneCount", zoneId: l("secret") }),
      derived("secretWhole", { kind: "components", zoneId: l("secret") }),
    ];
    const owner = viewFor(state, "s1");
    const other = viewFor(state, "s2");
    const nobody = viewFor(state, "s3");
    expect(owner.derivedValues).toMatchObject({
      top: "top", lower: "lower", whole: ["lower", "top"], count: 2,
      nested: "top", topState: null, lowerState: null,
      secretTop: "secret-top", secretCount: 2,
    });
    expect(owner.derivedValues?.secretLower).toBeUndefined();
    expect(owner.derivedValues?.secretWhole).toBeUndefined();
    for (const view of [other, nobody]) {
      expect(view.derivedValues).toMatchObject({
        top: "top", count: 2, nested: "top", topState: null,
        secretTop: "secret-top", secretCount: 2,
      });
      expect(view.derivedValues?.lower).toBeUndefined();
      expect(view.derivedValues?.whole).toBeUndefined();
      expect(view.derivedValues?.lowerState).toBeUndefined();
      expect(view.derivedValues?.secretLower).toBeUndefined();
      expect(view.derivedValues?.secretWhole).toBeUndefined();
    }

    const memo = new DerivedMemo();
    const firstReads = new CollectedReads();
    expect(evaluateExpression(
      { kind: "derived", derivedValueId: "top" },
      { state, reads: firstReads, derivedMemo: memo },
    )).toBe("top");
    const cachedReads = new CollectedReads();
    expect(evaluateExpression(
      { kind: "derived", derivedValueId: "top" },
      { state, reads: cachedReads, derivedMemo: memo },
    )).toBe("top");
    expect(cachedReads.componentReadList()).toEqual(firstReads.componentReadList());
    expect(memo.get(derivedMemoKey("top", null))?.reads.components).toHaveLength(1);
  });

  it("is identical with the derived memo and component index disabled", () => {
    const state = fixture();
    state.project.derivedValues = [derived("top", atPile(-1)), derived("lower", atPile(0))];
    const expected = [viewFor(state, "s1"), viewFor(state, "s2"), viewFor(state, "s3")];
    setDerivedMemoEnabled(false);
    setComponentIndexEnabled(false);
    expect([viewFor(state, "s1"), viewFor(state, "s2"), viewFor(state, "s3")]).toEqual(expected);
  });
});

describe("topVisible scores and modifiers", () => {
  it("publishes a top-based score but restricts a lower-based score and ranking", () => {
    const topState = fixture();
    topState.project.scoring = {
      sourceId: "source", score: componentAttribute("top"), endReason: "done",
    };
    const topRun = score(topState);
    expect(topRun.events.filter((event) => event.type === "score.changed")
      .every((event) => event.visibility === "public")).toBe(true);
    for (const player of ["s1", "s2", "s3"]) {
      expect(viewFor(topRun.state, player).scores).toEqual({ s2: 2, s1: 2, s3: 2 });
      expect(viewFor(topRun.state, player).ranking).toHaveLength(3);
    }

    const lowerState = fixture();
    lowerState.project.scoring = {
      sourceId: "source", score: componentAttribute("lower"), endReason: "done",
    };
    const lowerRun = score(lowerState);
    expect(lowerRun.events.filter((event) => event.type === "score.changed")
      .map((event) => [event.visibility, event.viewers]))
      .toEqual([["owner-only", ["s1"]], ["owner-only", ["s1"]], ["owner-only", ["s1"]]]);
    expect(viewFor(lowerRun.state, "s1").scores).toEqual({ s2: 1, s1: 1, s3: 1 });
    for (const player of ["s2", "s3"]) {
      expect(viewFor(lowerRun.state, player).scores).toEqual({});
      expect(viewFor(lowerRun.state, player).ranking).toEqual([]);
      expect(viewFor(lowerRun.state, player).ranks).toEqual({});
    }

    const secretState = fixture();
    secretState.project.scoring = {
      sourceId: "source", score: componentAttribute("secret-lower"), endReason: "done",
    };
    const secretRun = score(secretState);
    expect(secretRun.events.filter((event) => event.type === "score.changed")
      .every((event) => event.visibility === "hidden-from-all")).toBe(true);
    for (const player of ["s1", "s2", "s3"]) {
      expect(viewFor(secretRun.state, player).scores).toEqual({});
      expect(viewFor(secretRun.state, player).ranking).toEqual([]);
    }
  });

  it("keeps final outcomes with the same read-based audiences", () => {
    const topState = fixture();
    topState.project.scoring = {
      sourceId: "source", score: componentAttribute("top"), endReason: "done",
    };
    const topRun = endGame(topState);
    expect(topRun.events.find((event) => event.type === "game.ended")?.visibility)
      .toBe("public");
    for (const player of ["s1", "s2", "s3"]) {
      expect(viewFor(topRun.state, player).ranking).toHaveLength(3);
    }

    const lowerState = fixture();
    lowerState.project.scoring = {
      sourceId: "source", score: componentAttribute("lower"), endReason: "done",
    };
    const lowerRun = endGame(lowerState);
    const ended = lowerRun.events.find((event) => event.type === "game.ended")!;
    expect(ended).toMatchObject({ visibility: "owner-only", viewers: ["s1"] });
    expect(viewFor(lowerRun.state, "s1").ranking).toHaveLength(3);
    for (const player of ["s2", "s3"]) {
      expect(viewFor(lowerRun.state, player).scores).toEqual({});
      expect(viewFor(lowerRun.state, player).ranking).toEqual([]);
      expect(viewFor(lowerRun.state, player).results).toEqual({});
      expect(redactEventsFor(lowerRun.events, lowerRun.state, player)
        .some((event) => event.type === "game.ended")).toBe(false);
    }
    expect(redactEventsFor(lowerRun.events, lowerRun.state, "s1")
      .some((event) => event.type === "game.ended")).toBe(true);

    const resultState = fixture();
    resultState.project.componentDefinitions[0]!.states.push({
      id: "win", name: "Win", side: "front",
    });
    resultState.components.find((component) => component.id === "lower")!.state = "win";
    resultState.project.scoring = {
      sourceId: "source",
      score: l(0),
      result: { kind: "componentState", componentId: l("lower") },
      endReason: "done",
    };
    const resultRun = endGame(resultState);
    expect(resultRun.events.find((event) => event.type === "game.ended")?.visibility)
      .toBe("owner-only");
    expect(viewFor(resultRun.state, "s2").results).toEqual({});
    expect(viewFor(resultRun.state, "s1").results).toEqual({ s2: "win", s1: "win", s3: "win" });
  });

  it("keeps modifier values and events with the same top and lower audiences", () => {
    for (const [sourceId, ownerSees, otherSees] of [
      ["top", true, true],
      ["lower", true, false],
      ["secret-lower", false, false],
    ] as const) {
      const state = fixture();
      state.project.derivedValues = [derived("modified", l(0))];
      const run = createRun("move", state, null, []);
      startModifier(run, modifierTemplate(sourceId), modifierScope());
      const started = run.events.find((event) => event.type === "modifier.started")!;
      if (ownerSees) expect(viewFor(run.state, "s1").derivedValues?.modified).toBe(7);
      else expect(viewFor(run.state, "s1").derivedValues?.modified).toBeUndefined();
      if (otherSees) expect(viewFor(run.state, "s2").derivedValues?.modified).toBe(7);
      else expect(viewFor(run.state, "s2").derivedValues?.modified).toBeUndefined();
      if (sourceId === "top") expect(started.visibility).toBe("public");
      if (sourceId === "lower") expect(started).toMatchObject({
        visibility: "owner-only", viewers: ["s1"],
      });
      if (sourceId === "secret-lower") expect(started.visibility).toBe("hidden-from-all");
      expect(run.state.modifiers[0]?.readComponents).toHaveLength(1);
    }
  });
});

describe("topVisible moves and prompts", () => {
  it("offers moves naming the public top but not lower or hidden-from-all pieces", () => {
    const state = fixture();
    state.project.coreActions = [{
      id: "act", name: "Act", condition: l(true), cost: l(0), sourceId: "source",
      budgetExempt: false,
      moves: ["top", "lower", "secret-top", "secret-lower"].map((id) => ({
        type: `custom.${id}`,
        payload: { componentId: l(id) },
      })),
    }];
    expect(possibleMoves(state, "s1").map((move) => move.type)).toEqual([
      "custom.top", "custom.lower", "custom.secret-top",
    ]);
    for (const player of ["s2", "s3"]) {
      expect(possibleMoves(state, player).map((move) => move.type)).toEqual([
        "custom.top", "custom.secret-top",
      ]);
      expect(legalMoves(state, player).map((move) => move.type)).toEqual([
        "custom.top", "custom.secret-top",
      ]);
    }
  });

  it("shows prompt options in full only to the asked seat", () => {
    const state = fixture();
    const node: EffectNode = {
      kind: "prompt",
      seatId: l("s2"),
      prompt: "Choose a card",
      required: true,
      options: [],
      generatedOptions: {
        of: { kind: "components", zoneId: l("pile") },
        move: {
          type: "custom.pick",
          payload: { componentId: { kind: "item" } },
        },
      },
    };
    const body: RunBody = (run) => runEffect(run, node, modifierScope());
    const original: Move = { id: "original", type: "custom", actor: "s1", payload: {} };
    const first = executeRun("move", state, original, [], body);
    expect(first.suspended).toBe(true);
    const pending = first.run.state.pendingDecision!;
    expect(pending.options.map((option) => option.payload.componentId)).toEqual(["lower", "top"]);
    expect(viewFor(first.run.state, "s2").pendingDecision?.options).toEqual(pending.options);
    expect(viewFor(first.run.state, "s1").pendingDecision).toBeNull();
  });
});

function movement(componentId: string, target: string): Move {
  return {
    id: `move-${target}`,
    type: "component.move",
    actor: "s1",
    payload: { componentId, toZoneId: target, position: null, cell: null },
  };
}

function eventOfType(events: ReturnType<typeof apply>["events"], type: string) {
  const matches = events.filter((event) => event.type === type);
  expect(matches).toHaveLength(1);
  return matches[0]!;
}

function fromHolderId(): Expression {
  return { kind: "eventPayload", path: ["fromHolder", "componentId"] };
}

function transferCount(): Expression {
  return {
    kind: "eventCount",
    eventType: "attribute.transferred",
    condition: { kind: "eq", args: [fromHolderId(), l("lower")] },
  };
}

function transferFixture(): { state: GameState; event: GameEvent } {
  const state = fixture();
  const secondDefinition = zoneDefinition("pile-s2-def", "owner-only", true);
  secondDefinition.owner = "s2";
  state.project.zoneDefinitions.push(secondDefinition);
  state.zones.push({
    id: "pile-s2", definitionId: "pile-s2-def", seatId: null,
    componentIds: ["other-lower", "other-top"],
  });
  state.components.push(
    piece("other-lower", "pile-s2", 0, 3),
    piece("other-top", "pile-s2", 1, 4),
  );
  state.components.find((component) => component.id === "lower")!.attributes
    .find((attribute) => attribute.definitionId === "points")!.value = 5;
  // Keep the rule runtime on so the returned state retains its turn events.
  state.project.derivedValues = [derived("runtime", l(0))];
  const result = apply(state, {
    id: "transfer-private", type: "attribute.transfer", actor: "s1",
    payload: {
      fromHolder: { kind: "component", componentId: "lower" },
      fromAttributeId: "lower-points",
      toHolder: { kind: "component", componentId: "other-lower" },
      toAttributeId: "other-lower-points",
      amount: 1,
    },
  });
  const next = copy(result.state);
  return { state: next, event: eventOfType(next.turnEvents ?? [], "attribute.transferred") };
}

describe("topVisible event redaction and replay", () => {
  it("tells everybody about a top piece taken away and shows the uncovered piece", () => {
    const state = fixture();
    const move = movement("top", "hidden-target");
    const result = apply(state, move);
    const authoritative = eventOfType(result.events, "component.moved");
    expect(authoritative.visibility).toBe("public");
    for (const player of ["s1", "s2", "s3"]) {
      const projected = eventOfType(redactEventsFor(result.events, result.state, player), "component.moved");
      expect(projected.payload.componentId).toBe("top");
    }
    for (const player of ["s2", "s3"]) {
      const view = viewFor(result.state, player);
      expect(view.zones.find((zone) => zone.id === "pile")?.componentIds).toEqual(["lower"]);
      expect(view.components.some((component) => component.id === "lower" && component.zoneId === "pile"))
        .toBe(true);
    }
    expect(replayMoves(state, [move], result.events)).toEqual(result);
  });

  it("tells everybody about a piece put on top, but not about a hidden lower piece", () => {
    const state = fixture();
    state.components.push(piece("new-top", "hidden-target", 0, 5));
    state.zones.find((zone) => zone.id === "hidden-target")!.componentIds = ["new-top"];
    const put = apply(state, movement("new-top", "pile"));
    expect(eventOfType(put.events, "component.moved").visibility).toBe("public");
    for (const player of ["s2", "s3"]) {
      const projected = eventOfType(
        redactEventsFor(put.events, put.state, player),
        "component.moved",
      );
      expect(projected.payload.componentId).toBe("new-top");
      expect(viewFor(put.state, player).zones.find((zone) => zone.id === "pile")?.componentIds)
        .toEqual(["new-top"]);
      expect(viewFor(put.state, player).components.filter((component) => component.zoneId === "pile")
        .map((component) => component.id)).toEqual(["new-top"]);
    }

    const lowerState = fixture();
    const lower = apply(lowerState, movement("lower", "hidden-target"));
    const authoritative = eventOfType(lower.events, "component.moved");
    expect(authoritative.visibility).toBe("owner-only");
    expect(authoritative.viewers).toEqual(["s1"]);
    expect(eventOfType(
      redactEventsFor(lower.events, lower.state, "s1"),
      "component.moved",
    ).payload.componentId).toBe("lower");
    for (const player of ["s2", "s3"]) {
      const projected = eventOfType(
        redactEventsFor(lower.events, lower.state, player),
        "component.moved",
      );
      expect(projected.payload.componentId).toBeNull();
      expect(JSON.stringify(projected)).not.toContain("lower");
    }
  });

  it("keeps a hidden-from-all lower piece out of every viewer's event", () => {
    const state = fixture();
    const result = apply(state, movement("secret-lower", "hidden-target"));
    const authoritative = eventOfType(result.events, "component.moved");
    expect(authoritative.visibility).toBe("hidden-from-all");
    for (const player of ["s1", "s2", "s3"]) {
      const projected = eventOfType(
        redactEventsFor(result.events, result.state, player),
        "component.moved",
      );
      expect(projected.payload.componentId).toBeNull();
      expect(projected.cause.componentId).toBeUndefined();
    }
  });

  it("keeps shuffle order to the zone viewer and replays the same stream", () => {
    const state = fixture();
    const move: Move = {
      id: "shuffle-pile", type: "zone.shuffle", actor: "s1", payload: { zoneId: "pile" },
    };
    const result = apply(state, move);
    const authoritative = eventOfType(result.events, "zone.shuffled");
    expect(authoritative.viewers).toEqual(["s1"]);
    const owner = eventOfType(redactEventsFor(result.events, result.state, "s1"), "zone.shuffled");
    expect(owner.payload.order).toHaveLength(2);
    for (const player of ["s2", "s3"]) {
      const projected = eventOfType(
        redactEventsFor(result.events, result.state, player),
        "zone.shuffled",
      );
      expect(projected.payload).toEqual({ zoneId: "pile" });
      expect(JSON.stringify(projected)).not.toContain("lower");
      expect(JSON.stringify(projected)).not.toContain("top");
    }
    const newTop = result.state.zones.find((zone) => zone.id === "pile")!.componentIds.at(-1)!;
    expect(viewFor(result.state, "s2").components.some((component) => component.id === newTop))
      .toBe(true);
    expect(replayMoves(state, [move], result.events)).toEqual(result);
  });

  it("uses the same visibility for attribute and state events and their causes", () => {
    const topState = fixture();
    const top = apply(topState, {
      id: "set-top", type: "attribute.set", actor: "s1",
      payload: {
        holder: { kind: "component", componentId: "top" },
        attributeId: "top-points",
        value: 9,
      },
    });
    expect(eventOfType(top.events, "attribute.changed").visibility).toBe("public");
    expect(eventOfType(
      redactEventsFor(top.events, top.state, "s2"),
      "attribute.changed",
    ).payload.value).toBe(9);

    const lowerState = fixture();
    const lower = apply(lowerState, {
      id: "set-lower", type: "attribute.set", actor: "s1",
      payload: {
        holder: { kind: "component", componentId: "lower" },
        attributeId: "lower-points",
        value: 9,
      },
    });
    expect(eventOfType(lower.events, "attribute.changed")).toMatchObject({
      visibility: "owner-only", viewers: ["s1"],
    });
    expect(redactEventsFor(lower.events, lower.state, "s2")
      .filter((event) => event.type === "attribute.changed")).toEqual([]);
    expect(eventOfType(
      redactEventsFor(lower.events, lower.state, "s1"),
      "attribute.changed",
    ).payload.value).toBe(9);

    const run = createRun("move", fixture(), null, []);
    runEffect(run, {
      kind: "setState", componentId: l("top"), state: l("back"),
    }, modifierScope());
    const changed = eventOfType(run.events, "component.stateChanged");
    expect(changed.visibility).toBe("owner-only");
    expect(changed.cause.componentId).toBeUndefined();
    expect(redactEventsFor(run.events, run.state, "s2")).toEqual([]);
    expect(eventOfType(
      redactEventsFor(run.events, run.state, "s1"),
      "component.stateChanged",
    ).payload.state).toBe("back");
  });
});

describe("C1 definition validation", () => {
  it("accepts an open top only on a non-public stack and allows its other places", () => {
    const state = fixture();
    expect(() => validatePresentation(state.project)).not.toThrow();
    const publicStack = copy(state.project);
    publicStack.zoneDefinitions.find((zone) => zone.id === "pile-def")!.visibility = "public";
    expect(() => validatePresentation(publicStack)).toThrow(/topVisible.*non-public/);
    const pool = copy(state.project);
    pool.zoneDefinitions.find((zone) => zone.id === "pile-def")!.type = "pool";
    expect(() => validatePresentation(pool)).toThrow(/topVisible.*stack/);

    const otherPlaces = copy(state.project);
    const pile = otherPlaces.zoneDefinitions.find((zone) => zone.id === "pile-def")!;
    pile.perSeat = true;
    pile.otherPlaces = [{ x: 0, y: 0, width: 10, height: 10 }];
    expect(() => validatePresentation(otherPlaces)).not.toThrow();
  });

  it("validates the component named by componentEffect", () => {
    const state = fixture();
    const valid = copy(state.project);
    valid.effectTemplates = [{
      id: "run", name: "Run", textPattern: "", sourceId: "source", workspace: {},
      parameters: {}, compiled: { kind: "componentEffect", componentId: l("piece") },
    }];
    expect(() => validateRuleDefinitions(valid, state.seats)).not.toThrow();
    const invalid = copy(valid);
    invalid.effectTemplates[0]!.compiled = {
      kind: "componentEffect", componentId: l("missing"),
    };
    expect(() => validateRuleDefinitions(invalid, state.seats)).toThrow(/Unknown ID/);
  });
});

describe("review regressions", () => {
  it("keeps shared viewers in a union audience", () => {
    const audience = { visibility: "owner-only" as const, viewers: ["s1"] };
    expect(unionAudiences(audience, audience)).toEqual(audience);
    expect(unionAudiences(audience, {
      visibility: "owner-only", viewers: ["s2"],
    })).toEqual({ visibility: "owner-only", viewers: ["s1", "s2"] });
  });

  it("treats valid die faces as front-facing tops and keeps roll events public", () => {
    const state = fixture();
    const definition = state.project.componentDefinitions[0]!;
    definition.type = "die";
    definition.states = [];
    definition.appearance = {
      kind: "die",
      sideCount: 2,
      faces: [
        { id: "face-1", text: "1", icon: null, value: 1 },
        { id: "face-2", text: "2", icon: null, value: 2 },
      ],
    };
    state.components.find((component) => component.id === "top")!.state = "face-1";
    expect(viewFor(state, "s2").components.some((component) => component.id === "top"))
      .toBe(true);
    const run = createRun("move", state, null, []);
    runEffect(run, { kind: "roll", componentId: l("top") }, modifierScope());
    const rolled = run.events.find((event) => event.type === "component.rolled")!;
    expect(rolled.visibility).toBe("public");
    expect(redactEventsFor(run.events, run.state, "s2")
      .find((event) => event.type === "component.rolled")?.payload.componentId).toBe("top");
  });

  it("preserves whole-zone reads for out-of-range at expressions without topVisible", () => {
    const state = fixture();
    state.project.zoneDefinitions.find((zone) => zone.id === "secret-def")!.topVisible = false;
    state.project.derivedValues = [derived("outside", {
      kind: "at",
      of: { kind: "components", zoneId: l("secret") },
      index: l(99),
    })];
    for (const player of ["s1", "s2", "s3"]) {
      expect(viewFor(state, player).derivedValues?.outside).toBeUndefined();
    }
  });
});

describe("event payload component reads", () => {
  it("keeps named values and memo replay restricted by both event pieces", () => {
    const { state } = transferFixture();
    state.project.derivedValues = [derived("transfers", transferCount())];
    expect(viewFor(state, "s2").derivedValues?.transfers).toBeUndefined();

    const memo = new DerivedMemo();
    const firstReads = new CollectedReads();
    const expression: Expression = { kind: "derived", derivedValueId: "transfers" };
    evaluateExpression(expression, { state, reads: firstReads, derivedMemo: memo });
    const cachedReads = new CollectedReads();
    evaluateExpression(expression, { state, reads: cachedReads, derivedMemo: memo });
    expect(firstReads.componentReadList()).toEqual(expect.arrayContaining([
      expect.objectContaining({
        componentId: "lower",
        audience: { visibility: "owner-only", viewers: ["s1"] },
      }),
      expect.objectContaining({
        componentId: "other-lower",
        audience: { visibility: "owner-only", viewers: ["s2"] },
      }),
    ]));
    expect(cachedReads.componentReadList()).toEqual(firstReads.componentReadList());
  });

  it("persists event piece reads in modifiers and hides their values", () => {
    const { state, event } = transferFixture();
    const run = createRun("move", state, null, []);
    startModifier(run, { ...modifierTemplate("top"), value: fromHolderId() }, {
      sourceComponentId: null, event, parameters: {}, cause: none,
    });
    expect(run.state.modifiers[0]?.readComponents).toEqual(expect.arrayContaining([
      expect.objectContaining({ componentId: "lower" }),
      expect.objectContaining({ componentId: "other-lower" }),
    ]));
    run.state.project.derivedValues = [derived("modified", l(0))];
    expect(viewFor(run.state, "s2").derivedValues?.modified).toBeUndefined();
  });

  it("restricts scores that count a transfer by its hidden payload", () => {
    const { state } = transferFixture();
    state.project.derivedValues = [derived("transfers", transferCount())];
    state.project.scoring = {
      sourceId: "source",
      score: { kind: "derived", derivedValueId: "transfers" },
      endReason: "done",
    };
    const run = score(state);
    expect(viewFor(run.state, "s2").scores).toEqual({});
  });

  it("restricts triggered effect order by the event piece audiences", () => {
    const { state, event } = transferFixture();
    const run = createRun("move", state, null, []);
    run.state.project.effectTemplates = [{
      id: "order", name: "Order", textPattern: "", sourceId: "source", workspace: {},
      parameters: {}, compiled: { kind: "noop" },
      trigger: {
        eventType: "attribute.transferred", timing: "after", optional: false,
        order: {
          kind: "if",
          condition: { kind: "eq", args: [fromHolderId(), l("lower")] },
          then: l(1), else: l(0),
        },
      },
    }];
    openWindow(run, "after", {
      type: "attribute.transferred", isPhase: false, isEmitted: true, event, cause: none,
    });
    const queued = run.events.find((candidate) => candidate.type === "effect.queued")!;
    expect(queued.visibility).toBe("hidden-from-all");
    expect(queued.viewers).toEqual([]);
  });
});

describe("topVisible read cache", () => {
  it("does not reuse a tracker's answer across projects", () => {
    const first = fixture();
    const second = fixture();
    for (const zone of second.project.zoneDefinitions) zone.topVisible = false;
    markProjectDefinitionsStable(first.project);
    markProjectDefinitionsStable(second.project);
    const tracker: ReadTracker = { zone() {}, event() {} };
    expect(readsUseTopVisible(first, tracker)).toBe(true);
    expect(readsUseTopVisible(second, tracker)).toBe(false);
  });
});

describe("event-time redaction regressions", () => {
  it("keeps a public top identity but hides a hidden target position and cell", () => {
    const stackState = fixture();
    stackState.components.push(piece("occupant", "hidden-target", 0, 6));
    stackState.zones.find((zone) => zone.id === "hidden-target")!.componentIds = ["occupant"];
    const stackResult = apply(stackState, {
      id: "hide-top-stack", type: "component.move", actor: "s1",
      payload: {
        componentId: "top", toZoneId: "hidden-target", position: 0, cell: null,
      },
    });
    expect(eventOfType(stackResult.events, "component.moved").visibility).toBe("public");
    const stackEvent = eventOfType(
      redactEventsFor(stackResult.events, stackResult.state, "s2"),
      "component.moved",
    );
    expect(stackEvent.payload.componentId).toBe("top");
    expect(stackEvent.payload.position).toBeNull();
    expect(stackEvent.payload.cell).toBeNull();

    const gridState = fixture();
    const gridDefinition = zoneDefinition("hidden-grid-def", "hidden-from-all");
    gridDefinition.type = "grid";
    gridDefinition.grid = { rows: 1, columns: 1, cells: "square" };
    gridState.project.zoneDefinitions.push(gridDefinition);
    gridState.zones.push({
      id: "hidden-grid", definitionId: "hidden-grid-def", seatId: null, componentIds: [],
    });
    const gridResult = apply(gridState, {
      id: "hide-top-grid", type: "component.move", actor: "s1",
      payload: {
        componentId: "top", toZoneId: "hidden-grid", position: null,
        cell: { row: 0, column: 0 },
      },
    });
    const gridEvent = eventOfType(
      redactEventsFor(gridResult.events, gridResult.state, "s2"),
      "component.moved",
    );
    expect(gridEvent.payload.componentId).toBe("top");
    expect(gridEvent.payload.position).toBeNull();
    expect(gridEvent.payload.cell).toBeNull();
  });

  it("does not resurrect a private multi-viewer transfer after later visibility changes", () => {
    const state = fixture();
    const secondDefinition = zoneDefinition("pile-s2-def", "owner-only", true);
    secondDefinition.owner = "s2";
    state.project.zoneDefinitions.push(secondDefinition);
    state.zones.push({
      id: "pile-s2", definitionId: "pile-s2-def", seatId: null,
      componentIds: ["other-lower", "other-top"],
    });
    state.components.push(
      piece("other-lower", "pile-s2", 0, 3),
      piece("other-top", "pile-s2", 1, 4),
    );
    state.components.find((component) => component.id === "lower")!.attributes
      .find((attribute) => attribute.definitionId === "points")!.value = 5;
    const transfer = apply(state, {
      id: "transfer-private", type: "attribute.transfer", actor: "s1",
      payload: {
        fromHolder: { kind: "component", componentId: "lower" },
        fromAttributeId: "lower-points",
        toHolder: { kind: "component", componentId: "other-lower" },
        toAttributeId: "other-lower-points",
        amount: 1,
      },
    });
    const transferred = eventOfType(transfer.events, "attribute.transferred");
    expect(transferred).toMatchObject({
      visibility: "owner-only", viewers: ["s1", "s2"],
      payload: { fromValue: 4, toValue: 4 },
    });
    const uncover = apply(transfer.state, {
      id: "uncover-lower", type: "component.move", actor: "s1",
      payload: {
        componentId: "lower", toZoneId: "pile", position: null, cell: null,
      },
    });
    const events = [...transfer.events, ...uncover.events];
    for (const player of ["s1", "s2"]) {
      expect(redactEventsFor(events, uncover.state, player)
        .filter((event) => event.type === "attribute.transferred")).toEqual([]);
    }
  });
});
