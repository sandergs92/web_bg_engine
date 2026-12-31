// @ts-expect-error The engine tsconfig does not include Node's ambient types.
import { readFileSync } from "node:fs";
import { URL } from "node:url";

export const rules = JSON.parse(
  readFileSync(
    new URL("../../../apps/editor/src/samples/town-rules.json", import.meta.url),
    "utf8",
  ),
);

export const layoutId = "town-test-layout";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

const marketCells = [
  ["wheat-field", 0, 0],
  ["ranch", 0, 1],
  ["bakery", 0, 2],
  ["cafe", 0, 3],
  ["convenience-store", 0, 4],
  ["forest", 1, 0],
  ["stadium", 1, 1],
  ["tv-station", 1, 2],
  ["business-center", 1, 3],
  ["cheese-factory", 1, 4],
  ["furniture-factory", 2, 0],
  ["mine", 2, 1],
  ["family-restaurant", 2, 2],
  ["apple-orchard", 2, 3],
  ["fruit-vegetable-market", 2, 4],
];

const landmarkIds = ["train-station", "shopping-mall", "amusement-park", "radio-tower"];

function cardDefinition(id) {
  const card = rules.cards[id];
  const landmark = landmarkIds.includes(id);
  return {
    id,
    type: "card",
    name: rules.ids[id],
    size: { width: 63.5, height: 88 },
    quantity: null,
    states: landmark
      ? [
          { id: "building", name: "Building" },
          { id: "built", name: "Built" },
        ]
      : [],
    attributes: clone(card.attributes),
    icons: [],
    traits: [],
    keywords: [],
    clauses: clone(card.clauses),
  };
}

function dieDefinition(id, name) {
  return {
    id,
    type: "die",
    name,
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

function zoneDefinition(id, name, type, visibility, extra = {}) {
  return {
    id,
    name,
    type,
    shape: { kind: "rectangle", x: 0, y: 0, width: 300, height: 200 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility,
    owner: null,
    adjacency: [],
    ...extra,
  };
}

function instance(id, definitionId, zoneId, position, cell = null, state = null) {
  return {
    id,
    definitionId,
    zoneId,
    position,
    cell,
    state,
    owner: null,
    attributes: [],
    childZoneIds: [],
  };
}

function marketInstances() {
  const result = [];
  for (const [definitionId, row, column] of marketCells) {
    const purple =
      rules.cards[definitionId].attributes.find((attribute) => attribute.id === "colour")
        ?.defaultValue === "purple";
    const quantity = purple ? 4 : 6;
    const starting = definitionId === "wheat-field" || definitionId === "bakery";
    for (let index = 0; index < quantity; index += 1) {
      const suffix = starting ? `m${index + 1}` : `${index + 1}`;
      result.push(
        instance(`${definitionId}-${suffix}`, definitionId, "market", index, { row, column }),
      );
    }
  }
  return result;
}

function boxInstances() {
  const result = [];
  for (const definitionId of ["wheat-field", "bakery"]) {
    for (let index = 0; index < 4; index += 1) {
      result.push(instance(`${definitionId}-s${index + 1}`, definitionId, "box", index));
    }
  }
  for (const definitionId of landmarkIds) {
    for (let index = 0; index < 4; index += 1) {
      result.push(instance(`${definitionId}-${index + 1}`, definitionId, "box", index));
    }
  }
  return result;
}

export function makeSeats(count = 2) {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "human",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}

export function makeProject() {
  const { setupScript, id, ids, cards, ...ruleFields } = rules;
  void id;
  void ids;
  void cards;
  const market = marketInstances();
  const box = boxInstances();
  const dice = [instance("die-1", "die-1", "dice", 0), instance("die-2", "die-2", "dice", 1)];
  const components = [...market, ...box, ...dice];
  return {
    id: "town-test",
    name: "Dice town test table",
    description: "A small table for testing the authored Dice town rules.",
    table: { width: 500, height: 350, snapGrid: null },
    ...ruleFields,
    componentDefinitions: [
      ...Object.keys(rules.cards).map(cardDefinition),
      dieDefinition("die-1", "Die 1"),
      dieDefinition("die-2", "Die 2"),
    ],
    zoneDefinitions: [
      zoneDefinition("market", "Market", "grid", "public", {
        grid: { rows: 3, columns: 5, cells: "square" },
      }),
      zoneDefinition("town", "Town", "row", "public", { perSeat: true }),
      zoneDefinition("landmarks", "Landmarks", "row", "public", { perSeat: true }),
      zoneDefinition("dice", "Dice", "pool", "public"),
      zoneDefinition("box", "Box", "pool", "hidden-from-all", { shownInPlay: false }),
    ],
    layouts: [
      {
        id: layoutId,
        name: "Town test table",
        zones: [
          {
            id: "market",
            definitionId: "market",
            seatId: null,
            componentIds: market.map((piece) => piece.id),
          },
          { id: "town", definitionId: "town", seatId: null, componentIds: [] },
          { id: "landmarks", definitionId: "landmarks", seatId: null, componentIds: [] },
          {
            id: "dice",
            definitionId: "dice",
            seatId: null,
            componentIds: dice.map((piece) => piece.id),
          },
          {
            id: "box",
            definitionId: "box",
            seatId: null,
            componentIds: box.map((piece) => piece.id),
          },
        ],
        components,
        setupScript,
      },
    ],
  };
}
