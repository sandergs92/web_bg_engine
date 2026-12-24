import type {
  Attribute,
  ComponentInstance,
  ExpressionContext,
  GameState,
  JsonValue,
  Project,
  Seat,
} from "../src/index.js";

function attribute(
  id: string,
  definitionId: string,
  type: Attribute["type"],
  value: JsonValue,
): Attribute {
  return { id, definitionId, name: definitionId, type, value };
}

function seat(id: string, displayName: string, attributes: Attribute[] = []): Seat {
  return { id, kind: "human", displayName, attributes };
}

function component(
  id: string,
  position: number,
  owner: string | null,
  attributes: Attribute[] = [],
): ComponentInstance {
  return {
    id, definitionId: "piece", zoneId: "zone", position, cell: null,
    state: null, owner, attributes, childZoneIds: [],
  };
}

function project(): Project {
  return {
    id: "project",
    name: "Expression fixture",
    description: "",
    table: { width: 10, height: 10, snapGrid: null },
    rulebook: {
      markdown: "",
      version: "1",
      sources: [{ id: "source", title: "Source", version: "1", kind: "rulebook" }],
    },
    componentDefinitions: [{
      id: "piece", type: "token", size: { width: 1, height: 1 }, quantity: null,
      states: [],
      attributes: [{ id: "data", name: "Data", type: "json", defaultValue: {} }],
      icons: [], traits: [], keywords: [], clauses: [],
    }],
    zoneDefinitions: [
      {
        id: "zone-def", name: "Zone", type: "stack",
        shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 },
        host: { kind: "table" }, perSeat: false, roleGranted: null,
        visibility: "public", owner: null, adjacency: [],
      },
      {
        id: "hand-def", name: "Hand", type: "hand",
        shape: { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 },
        host: { kind: "table" }, perSeat: true, roleGranted: null,
        visibility: "owner-only", owner: null, adjacency: [],
      },
    ],
    layouts: [
      {
        id: "layout", name: "Layout",
        zones: [
          { id: "zone", definitionId: "zone-def", seatId: null, componentIds: ["card", "pawn"] },
          { id: "hand", definitionId: "hand-def", seatId: null, componentIds: [] },
        ],
        components: [], setupScript: [],
      },
    ],
    attributes: [], derivedValues: [], coreActions: [], standingRules: [],
    phases: [{
      id: "phase", name: "Phase", parentId: null, active: null, legalMoveIds: [],
      endCondition: null, sourceId: "source", kind: "end", nextPhaseId: null,
    }],
    effectTemplates: [], vocabulary: [],
    scoring: { sourceId: "source", score: { kind: "literal", value: 0 }, endReason: "done" },
  };
}

export function expressionState(): GameState {
  return {
    project: project(),
    layoutId: "layout",
    seats: [
      seat("s2", "Second", [attribute("seat-name-s2", "name", "string", "Zoë 🌍")]),
      seat("s1", "First"),
    ],
    phasePointer: "phase",
    zones: [
      { id: "zone", definitionId: "zone-def", seatId: null, componentIds: ["card", "pawn"] },
      { id: "hand::s2", definitionId: "hand-def", seatId: "s2", componentIds: [] },
      { id: "hand::s1", definitionId: "hand-def", seatId: "s1", componentIds: [] },
    ],
    components: [
      component("card", 0, "s1", [
        attribute("component-data", "data", "json", { text: "東京", nested: [1, true] }),
      ]),
      component("pawn", 1, null),
    ],
    attributes: [
      attribute("game-round", "round", "number", 2),
      attribute("game-name", "game-name", "string", "Café"),
    ],
    modifiers: [], pendingDecision: null, openWindows: [],
    generator: { algorithm: "mulberry32", seed: 7, state: 7 },
    sequence: { nextEventSequence: 1, nextMoveSequence: 1 },
    turn: 1, turnEvents: [], status: "playing", scores: {}, ranking: [], endReason: null,
  };
}

export function expressionContext(state: GameState = expressionState()): ExpressionContext {
  return { state };
}
