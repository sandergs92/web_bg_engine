// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";

import {
  apply,
  evaluateExpression,
  initializeGame,
  possibleMoves,
} from "../src/index.js";
import type {
  ApplyResult,
  ComponentDefinition,
  ComponentInstance,
  EventCause,
  Expression,
  GameState,
  JsonValue,
  Move,
  Project,
  Seat,
  SetupStep,
  ZoneDefinition,
  ZoneInstance,
} from "../src/index.js";
import { runEffect } from "../src/effects.js";
import { createRun } from "../src/runtime.js";
import { cloneState } from "./cloneState.js";

type RulesJson = Pick<
  Project,
  | "rulebook"
  | "attributes"
  | "seatAttributes"
  | "seatRange"
  | "derivedValues"
  | "coreActions"
  | "standingRules"
  | "phases"
  | "effectTemplates"
  | "vocabulary"
  | "scoring"
  | "ruleConfig"
> & { id: string; ids: Record<string, string>; setupScript: SetupStep[] };

export const rules = JSON.parse(
  readFileSync(
    // @ts-expect-error URL and import.meta.url are supplied by the test runtime.
    new URL("../../../apps/editor/src/samples/yacht-rules.json", import.meta.url),
    "utf8",
  ),
) as RulesJson;

export const layoutId = "yacht-test-layout";
export const diceIds = ["die-1", "die-2", "die-3", "die-4", "die-5"];
export const boxIds = [
  "ones",
  "twos",
  "threes",
  "fours",
  "fives",
  "sixes",
  "threeKind",
  "fourKind",
  "fullHouse",
  "smallStraight",
  "largeStraight",
  "fiveKind",
  "chance",
];

const l = (value: JsonValue): Expression => ({ kind: "literal", value });

