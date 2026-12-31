// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { URL } from "node:url";

export const rules = JSON.parse(
  readFileSync(
    new URL("../../../apps/editor/src/samples/hex-rules.json", import.meta.url),
    "utf8",
  ),
);

export function makeSeats() {
  return [
    { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
    { id: "s2", kind: "human", displayName: "Player 2", attributes: [] },
  ];
}

export function layoutId(size, boardId = "board") {
  return `hex-test-${size}-${boardId}`;
}

function counterIds(size) {
  const quantity = Math.floor((size * size) / 2) + 1;
  return {
    red: Array.from({ length: quantity }, (_, index) => `red-${index + 1}`),
    blue: Array.from({ length: quantity }, (_, index) => `blue-${index + 1}`),
  };
}

function counterDefinition(id, name, color, quantity) {
  return {
    id,
    type: "token",
    name,
    size: { width: 20, height: 20 },
    appearance: { kind: "token", shape: "disc", color, customShape: null },
    quantity,
    states: [],
    attributes: [],
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function boardDefinition(size, id) {
  return {
    id,
    name: `Board ${size}`,
    type: "grid",
    grid: { rows: size, columns: size, cells: "hex" },
    shape: { kind: "rectangle", x: 0, y: 0, width: 300, height: 300 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
  };
}

function supplyDefinition() {
  return {
    id: "supply",
    name: "Supply",
    type: "pool",
    shape: { kind: "rectangle", x: 320, y: 0, width: 100, height: 300 },
    host: { kind: "table" },
    perSeat: true,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
    shownInPlay: false,
  };
}

function counterInstance(id, definitionId, owner, position) {
  return {
    id,
    definitionId,
    zoneId: "supply",
    position,
    cell: null,
    state: null,
    owner,
    attributes: [],
    childZoneIds: [],
  };
}

export function makeProject(size = 7, boardId = "board") {
  const { setupScript, setupScripts, id, ids, ...ruleFields } = rules;
  void id;
  void ids;
  void setupScripts;
  const idsForCounters = counterIds(size);
  const components = [
    ...idsForCounters.red.map((counterId, index) =>
      counterInstance(counterId, "red-counter", "s1", index)),
    ...idsForCounters.blue.map((counterId, index) =>
      counterInstance(counterId, "blue-counter", "s2", index)),
  ];
  const layoutSetup = setupScript.map((step) => ({
    ...step,
    parameters: { ...step.parameters, board: boardId },
  }));
  return {
    id: "hex-test",
    name: "Hex test table",
    description: "A small table for testing the authored Hex rules.",
    table: { width: 450, height: 320, snapGrid: null },
    ...ruleFields,
    componentDefinitions: [
      counterDefinition(
        "red-counter", "Red counter", "#C43D3D", idsForCounters.red.length,
      ),
      counterDefinition(
        "blue-counter", "Blue counter", "#3567C8", idsForCounters.blue.length,
      ),
    ],
    zoneDefinitions: [boardDefinition(size, boardId), supplyDefinition()],
    layouts: [
      {
        id: layoutId(size, boardId),
        name: `Hex ${size} test`,
        zones: [
          { id: boardId, definitionId: boardId, seatId: null, componentIds: [] },
          {
            id: "supply",
            definitionId: "supply",
            seatId: null,
            componentIds: [...idsForCounters.red, ...idsForCounters.blue],
          },
        ],
        components,
        setupScript: layoutSetup,
      },
    ],
  };
}
