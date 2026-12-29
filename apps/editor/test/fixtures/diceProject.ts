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

function seatAttribute(id: string, name: string): NonNullable<Project["seatAttributes"]>[number] {
  return { id, name, type: "number", defaultValue: null, optional: true };
}

function seatValue(id: string): Expression {
  return {
    kind: "attribute",
    holder: { kind: "seat", seatId: { kind: "item" } },
    attributeId: id,
  };
}

function nullableSeatValue(id: string): Expression {
  return {
    kind: "if",
    condition: { kind: "neq", args: [seatValue(id), literal(null)] },
    then: seatValue(id),
    else: literal(null),
  };
}

function derived(id: string, formula: Expression, name = id): Project["derivedValues"][number] {
  return { id, name, formula, sourceId: "source-rulebook", perSeat: true };
}

const scoreRows = [
  { id: "ones", label: "Ones", value: 1, kind: "value" },
  { id: "twos", label: "Twos", value: 2, kind: "attribute" },
  { id: "fours", label: "Fours", value: 4, kind: "value" },
  { id: "sixes", label: "Sixes", value: 6, kind: "attribute" },
] as const;

function scoreTotal(): Expression {
  const present = scoreRows.map((row) => ({
    kind: "neq" as const,
    args: [seatValue(row.id), literal(null)] as [Expression, Expression],
  }));
  const values = scoreRows.map((row): Expression => ({
    kind: "if",
    condition: { kind: "neq", args: [seatValue(row.id), literal(null)] },
    then: seatValue(row.id),
    else: literal(0),
  }));
  const sum = values
    .slice(1)
    .reduce<Expression>((total, value) => ({ kind: "add", args: [total, value] }), values[0]!);
  return {
    kind: "if",
    condition: { kind: "or", args: present },
    then: sum,
    else: literal(null),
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
  const scoreAttributes = scoreRows.map((row) => seatAttribute(row.id, row.label));
  const scoreDerived = [
    ...scoreRows
      .filter((row) => row.kind === "value")
      .map((row) => derived(row.id, nullableSeatValue(row.id), row.label)),
    ...scoreRows.map((row) =>
      derived(`${row.id}-preview`, literal(row.value), `${row.label} preview`),
    ),
    derived("total", scoreTotal(), "Total"),
  ];
  const scoreActions = scoreRows.map((row) => ({
    id: `score-${row.id}`,
    name: `Score ${row.label}`,
    condition: literal(true),
    cost: literal(null),
    effectTemplateId: `score-${row.id}-effect`,
    sourceId: "source-rulebook",
    moves: [
      {
        type: `custom.score-${row.id}`,
        label: `Score ${row.label}`,
        payload: {},
      },
    ],
    budgetExempt: true,
  }));
  const scoreTemplates = scoreRows.map((row) =>
    template(`score-${row.id}-effect`, {
      kind: "setAttribute",
      holder: { kind: "seat", seatId: { kind: "eventActor" } },
      attributeId: row.id,
      value: literal(row.value),
    }),
  );
  return {
    id: "project-dice-fixture",
    name: "Dice fixture",
    description: "A neutral fixture for dice and piece choices.",
    table: { width: 600, height: 650, snapGrid: null },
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
      zone("reserve-def", "Reserve", "pool", rectangle(20, 240, 560, 80)),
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
    seatAttributes: scoreAttributes,
    derivedValues: scoreDerived,
    coreActions: [
      ...scoreActions,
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
      ...scoreTemplates,
      template("roll-all-effect", rollAll),
      template("roll-others-effect", rollOthers),
    ],
    sheets: [
      {
        id: "score-sheet",
        name: "Score sheet",
        shape: rectangle(20, 350, 560, 280),
        rows: [
          { id: "score-heading", kind: "heading", label: "Score" },
          ...scoreRows.map((row) => ({
            id: row.id,
            kind: "line" as const,
            label: row.label,
            ...(row.kind === "value" ? { valueId: row.id } : { attributeId: row.id }),
            previewId: `${row.id}-preview`,
            actionId: `score-${row.id}`,
          })),
          { id: "total", kind: "total", label: "Total", valueId: "total" },
        ],
      },
    ],
    vocabulary: [],
  };
}
