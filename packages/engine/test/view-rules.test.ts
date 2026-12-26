import { describe, expect, it } from "vitest";

import { viewFor } from "../src/index.js";
import type {
  Expression,
  GameState,
  JsonValue,
  ModifierInstance,
  Move,
} from "../src/types.js";
import { expressionState } from "./expressionFixtures.js";

const l = (value: JsonValue): Expression => ({ kind: "literal", value });
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const none = { moveId: null, clauseId: null, effectId: null, parentSequence: null };

function modifier(
  id: string,
  sourceId: string,
  scope: ModifierInstance["scope"] = { kind: "all" },
  reads: Pick<ModifierInstance, "readZoneIds" | "readAudiences"> = {},
): ModifierInstance {
  return {
    id,
    sourceId,
    ruleId: "rule",
    scope,
    duration: { kind: "events", count: 10 },
    value: true,
    ...reads,
  };
}

function fixture(): GameState {
  const state = copy(expressionState());
  state.zones.find((zone) => zone.id === "hand::s1")!.componentIds = ["s1-card"];
  state.zones.find((zone) => zone.id === "hand::s2")!.componentIds = ["s2-card"];
  for (const [id, zoneId] of [["s1-card", "hand::s1"], ["s2-card", "hand::s2"]] as const) {
    const component = copy(state.components[0]!);
    component.id = id;
    component.zoneId = zoneId;
    state.components.push(component);
  }
  const hiddenDefinition = copy(state.project.zoneDefinitions[0]!);
  hiddenDefinition.id = "hidden-def";
  hiddenDefinition.visibility = "hidden-from-all";
  state.project.zoneDefinitions.push(hiddenDefinition);
  state.zones.push({
    id: "deck", definitionId: "hidden-def", seatId: null, componentIds: ["deck-card"],
  });
  const deckCard = copy(state.components[0]!);
  deckCard.id = "deck-card";
  deckCard.zoneId = "deck";
  deckCard.attributes[0]!.value = "deck-secret";
  state.components.push(deckCard);
  state.modifiers = [];
  state.pendingDecision = null;
  state.openWindows = [];
  return state;
}

function answer(): Move {
  return {
    id: "answer",
    type: "attribute.set",
    actor: "s1",
    payload: { holder: { kind: "game" }, attributeId: "game-round", value: 3 },
  };
}