function dieDefinition(): ComponentDefinition {
  return {
    id: "die",
    type: "die",
    name: "Die",
    size: { width: 28, height: 28 },
    appearance: {
      kind: "die",
      sideCount: 6,
      faces: Array.from({ length: 6 }, (_, index) => ({
        id: `face-${index + 1}`,
        text: String(index + 1),
        icon: null,
        value: index + 1,
      })),
    },
    quantity: null,
    states: [],
    attributes: [],
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function zoneDefinition(
  id: string,
  name: string,
  type: ZoneDefinition["type"],
  visibility: ZoneDefinition["visibility"],
  shownInPlay?: boolean,
): ZoneDefinition {
  return {
    id,
    name,
    type,
    shape: { kind: "rectangle", x: 0, y: 0, width: 100, height: 100 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility,
    owner: null,
    adjacency: [],
    ...(shownInPlay === undefined ? {} : { shownInPlay }),
  };
}

function componentInstance(id: string, zoneId: string, position: number): ComponentInstance {
  return {
    id,
    definitionId: "die",
    zoneId,
    position,
    cell: null,
    state: null,
    owner: null,
    attributes: [],
    childZoneIds: [],
  };
}

export function makeProject(): Project {
  const { setupScript, id, ids, ...ruleFields } = rules;
  void id;
  void ids;
  return {
    id: "yacht-test",
    name: "Yacht dice test table",
    description: "A small table for testing the authored rules.",
    table: { width: 400, height: 300, snapGrid: null },
    ...ruleFields,
    componentDefinitions: [dieDefinition()],
    zoneDefinitions: [
      zoneDefinition("rolled", "Rolled dice", "pool", "public"),
      zoneDefinition("kept", "Kept dice", "row", "public"),
      zoneDefinition("start-dice", "Start dice", "pool", "hidden-from-all", false),
    ],
    layouts: [
      {
        id: layoutId,
        name: "Test table",
        zones: [
          { id: "rolled", definitionId: "rolled", seatId: null, componentIds: diceIds },
          { id: "kept", definitionId: "kept", seatId: null, componentIds: [] },
          {
            id: "start-dice",
            definitionId: "start-dice",
            seatId: null,
            componentIds: ["start-die"],
          },
        ],
        components: [
          ...diceIds.map((id, index) => componentInstance(id, "rolled", index)),
          componentInstance("start-die", "start-dice", 0),
        ],
        setupScript,
      },
    ],
  };
}

export function makeSeats(count = 2): Seat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "human",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}

export function start(count = 2, seed = 7, setup = true): ApplyResult {
  return initializeGame(makeProject(), layoutId, makeSeats(count), seed, { setup });
}

export function zone(state: GameState, id: string): ZoneInstance {
  const found = state.zones.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Missing zone ${id}.`);
  return found;
}

export function component(state: GameState, id: string): ComponentInstance {
  const found = state.components.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Missing component ${id}.`);
  return found;
}

export function gameValue(state: GameState, id: string): JsonValue {
  const found = state.attributes.find((entry) => entry.definitionId === id);
  if (found === undefined) throw new Error(`Missing game attribute ${id}.`);
  return found.value;
}

export function seatValue(state: GameState, seatId: string, id: string): JsonValue {
  const seat = state.seats.find((entry) => entry.id === seatId);
  const found = seat?.attributes.find((entry) => entry.definitionId === id);
  if (found === undefined) throw new Error(`Missing seat attribute ${seatId}.${id}.`);
  return found.value;
}

export function value(state: GameState, id: string, seatId?: string): JsonValue {
  const expression: Expression = seatId === undefined
    ? { kind: "derived", derivedValueId: id }
    : { kind: "derived", derivedValueId: id, seatId: l(seatId) };
  return evaluateExpression(expression, { state });
}

export function withGameValues(
  state: GameState,
  values: Record<string, JsonValue>,
): GameState {
  const next = cloneState(state);
  for (const [id, value] of Object.entries(values)) {
    const found = next.attributes.find((entry) => entry.definitionId === id);
    if (found === undefined) throw new Error(`Missing game attribute ${id}.`);
    found.value = value;
  }
  return next;
}

export function withSeatValues(
  state: GameState,
  seatId: string,
  values: Record<string, JsonValue>,
): GameState {
  const next = cloneState(state);
  const seat = next.seats.find((entry) => entry.id === seatId);
  if (seat === undefined) throw new Error(`Missing seat ${seatId}.`);
  for (const [id, value] of Object.entries(values)) {
    const found = seat.attributes.find((entry) => entry.definitionId === id);
    if (found === undefined) throw new Error(`Missing seat attribute ${id}.`);
    found.value = value;
  }
  return next;
}

export interface ScenarioOptions {
  seatCount?: number;
  kept?: readonly string[];
  rolls?: number;
  seatId?: string;
  seatValues?: Record<string, JsonValue>;
  otherSeatValues?: Record<string, Record<string, JsonValue>>;
}

/** Build a scenario with explicit faces; no seed search is needed. */
export function scenario(faces: readonly number[], options: ScenarioOptions = {}): GameState {
  if (faces.length !== 5 || faces.some((face) => !Number.isInteger(face) || face < 1 || face > 6)) {
    throw new Error("A scenario needs five faces from 1 to 6.");
  }
  const kept = options.kept ?? [];
  if (kept.some((id) => !diceIds.includes(id)) || new Set(kept).size !== kept.length) {
    throw new Error("Kept dice must be distinct IDs from the test table.");
  }
  let state = start(options.seatCount ?? 2, 7, false).state;
  state = withGameValues(state, { currentSeat: options.seatId ?? "s1", rolls: options.rolls ?? 1 });
  state = withSeatValues(state, options.seatId ?? "s1", options.seatValues ?? {});
  for (const [seatId, values] of Object.entries(options.otherSeatValues ?? {})) {
    state = withSeatValues(state, seatId, values);
  }
  const next = cloneState(state);
  next.phasePointer = "turn";
  delete next.phaseRequest;
  const rolledIds = diceIds.filter((id) => !kept.includes(id));
  zone(next, "rolled").componentIds = [...rolledIds];
  zone(next, "kept").componentIds = [...kept];
  for (const [index, id] of diceIds.entries()) {
    const piece = component(next, id);
    piece.state = `face-${faces[index]}`;
    piece.zoneId = kept.includes(id) ? "kept" : "rolled";
    piece.position = kept.includes(id) ? kept.indexOf(id) : rolledIds.indexOf(id);
  }
  return next;
}

export function runSetupTemplate(state: GameState, templateId: string): GameState {
  const definition = state.project.effectTemplates.find((entry) => entry.id === templateId);
  if (definition === undefined) throw new Error(`Missing setup template ${templateId}.`);
  const run = createRun("setup", state, null, []);
  const cause: EventCause = {
    moveId: null,
    clauseId: null,
    effectId: templateId,
    parentSequence: null,
    rule: { kind: "effectTemplate", id: templateId },
  };
  runEffect(run, definition.compiled, {
    sourceComponentId: null,
    event: null,
    parameters: {},
    cause,
  });
  return run.state;
}

export function offered(state: GameState, actionId: string, seatId = "s1"): Move {
  const move = possibleMoves(state, seatId).find((candidate) =>
    candidate.id.startsWith(`${actionId}:`)
  );
  if (move === undefined) throw new Error(`No offered move for ${actionId} by ${seatId}.`);
  return move;
}

export function applyAction(
  state: GameState,
  actionId: string,
  seatId = "s1",
  payload: Record<string, JsonValue> = {},
): ApplyResult {
  const move = offered(state, actionId, seatId);
  return apply(state, { ...move, payload: { ...move.payload, ...payload } });
}
