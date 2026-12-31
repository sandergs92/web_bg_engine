import type {
  CellAddress,
  ClauseDefinition,
  CoreActionMove,
  ComponentInstance,
  ComponentStateDefinition,
  Expression,
  JsonValue,
  Project,
  SeatId,
  ZoneDefinition,
} from "@web-bg/engine";
import { createDefaultProject } from "./defaultProject.js";

function literal(value: JsonValue): Expression {
  return { kind: "literal", value };
}

function instance(
  id: string,
  definitionId: string,
  zoneId: string,
  owner: SeatId | null,
  cell: CellAddress | null = null,
  state: string | null = null,
): ComponentInstance {
  return {
    id,
    definitionId,
    zoneId,
    position: 0,
    cell,
    state,
    owner,
    attributes: [],
    childZoneIds: [],
  };
}

/** A small, game-independent project used only by the table tests. */
export function createOtherPlacesProject(count = 2): Project {
  const project = structuredClone(createDefaultProject());
  const baseCard = project.componentDefinitions.find((definition) => definition.id === "card");
  if (baseCard?.type !== "card" || baseCard.appearance?.kind !== "card") {
    throw new Error("Missing card fixture");
  }
  baseCard.name = "Open card";
  baseCard.appearance.front.title = "Open card";
  baseCard.appearance.back.title = "Card back";
  const secret = structuredClone(baseCard);
  secret.id = "secret-card";
  secret.name = "Secret card";
  secret.states = [{ id: "back", name: "Back", side: "back" }];
  if (secret.appearance?.kind !== "card") throw new Error("Missing secret card face");
  secret.appearance.front.title = "Secret card";
  secret.appearance.back.title = "Card back";
  project.componentDefinitions.push(secret);

  const town: ZoneDefinition = {
    id: "town",
    name: "Town",
    type: "row",
    shape: { kind: "rectangle", x: 40, y: 70, width: 240, height: 110 },
    host: { kind: "table" },
    perSeat: true,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
    otherPlaces: [
      { x: 40, y: 230, width: 240, height: 110 },
      { x: 330, y: 230, width: 240, height: 110 },
      { x: 620, y: 230, width: 240, height: 110 },
    ],
  };
  const market: ZoneDefinition = {
    id: "market",
    name: "Market",
    type: "grid",
    shape: { kind: "rectangle", x: 40, y: 400, width: 600, height: 160 },
    grid: { rows: 2, columns: 3 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
  };
  project.zoneDefinitions = [town, market];
  project.table = { width: 900, height: 600, snapGrid: null };
  project.seatRange = { minimum: count, maximum: count };
  project.derivedValues = [
    {
      id: "town-value",
      name: "Town value",
      formula: { kind: "literal", value: 7 },
      sourceId: "source-rulebook",
      perSeat: true,
      pins: [{ target: { kind: "zone", zoneId: "town" }, label: "Value" }],
    },
  ];

  const components: ComponentInstance[] = [];
  const townIds: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const seatId = `s${index + 1}`;
    const openId = `town-open-${index + 1}`;
    townIds.push(openId);
    components.push(instance(openId, "card", "town", seatId));
    if (index === 1) {
      townIds.push("town-secret-2");
      components.push(instance("town-secret-2", "secret-card", "town", seatId, null, "back"));
    }
  }
  const marketIds = ["market-a", "market-b", "market-c"];
  components.push(
    instance("market-a", "card", "market", null, { row: 0, column: 0 }),
    instance("market-b", "card", "market", null, { row: 0, column: 0 }),
    instance("market-c", "card", "market", null, { row: 0, column: 1 }),
  );
  components.forEach((component, index) => {
    component.position = index;
  });
  project.layouts = [
    {
      id: "layout-others",
      name: "Other places",
      zones: [
        { id: "town", definitionId: "town", seatId: null, componentIds: townIds },
        { id: "market", definitionId: "market", seatId: null, componentIds: marketIds },
      ],
      components,
      setupScript: [],
    },
  ];
  const moves: CoreActionMove[] = [];
  const targets = [
    ...Array.from({ length: count }, (_, index) => ({
      id: `town::s${index + 1}`,
      cells: [null],
    })),
    {
      id: "market",
      cells: Array.from({ length: 6 }, (_, index) => ({
        row: Math.floor(index / 3),
        column: index % 3,
      })),
    },
  ];
  for (const source of components) {
    if (source.id === "market-a") continue;
    for (const target of targets) {
      for (const cell of target.cells) {
        moves.push({
          type: "component.move",
          payload: {
            componentId: literal(source.id),
            toZoneId: literal(target.id),
            position: literal(null),
            cell: literal(cell),
          },
        });
      }
    }
  }
  project.coreActions = [
    {
      id: "move-pieces",
      name: "Move pieces",
      condition: literal(true),
      cost: literal(null),
      moves,
      effectTemplateId: null,
      budgetExempt: true,
      sourceId: "source-rulebook",
    },
  ];
  project.name = "Other places fixture";
  return project;
}