describe("view rules, decisions and modifiers", () => {
  it("strips continuation records and queued effects for every viewer", () => {
    for (let seed = 1; seed <= 5; seed += 1) {
      const state = fixture();
      state.generator = { algorithm: "mulberry32", seed, state: seed };
      const originalState = copy(state);
      state.pendingDecision = {
        id: "prompt", kind: "prompt", seatId: "s1", moveId: null, cause: none,
        options: [], prompt: "Choose", continuation: {
          stage: "move", originalState, move: null, entries: [], emittedCount: 0,
        },
      };
      state.modifiers = [modifier("hidden-modifier", "deck-card", { kind: "all" }, {
        readZoneIds: ["deck"],
      })];
      state.openWindows = [{
        id: "window", name: "when", timing: "when", eventSequence: 1,
        cause: { ...none, componentId: "deck-card" },
        queuedEffects: [{
          id: "queued-effect", clauseId: null, effectTemplateId: "effect",
          optional: false, parameters: { componentId: "deck-card" },
        }],
      }];
      const before = copy(state);
      const prompted = viewFor(state, "s1");
      const other = viewFor(state, "s2");

      expect(prompted.waitingFor).toBe("s1");
      expect(other.waitingFor).toBe("s1");
      expect(prompted.pendingDecision).not.toHaveProperty("continuation");
      expect(other.pendingDecision).toBeNull();
      expect(prompted.openWindows[0]).not.toHaveProperty("queuedEffects");
      for (const view of [prompted, other]) {
        const serialized = JSON.stringify(view);
        expect(serialized).not.toContain("continuation");
        expect(serialized).not.toContain("originalState");
        expect(serialized).not.toContain("queuedEffects");
        expect(serialized).not.toContain("deck-card");
        expect(serialized).not.toContain("deck-secret");
      }
      expect(state).toEqual(before);
    }
  });

  it("shows a prompt's options in full to the asked seat only", () => {
    const state = fixture();
    state.project.phases = [];
    state.phasePointer = null;
    const look: Move = { id: "look", type: "card.pick", actor: "s1", payload: { componentId: "deck-card" } };
    state.pendingDecision = {
      id: "prompt", kind: "prompt", seatId: "s1", moveId: null, cause: none,
      options: [look], prompt: "Pick one of these cards",
    };
    expect(viewFor(state, "s1").pendingDecision?.options).toEqual([look]);
    expect(JSON.stringify(viewFor(state, "s2"))).not.toContain("deck-card");
  });

  it("shows only the prompted seat's legal moves and the active seat's actions", () => {
    const promptedState = fixture();
    promptedState.project.phases = [];
    promptedState.phasePointer = null;
    promptedState.pendingDecision = {
      id: "prompt", kind: "prompt", seatId: "s1", moveId: null, cause: none,
      options: [answer()], prompt: "Choose",
    };
    expect(viewFor(promptedState, "s1").legalMoves?.map((move) => move.id)).toEqual(["answer"]);
    expect(viewFor(promptedState, "s2").legalMoves).toEqual([]);

    const activeState = fixture();
    activeState.project.phases[0]!.active = l("s1");
    activeState.project.phases[0]!.legalMoveIds = ["act"];
    activeState.project.coreActions = [{
      id: "act", name: "act", condition: l(true), cost: l(0), sourceId: "source",
      moves: [{
        type: "attribute.set",
        payload: {
          holder: l({ kind: "game" }), attributeId: l("game-round"), value: l(4),
        },
      }, {
        type: "attribute.set",
        payload: {
          holder: l({ kind: "component", componentId: "s2-card" }),
          attributeId: l("data"), value: l(9),
        },
      }],
      budgetExempt: false,
    }];
    const activeView = viewFor(activeState, "s1");
    expect(activeView.legalMoves?.map((move) => move.id)).toEqual(["act:0"]);
    expect(JSON.stringify(activeView)).not.toContain("s2-card");
    expect(viewFor(activeState, "s2").legalMoves).toEqual([]);
  });

  it("checks modifier source, scope, zone reads and event audiences", () => {
    const state = fixture();
    state.modifiers = [
      modifier("public", "card", { kind: "all" }, { readZoneIds: ["zone"] }),
      modifier("other-hand", "s2-card", { kind: "all" }, { readZoneIds: ["hand::s2"] }),
      modifier("hidden-source", "deck-card", { kind: "all" }, { readZoneIds: ["deck"] }),
      modifier("hidden-target", "card", { kind: "component", componentId: "deck-card" }),
      modifier("hidden-zone", "card", { kind: "zone", zoneId: "deck" }),
      modifier("hidden-read", "card", { kind: "all" }, { readZoneIds: ["hand::s2"] }),
      modifier("owner-event", "card", { kind: "all" }, {
        readZoneIds: ["zone"],
        readAudiences: [{ visibility: "owner-only", viewers: ["s2"] }],
      }),
      modifier("hidden-event", "card", { kind: "all" }, {
        readAudiences: [{ visibility: "hidden-from-all", viewers: [] }],
      }),
    ];

    expect(viewFor(state, "s1").modifiers.map((item) => item.id)).toEqual(["public"]);
    expect(viewFor(state, "s2").modifiers.map((item) => item.id)).toEqual([
      "public", "other-hand", "hidden-read", "owner-event",
    ]);

    const ambiguous = fixture();
    ambiguous.zones.find((zone) => zone.id === "hand::s2")!.componentIds.push("card");
    ambiguous.modifiers = [modifier("ambiguous", "card", { kind: "all" }, {
      readZoneIds: ["zone"],
    })];
    const other = viewFor(ambiguous, "s2");
    expect(other.modifiers).toEqual([]);
    expect(JSON.stringify(other)).not.toContain("\"card\"");
  });
});
