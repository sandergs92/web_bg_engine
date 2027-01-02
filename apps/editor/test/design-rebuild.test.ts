import { describe, expect, it } from "vitest";
import type {
  AttributeDefinition,
  CardFace,
  CardFaceLayoutDefinition,
  CardFaceStyle,
  CardRegionDefinition,
  CardRegionStyle,
  ComponentAppearance,
  ComponentDefinition,
  ComponentStateDefinition,
  DerivedValueDefinition,
  Project,
  ScoringDefinition,
  ValueStyle,
  ZoneDefinition,
} from "@web-bg/engine";

import { samples } from "../src/samples/index.js";
import { stripPresentation } from "./helpers.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

function sample(id: string): Project {
  const found = samples.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`Missing sample ${id}.`);
  return found.load();
}

function fixture(): Project {
  const project = sample("regicide");
  const ticTacToe = sample("tic-tac-toe");
  const token = ticTacToe.componentDefinitions.find((piece) => piece.id === "mark-x");
  if (token === undefined) throw new Error("Missing token fixture.");
  token.appearance = {
    kind: "token",
    shape: "custom",
    color: "#123456",
    customShape: [
      { x: 1, y: 2 },
      { x: 18, y: 3 },
      { x: 10, y: 19 },
    ],
  };
  token.states = [{ id: "token-state", name: "Turned", side: "back" }];
  token.attributes = [
    {
      id: "token-attribute",
      name: "Token attribute",
      type: "string",
      defaultValue: "value",
      audience: "players",
    },
  ];
  project.componentDefinitions.push(token);

  const board = createDefaultProject().componentDefinitions.find((piece) => piece.type === "board");
  if (board === undefined) throw new Error("Missing board fixture.");
  board.name = "Picture board";
  board.appearance = { kind: "board", image: "asset:board-picture" };
  project.componentDefinitions.push(board);

  const firstCard = project.componentDefinitions.find((piece) => piece.type === "card");
  if (firstCard?.appearance?.kind !== "card") throw new Error("Missing card fixture.");
  firstCard.states = [{ id: "face-down", name: "Face down", side: "back" }];
  const firstAttribute = firstCard.attributes[0];
  if (firstAttribute === undefined) throw new Error("Missing card attribute fixture.");
  firstAttribute.audience = "helper";
  firstCard.appearance.front.image = "asset:card-front";
  firstCard.appearance.back.image = "asset:card-back";

  const openTop = project.zoneDefinitions.find((zone) => zone.id === "tavern-deck");
  if (openTop === undefined) throw new Error("Missing open-top fixture.");
  openTop.topVisible = true;
  const castleDeck = project.zoneDefinitions.find((zone) => zone.id === "castle-deck");
  if (castleDeck === undefined) throw new Error("Missing castle-deck fixture.");
  castleDeck.shownInPlay = true;
  castleDeck.type = "grid";
  castleDeck.grid = {
    rows: 3,
    columns: 3,
    cells: "hex",
    missing: [{ row: 1, column: 1 }],
  };
  castleDeck.sides = { top: "#123456", left: "blue" };
  castleDeck.cellNames = { rows: "numbers", columns: "letters", fromBottom: true };
  const gameAttribute = project.attributes[0];
  const seatAttribute = project.seatAttributes?.[0];
  const derived = project.derivedValues[0];
  if (gameAttribute === undefined || seatAttribute === undefined || derived === undefined) {
    throw new Error("Missing attribute fixture.");
  }
  gameAttribute.audience = "helper";
  seatAttribute.audience = "players";
  derived.audience = "players";
  derived.pins = [{ target: { kind: "zone", zoneId: "castle-deck" }, label: "Castle" }];
  derived.highlight = { zoneId: "castle-deck" };
  if (project.scoring === undefined) throw new Error("Missing scoring fixture.");
  project.scoring = { ...project.scoring, showScores: true, shared: true };
  const effect = project.effectTemplates[0];
  if (effect === undefined) throw new Error("Missing effect fixture.");
  project.standingRules = [
    {
      id: "standing-fixture",
      name: "Standing fixture",
      condition: { kind: "literal", value: true },
      effectTemplateId: effect.id,
      sourceId: "regicide-rulebook",
      reference: "1.0",
    },
  ];
  project.assets = [
    { id: "board-picture", name: "Board picture", data: "data:image/png;base64,AA==" },
    { id: "card-front", name: "Card front", data: "data:image/png;base64,AA==" },
    { id: "card-back", name: "Card back", data: "data:image/png;base64,AA==" },
  ];
  return project;
}