function cardStates(): ComponentStateDefinition[] {
  return [
    { id: "turned", name: "Turned", side: "front", look: "turned" },
    { id: "faded", name: "Faded", side: "front", look: "faded" },
    { id: "back", name: "Back", side: "back" },
  ];
}

function clause(id: string, sourceText: string): ClauseDefinition {
  return { id, sourceText, effectTemplateId: null, parameters: {}, status: "unmapped" };
}

/** A second fixture for equal piles, looks and clause text. */
export function createPilesProject(count = 2): Project {
  const project = createOtherPlacesProject(count);
  const baseCard = project.componentDefinitions.find((definition) => definition.id === "card");
  if (baseCard?.type !== "card" || baseCard.appearance?.kind !== "card") {
    throw new Error("Missing card fixture");
  }
  for (const definition of project.componentDefinitions) {
    if (definition.type !== "card") continue;
    definition.size = { width: 30, height: 42 };
    if (definition.attributes.some((attribute) => attribute.id === "cost")) continue;
    definition.attributes.push({
      id: "cost",
      name: "Cost",
      type: "number",
      defaultValue: null,
      optional: true,
    });
  }
  const makeCard = (
    id: string,
    name: string,
    clauses: ClauseDefinition[],
    text = "",
  ): typeof baseCard => {
    const card = structuredClone(baseCard);
    card.id = id;
    card.name = name;
    card.states = cardStates();
    card.clauses = clauses;
    if (card.appearance?.kind === "card") {
      card.appearance.front.title = name;
      card.appearance.front.text = text;
      card.appearance.back.title = `${name} back`;
    }
    return card;
  };
  const wheat = makeCard("wheat", "Wheat", [
    clause("wheat-clause", "When anyone rolls 1, get 1 coin from the bank."),
  ]);
  const ranch = makeCard("ranch", "Ranch", [
    clause("ranch-clause-1", "First paragraph from the rules."),
    clause("ranch-clause-2", "Second paragraph from the rules."),
  ]);
  const bakery = makeCard("bakery", "Bakery", [clause("bakery-clause", "Pay 2 coins.")]);
  const bakeryCost = bakery.attributes.find((attribute) => attribute.id === "cost");
  if (bakeryCost !== undefined) bakeryCost.defaultValue = 2;
  const cafe = makeCard("cafe", "Café", []);
  const ownText = makeCard(
    "own-text",
    "Own text",
    [clause("own-clause", "This clause must not replace the face text.")],
    "Own face text wins.",
  );
  const plain = makeCard("plain", "Plain", []);
  project.componentDefinitions.push(wheat, ranch, bakery, cafe, ownText, plain);
  const layout = project.cardLayouts?.[0];
  if (layout !== undefined && !layout.regions.some((region) => region.id === "cost")) {
    layout.regions.push({
      id: "cost",
      kind: "field",
      x: 2,
      y: 76,
      width: 18,
      height: 4,
      fieldAttributeId: "cost",
    });
  }

  const town = project.zoneDefinitions.find((zone) => zone.id === "town");
  if (town === undefined) throw new Error("Missing town fixture");
  town.stackEqual = true;
  town.shape = { kind: "rectangle", x: 40, y: 10, width: 260, height: 45 };
  town.otherPlaces = [
    { x: 40, y: 60, width: 100, height: 45 },
    { x: 150, y: 60, width: 100, height: 45 },
    { x: 260, y: 60, width: 100, height: 45 },
  ];
  const showcase: ZoneDefinition = {
    id: "showcase",
    name: "Six kinds",
    type: "row",
    shape: { kind: "rectangle", x: 40, y: 115, width: 300, height: 55 },
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
  };
  const hand: ZoneDefinition = {
    id: "hand",
    name: "Hand",
    type: "hand",
    shape: { kind: "rectangle", x: 40, y: 530, width: 300, height: 60 },
    host: { kind: "table" },
    perSeat: true,
    roleGranted: null,
    visibility: "owner-only",
    owner: null,
    adjacency: [],
    stackEqual: true,
  };
  project.zoneDefinitions = [town, showcase, hand];
  project.table = { width: 360, height: 180, snapGrid: null };

  const components: ComponentInstance[] = [];
  const townIds: string[] = [];
  const handIds: string[] = [];
  const showcaseIds = ["wheat", "ranch", "bakery", "cafe", "own-text", "plain"];
  for (let seatIndex = 0; seatIndex < count; seatIndex += 1) {
    const seatId = `s${seatIndex + 1}`;
    for (const [definition, state] of [
      [wheat, null],
      [ranch, "turned"],
      [bakery, "faded"],
      [cafe, null],
    ] as const) {
      for (let copy = 0; copy < 3; copy += 1) {
        const id = `${definition.id}-${seatIndex + 1}-${copy}`;
        townIds.push(id);
        components.push(instance(id, definition.id, "town", seatId, null, state));
      }
    }
    if (seatIndex === 1) {
      for (let copy = 0; copy < 2; copy += 1) {
        const id = `hidden-same-${copy}`;
        townIds.push(id);
        components.push(instance(id, "secret-card", "town", seatId, null, "back"));
      }
      townIds.push("hidden-different");
      components.push(instance("hidden-different", "secret-card", "town", seatId, null, "back"));
      components.at(-1)!.definitionId = "secret-other";
    }
    for (const definition of [wheat, cafe]) {
      for (let copy = 0; copy < 2; copy += 1) {
        const id = `hand-${definition.id}-${seatIndex + 1}-${copy}`;
        handIds.push(id);
        components.push(instance(id, definition.id, "hand", seatId));
      }
    }
  }
  const secretOther = structuredClone(baseCard);
  secretOther.id = "secret-other";
  secretOther.name = "Other secret";
  secretOther.states = [{ id: "back", name: "Back", side: "back" }];
  if (secretOther.appearance?.kind === "card") {
    secretOther.appearance.front.title = "Other secret";
    secretOther.appearance.back.title = "Different back";
  }
  project.componentDefinitions.push(secretOther);
  for (const id of showcaseIds) {
    const state = id === "ranch" ? "turned" : id === "bakery" ? "faded" : null;
    components.push(instance(id, id, "showcase", null, null, state));
  }
  components.forEach((component, index) => {
    component.position = index;
  });
  project.layouts = [
    {
      id: "layout-piles",
      name: "Piles",
      zones: [
        { id: "town", definitionId: "town", seatId: null, componentIds: townIds },
        { id: "showcase", definitionId: "showcase", seatId: null, componentIds: showcaseIds },
        { id: "hand", definitionId: "hand", seatId: null, componentIds: handIds },
      ],
      components,
      setupScript: [],
    },
  ];

  const moves: CoreActionMove[] = [];
  const moveSources = new Set(["wheat-1-0", "ranch-1-2", "hand-wheat-1-0"]);
  for (const source of components) {
    if (!moveSources.has(source.id)) continue;
    const targets = source.id.startsWith("hand-")
      ? [
          { id: "hand::s1", cells: [null] },
          { id: "showcase", cells: [null] },
        ]
      : [
          { id: "town::s2", cells: [null] },
          { id: "showcase", cells: [null] },
        ];
    for (const target of targets) {
      moves.push({
        type: "component.move",
        payload: {
          componentId: literal(source.id),
          toZoneId: literal(target.id),
          position: literal(null),
          cell: literal(null),
        },
      });
    }
  }
  project.coreActions = [
    {
      id: "move-pieces",
      name: "Move pieces",
      condition: literal(true),
      cost: literal(null),
      moves,
      effectTemplateId: null,
      budgetExempt: true,
      sourceId: "source-rulebook",
    },
    {
      id: "choose-wheat",
      name: "Keep wheat",
      condition: literal(true),
      cost: literal(null),
      moves: [
        {
          type: "custom.choose-wheat",
          label: "Keep wheat",
          payload: {},
          select: {
            field: "cards",
            of: literal(["wheat-1-0", "wheat-1-1", "wheat-1-2"]),
            minimum: literal(1),
            maximum: literal(3),
            label: "Keep",
          },
        },
      ],
      effectTemplateId: null,
      budgetExempt: true,
      sourceId: "source-rulebook",
    },
  ];
  project.name = "Piles fixture";
  return project;
}
