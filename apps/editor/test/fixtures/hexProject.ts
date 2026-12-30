import type {
  CellAddress,
  ComponentInstance,
  EffectNode,
  Project,
  ZoneDefinition,
  ZoneInstance,
} from "@web-bg/engine";
import { hexGridCells } from "../../src/table/hex.js";

export type HexFixtureMode = "empty" | "progress" | "chain" | "ended";

function rectangle(x: number, y: number, width: number, height: number) {
  return { kind: "rectangle" as const, x, y, width, height };
}

function zone(
  id: string,
  name: string,
  type: ZoneDefinition["type"],
  shape: ZoneDefinition["shape"],
  grid?: ZoneDefinition["grid"],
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

function token(id: string, colour: string, size: number): Project["componentDefinitions"][number] {
  return {
    id,
    type: "token",
    name: id === "red-counter" ? "Red counter" : "Blue counter",
    size: { width: size, height: size },
    appearance: { kind: "token", shape: "disc", color: colour, customShape: null },
    quantity: null,
    states: [],
    attributes: [],
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function piece(
  id: string,
  definitionId: string,
  zoneId: string,
  cell: CellAddress | null,
  position: number,
): ComponentInstance {
  return {
    id,
    definitionId,
    zoneId,
    position,
    cell,
    state: null,
    owner: null,
    attributes: [],
    childZoneIds: [],
  };
}

function template(
  id: string,
  compiled: EffectNode,
  parameters: Project["effectTemplates"][number]["parameters"] = {},
): Project["effectTemplates"][number] {
  return {
    id,
    name: id,
    textPattern: "",
    parameters,
    workspace: {},
    compiled,
    sourceId: "source-rulebook",
  };
}

function placeAction(): Project["coreActions"][number] {
  return {
    id: "place-counter",
    name: "Place a counter",
    condition: { kind: "literal", value: true },
    cost: { kind: "literal", value: null },
    sourceId: "source-rulebook",
    moves: [],
    generatedMoves: {
      of: { kind: "cells", zoneId: { kind: "literal", value: "board" } },
      move: {
        type: "component.move",
        label: "Place counter on {cell}",
        payload: {
          componentId: {
            kind: "at",
            of: { kind: "components", zoneId: { kind: "literal", value: "supply" } },
            index: { kind: "literal", value: -1 },
          },
          toZoneId: { kind: "literal", value: "board" },
          position: { kind: "literal", value: null },
          cell: { kind: "item" },
        },
      },
    },
    budgetExempt: true,
  };
}

function chainCells(size: number): CellAddress[] {
  return Array.from({ length: size }, (_, row) => ({ row, column: 0 }));
}

function addPiece(
  layout: Project["layouts"][number],
  zones: Map<string, ZoneInstance>,
  next: ComponentInstance,
): void {
  const zone = zones.get(next.zoneId);
  if (zone === undefined) throw new Error(`Missing fixture zone ${next.zoneId}`);
  next.position = zone.componentIds.length;
  zone.componentIds.push(next.id);
  layout.components.push(next);
}

function endedRules(project: Project, showScores: boolean): void {
  project.seatAttributes = [{ id: "points", name: "Points", type: "number", defaultValue: 0 }];
  const scoreSetup: EffectNode = {
    kind: "setAttribute",
    holder: { kind: "seat", seatId: { kind: "parameter", name: "seatId" } },
    attributeId: "points",
    value: { kind: "parameter", name: "points" },
  };
  project.effectTemplates.push(
    template("score-setup", scoreSetup, { seatId: null, points: 0 }),
    template("finish", { kind: "endGame", reason: "Chain complete" }),
  );
  const layout = project.layouts[0]!;
  layout.setupScript = [
    {
      id: "score-first",
      effectTemplateId: "score-setup",
      parameters: { seatId: "s1", points: 64 },
    },
    {
      id: "score-second",
      effectTemplateId: "score-setup",
      parameters: { seatId: "s2", points: 32 },
    },
    { id: "finish", effectTemplateId: "finish", parameters: {} },
  ];
  project.scoring = {
    sourceId: "source-rulebook",
    score: {
      kind: "attribute",
      holder: { kind: "seat", seatId: { kind: "item" } },
      attributeId: "points",
    },
    endReason: "Chain complete",
    showScores,
  };
}

/** A neutral fixture, never a registered sample. */
export function createHexProject(size: 7 | 11 = 7, mode: HexFixtureMode = "empty"): Project {
  const boardShape = rectangle(30, 30, size === 7 ? 500 : 560, size === 7 ? 400 : 430);
  const board = zone("board-def", "Board", "grid", boardShape, {
    rows: size,
    columns: size,
    cells: "hex",
  });
  const firstCell = hexGridCells(board, boardShape)[0];
  const counterSize = firstCell === undefined ? 18 : firstCell.box.width * 0.8;
  board.sides = {
    top: "#C2272D",
    bottom: "#C2272D",
    left: "#2457C5",
    right: "#2457C5",
  };
  board.cellNames = { rows: "numbers", columns: "letters", fromBottom: true };
  const supply = zone("supply-def", "Counters", "pool", rectangle(30, 480, 560, 80));
  const boardZone: ZoneInstance = {
    id: "board",
    definitionId: board.id,
    seatId: null,
    componentIds: [],
  };
  const supplyZone: ZoneInstance = {
    id: "supply",
    definitionId: supply.id,
    seatId: null,
    componentIds: [],
  };
  const layout: Project["layouts"][number] = {
    id: `hex-layout-${size}`,
    name: `${size} by ${size}`,
    zones: [boardZone, supplyZone],
    components: [],
    setupScript: [],
  };
  const zones = new Map([
    [boardZone.id, boardZone],
    [supplyZone.id, supplyZone],
  ]);
  const add = (
    id: string,
    definitionId: string,
    zoneId: string,
    cell: CellAddress | null = null,
  ): void => {
    addPiece(layout, zones, piece(id, definitionId, zoneId, cell, 0));
  };
  if (mode === "empty") {
    add("red-supply-1", "red-counter", "supply");
    add("blue-supply-1", "blue-counter", "supply");
  } else if (mode === "progress") {
    add("red-board-1", "red-counter", "board", { row: 0, column: 0 });
    add("red-board-2", "red-counter", "board", { row: 1, column: 1 });
    add("blue-board-1", "blue-counter", "board", { row: 3, column: 3 });
    add("blue-board-2", "blue-counter", "board", { row: 4, column: 2 });
    add("red-supply-1", "red-counter", "supply");
    add("blue-supply-1", "blue-counter", "supply");
  } else {
    for (const [index, cell] of chainCells(size).entries()) {
      add(`red-chain-${index + 1}`, "red-counter", "board", cell);
    }
    add("blue-board-1", "blue-counter", "board", { row: size - 1, column: size - 1 });
    add("red-supply-1", "red-counter", "supply");
    add("blue-supply-1", "blue-counter", "supply");
  }
  const project: Project = {
    id: `project-hex-fixture-${size}-${mode}`,
    name: `Hex fixture ${size}`,
    description: "A neutral six-sided grid fixture.",
    table: { width: 650, height: 600, snapGrid: null },
    rulebook: {
      markdown: "# Hex fixture\n\nA neutral test project.\n",
      version: "1.0.0",
      sources: [
        {
          id: "source-rulebook",
          title: "Hex fixture rules",
          version: "1.0.0",
          kind: "rulebook",
        },
      ],
    },
    componentDefinitions: [
      token("red-counter", "#C2272D", counterSize),
      token("blue-counter", "#2457C5", counterSize),
    ],
    cardLayouts: [],
    zoneDefinitions: [board, supply],
    layouts: [layout],
    attributes: [],
    derivedValues:
      mode === "chain" || mode === "ended"
        ? [
            {
              id: "winning-chain",
              name: "Winning chain",
              formula: { kind: "literal", value: chainCells(size) },
              sourceId: "source-rulebook",
              highlight: { zoneId: board.id },
            },
          ]
        : [],
    coreActions: [placeAction()],
    standingRules: [],
    phases: [],
    effectTemplates: [],
    vocabulary: [],
  };
  if (mode === "ended" || mode === "chain") endedRules(project, mode === "ended");
  return project;
}