type Part = "B" | "E" | "none" | "nested" | "B/E";
type Fields<T> = { [K in keyof T]: Part };

const attributeFields = {
  id: "none",
  name: "none",
  type: "none",
  defaultValue: "none",
  audience: "B/E",
} satisfies Fields<AttributeDefinition>;
const derivedFields = {
  id: "none",
  name: "none",
  formula: "none",
  sourceId: "none",
  reference: "E",
  perSeat: "none",
  audience: "E",
  pins: "E",
  highlight: "E",
} satisfies Fields<DerivedValueDefinition>;
const scoringFields = {
  sourceId: "none",
  score: "none",
  result: "none",
  endReason: "none",
  showScores: "E",
  shared: "E",
} satisfies Fields<ScoringDefinition>;
const stateFields = {
  id: "none",
  name: "none",
  side: "B",
} satisfies Fields<ComponentStateDefinition>;
const zoneFields = {
  id: "none",
  name: "none",
  type: "none",
  grid: "B",
  sides: "B",
  cellNames: "B",
  shape: "none",
  host: "none",
  perSeat: "none",
  roleGranted: "none",
  visibility: "none",
  owner: "none",
  adjacency: "none",
  shownInPlay: "B",
  topVisible: "B",
} satisfies Fields<ZoneDefinition>;
const regionStyleFields = {
  size: "B",
  weight: "B",
  align: "B",
  valign: "B",
  rotate: "B",
  color: "B",
  colorBy: "B",
} satisfies Fields<CardRegionStyle>;
const paperFields = {
  background: "B",
  accent: "B",
  pattern: "B",
} satisfies Fields<CardFaceStyle>;
const valueStyleFields = {
  text: "B",
  symbol: "B",
  color: "B",
} satisfies Fields<ValueStyle>;
const tokenFields = {
  kind: "none",
  shape: "B",
  color: "B",
  customShape: "B",
} satisfies Fields<Extract<ComponentAppearance, { kind: "token" }>>;
const boardFields = { kind: "none", image: "B" } satisfies Fields<
  Extract<ComponentAppearance, { kind: "board" }>
>;
const cardFaceFields = {
  layoutId: "none",
  title: "none",
  text: "none",
  image: "B",
  icons: "none",
  fields: "none",
  style: "B",
} satisfies Fields<CardFace>;
const regionFields = {
  id: "none",
  kind: "none",
  x: "none",
  y: "none",
  width: "none",
  height: "none",
  fieldAttributeId: "none",
  style: "B",
} satisfies Fields<CardRegionDefinition>;
const faceFields = {
  id: "none",
  name: "none",
  regions: "nested",
  valueStyles: "B",
} satisfies Fields<CardFaceLayoutDefinition>;
const componentFields = {
  id: "none",
  type: "none",
  name: "B",
  size: "none",
  appearance: "B",
  quantity: "none",
  states: "B",
  attributes: "B",
  icons: "none",
  traits: "none",
  keywords: "none",
  clauses: "none",
} satisfies Fields<ComponentDefinition>;
const projectFields = {
  id: "none",
  name: "none",
  description: "none",
  table: "none",
  rulebook: "none",
  componentDefinitions: "nested",
  cardLayouts: "nested",
  zoneDefinitions: "nested",
  layouts: "nested",
  attributes: "E",
  seatAttributes: "E",
  seatRange: "none",
  derivedValues: "E",
  coreActions: "E",
  standingRules: "E",
  phases: "E",
  effectTemplates: "E",
  vocabulary: "none",
  scoring: "E",
  ruleConfig: "none",
  assets: "none",
  sheets: "B",
} satisfies Fields<Project>;

