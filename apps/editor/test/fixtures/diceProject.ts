import type {
  ComponentInstance,
  EffectNode,
  Expression,
  JsonValue,
  Project,
  ZoneDefinition,
  ZoneInstance,
} from "@web-bg/engine";

function literal(value: JsonValue): Expression {
  return { kind: "literal", value };
}

function rectangle(x: number, y: number, width: number, height: number) {
  return { kind: "rectangle" as const, x, y, width, height };
}

function zone(
  id: string,
  name: string,
  type: ZoneDefinition["type"],
  shape: ZoneDefinition["shape"],
  grid?: { rows: number; columns: number },
): ZoneDefinition {
  return {
    id,
    name,
    type,
    ...(grid === undefined ? {} : { grid }),
    shape,
    host: { kind: "table" },
    perSeat: false,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
  };
}

function dieInstance(index: number): ComponentInstance {
  return {
    id: `die-${index + 1}`,
    definitionId: "die",
    zoneId: "dice",
    position: index,
    cell: { row: 0, column: index },
    state: null,
    owner: null,
    attributes: [],
    childZoneIds: [],
  };
}

function template(id: string, compiled: EffectNode): Project["effectTemplates"][number] {
  return {
    id,
    name: id,
    textPattern: "",
    parameters: {},
    workspace: {},
    compiled,
    sourceId: "source-rulebook",
  };
}

export function createDiceProject(): Project {
  const dice = Array.from({ length: 5 }, (_, index) => dieInstance(index));
  const diceZone: ZoneInstance = {
    id: "dice",
    definitionId: "dice-def",
    seatId: null,
    componentIds: dice.map((piece) => piece.id),
  };
  const reserveZone: ZoneInstance = {
    id: "reserve",
    definitionId: "reserve-def",
    seatId: null,
    componentIds: [],
  };
  const rollAll: EffectNode = {
    kind: "forEach",
    of: { kind: "components", zoneId: literal("dice") },
    do: { kind: "roll", componentId: { kind: "item" } },
  };
  const rollOthers: EffectNode = {
    kind: "forEach",
    of: { kind: "eventPayload", path: ["dice"] },
    do: { kind: "roll", componentId: { kind: "item" } },
  };
  return {
    id: "project-dice-fixture",
    name: "Dice fixture",
    description: "A neutral fixture for dice and piece choices.",
    table: { width: 600, height: 400, snapGrid: null },
    rulebook: {
      markdown: "# Dice fixture\n\nA neutral test project.\n",
      version: "1.0.0",
      sources: [
        {
          id: "source-rulebook",
          title: "Dice fixture rules",
          version: "1.0.0",
          kind: "rulebook",
        },
      ],
    },
    componentDefinitions: [
      {
        id: "die",
        type: "die",
        size: { width: 44, height: 44 },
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
      },
    ],
    cardLayouts: [],
    zoneDefinitions: [
      zone("dice-def", "Dice", "grid", rectangle(20, 30, 560, 180), { rows: 1, columns: 5 }),
      zone("reserve-def", "Reserve", "pool", rectangle(20, 240, 560, 100)),
    ],
    layouts: [
      {
        id: "dice-layout",
        name: "Dice layout",
        zones: [diceZone, reserveZone],
        components: dice,
        setupScript: [],
      },
    ],
    attributes: [],
    derivedValues: [],
    coreActions: [
      {
        id: "roll-all",
        name: "Roll",
        condition: literal(true),
        cost: literal(null),
        effectTemplateId: "roll-all-effect",
        sourceId: "source-rulebook",
        moves: [{ type: "custom.roll-all", label: "Roll", payload: {} }],
        budgetExempt: true,
      },
      {
        id: "roll-others",
        name: "Roll the others",
        condition: literal(true),
        cost: literal(null),
        effectTemplateId: "roll-others-effect",
        sourceId: "source-rulebook",
        moves: [
          {
            type: "custom.roll-others",
            label: "Roll the others",
            payload: {},
            select: {
              field: "dice",
              of: { kind: "components", zoneId: literal("dice") },
              minimum: literal(2),
              maximum: literal(5),
              initial: literal(["die-1", "die-2"]),
              label: "Roll",
            },
          },
        ],
        budgetExempt: true,
      },
    ],
    standingRules: [],
    phases: [],
    effectTemplates: [
      template("roll-all-effect", rollAll),
      template("roll-others-effect", rollOthers),
    ],
    vocabulary: [],
  };
}