type Probe =
  | {
      name: string;
      part: "B";
      read: (project: Project) => unknown;
      expected: (project: Project) => unknown;
    }
  | { name: string; part: "E"; read: (project: Project) => unknown };

const cards = (project: Project) =>
  project.componentDefinitions.filter((piece) => piece.type === "card");
const tokens = (project: Project) =>
  project.componentDefinitions.filter((piece) => piece.type === "token");
const boards = (project: Project) =>
  project.componentDefinitions.filter((piece) => piece.type === "board");

function cardSide(project: Project, side: "front" | "back", index = 0) {
  const appearance = cards(project)[index]?.appearance;
  return appearance?.kind === "card" ? appearance[side] : undefined;
}

const probes: Probe[] = [
  {
    name: "component names",
    part: "B",
    read: (p) => p.componentDefinitions.map((piece) => piece.name),
    expected: (p) => p.componentDefinitions.map(() => undefined),
  },
  {
    name: "token shapes",
    part: "B",
    read: (p) =>
      tokens(p).map((piece) =>
        piece.appearance?.kind === "token" ? piece.appearance.shape : undefined,
      ),
    expected: (p) => tokens(p).map(() => undefined),
  },
  {
    name: "token colours",
    part: "B",
    read: (p) =>
      tokens(p).map((piece) =>
        piece.appearance?.kind === "token" ? piece.appearance.color : undefined,
      ),
    expected: (p) => tokens(p).map(() => undefined),
  },
  {
    name: "custom shapes",
    part: "B",
    read: (p) =>
      tokens(p).map((piece) =>
        piece.appearance?.kind === "token" ? piece.appearance.customShape : undefined,
      ),
    expected: (p) => tokens(p).map(() => undefined),
  },
  {
    name: "board images",
    part: "B",
    read: (p) =>
      boards(p).map((piece) =>
        piece.appearance?.kind === "board" ? piece.appearance.image : undefined,
      ),
    expected: (p) => boards(p).map(() => ""),
  },
  {
    name: "card front images",
    part: "B",
    read: (p) => cards(p).map((_, index) => cardSide(p, "front", index)?.image),
    expected: (p) => cards(p).map(() => null),
  },
  {
    name: "card back images",
    part: "B",
    read: (p) => cards(p).map((_, index) => cardSide(p, "back", index)?.image),
    expected: (p) => cards(p).map(() => null),
  },
  {
    name: "card front styles",
    part: "B",
    read: (p) => cards(p).map((_, index) => cardSide(p, "front", index)?.style),
    expected: (p) => cards(p).map(() => undefined),
  },
  {
    name: "card back styles",
    part: "B",
    read: (p) => cards(p).map((_, index) => cardSide(p, "back", index)?.style),
    expected: (p) => cards(p).map(() => undefined),
  },
  {
    name: "region styles",
    part: "B",
    read: (p) => p.cardLayouts?.flatMap((face) => face.regions.map((region) => region.style)),
    expected: (p) => p.cardLayouts?.flatMap((face) => face.regions.map(() => undefined)),
  },
  {
    name: "value styles",
    part: "B",
    read: (p) => p.cardLayouts?.map((face) => face.valueStyles),
    expected: (p) => p.cardLayouts?.map(() => undefined),
  },
  {
    name: "state sides",
    part: "B",
    read: (p) => p.componentDefinitions.flatMap((piece) => piece.states.map((state) => state.side)),
    expected: (p) => p.componentDefinitions.flatMap((piece) => piece.states.map(() => undefined)),
  },
  {
    name: "zones shown in play",
    part: "B",
    read: (p) => p.zoneDefinitions.map((zone) => zone.shownInPlay),
    expected: (p) => p.zoneDefinitions.map(() => undefined),
  },
  {
    name: "open top of a pile",
    part: "B",
    read: (p) => p.zoneDefinitions.map((zone) => zone.topVisible),
    expected: (p) => p.zoneDefinitions.map(() => undefined),
  },
  {
    name: "grid cell kind and missing cells",
    part: "B",
    read: (p) =>
      p.zoneDefinitions.map((zone) =>
        zone.grid === undefined
          ? undefined
          : { cells: zone.grid.cells, missing: zone.grid.missing },
      ),
    expected: (p) =>
      p.zoneDefinitions.map((zone) =>
        zone.grid === undefined ? undefined : { cells: undefined, missing: undefined },
      ),
  },
  {
    name: "zone sides and cell names",
    part: "B",
    read: (p) => p.zoneDefinitions.map((zone) => [zone.sides, zone.cellNames]),
    expected: (p) => p.zoneDefinitions.map(() => [undefined, undefined]),
  },
  {
    name: "piece attribute audiences",
    part: "B",
    read: (p) =>
      p.componentDefinitions.flatMap((piece) =>
        piece.attributes.map((attribute) => attribute.audience),
      ),
    expected: (p) =>
      p.componentDefinitions.flatMap((piece) => piece.attributes.map(() => undefined)),
  },
  { name: "game attribute audience", part: "E", read: (p) => p.attributes[0]?.audience },
  { name: "seat attribute audience", part: "E", read: (p) => p.seatAttributes?.[0]?.audience },
  { name: "derived audience", part: "E", read: (p) => p.derivedValues[0]?.audience },
  { name: "derived pins", part: "E", read: (p) => p.derivedValues[0]?.pins },
  { name: "derived highlight", part: "E", read: (p) => p.derivedValues[0]?.highlight },
  { name: "scores shown", part: "E", read: (p) => p.scoring?.showScores },
  { name: "shared scoring", part: "E", read: (p) => p.scoring?.shared },
  { name: "core action reference", part: "E", read: (p) => p.coreActions[0]?.reference },
  { name: "standing rule reference", part: "E", read: (p) => p.standingRules[0]?.reference },
  { name: "phase reference", part: "E", read: (p) => p.phases[0]?.reference },
  { name: "derived reference", part: "E", read: (p) => p.derivedValues[0]?.reference },
  { name: "effect reference", part: "E", read: (p) => p.effectTemplates[0]?.reference },
  {
    name: "move label",
    part: "E",
    read: (p) => p.coreActions.flatMap((action) => action.moves).find((move) => move.label)?.label,
  },
  { name: "prompt text", part: "E", read: (p) => p.effectTemplates[0]?.textPattern },
  {
    name: "compiled prompt",
    part: "E",
    read: (p) => JSON.stringify(p.effectTemplates.map((effect) => effect.compiled)),
  },
];

describe("presentation stripping", () => {
  it("classifies every key of the presentation-bearing types", () => {
    const groups = [
      attributeFields,
      derivedFields,
      scoringFields,
      stateFields,
      zoneFields,
      regionStyleFields,
      paperFields,
      valueStyleFields,
      tokenFields,
      boardFields,
      cardFaceFields,
      regionFields,
      faceFields,
      componentFields,
      projectFields,
    ];
    for (const group of groups) {
      for (const part of Object.values(group)) {
        expect(["B", "E", "none", "nested", "B/E"]).toContain(part);
      }
    }
  });

  it("walks every Part B field and preserves every Part E field", () => {
    const original = fixture();
    const stripped = stripPresentation(original);
    for (const probe of probes) {
      if (probe.part === "B") expect(probe.read(stripped)).toEqual(probe.expected(original));
      else expect(probe.read(stripped)).toEqual(probe.read(original));
    }
    expect(stripped.assets).toEqual(original.assets);
    expect(original.componentDefinitions[0]?.name).toBe("2 of Clubs");
  });
});
