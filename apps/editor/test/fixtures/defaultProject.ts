import type {
  CardFace,
  CardRegionDefinition,
  CellAddress,
  ComponentDefinition,
  ComponentInstance,
  DieFace,
  Project,
  ZoneAdjacency,
  ZoneDefinition,
  ZoneInstance,
} from "@web-bg/engine";

const cardLayoutId = "card-layout-standard";

function region(
  id: string,
  kind: CardRegionDefinition["kind"],
  x: number,
  y: number,
  width: number,
  height: number,
  fieldAttributeId: string | null = null,
): CardRegionDefinition {
  return { id, kind, x, y, width, height, fieldAttributeId };
}

function cardFace(front: boolean): CardFace {
  return front
    ? {
        layoutId: cardLayoutId,
        title: "Café 東京",
        text: "保持 é\nSecond line",
        image: null,
        icons: ["icon-sword"],
        fields: { rank: 7, active: true, note: null },
      }
    : {
        layoutId: cardLayoutId,
        title: "Verso",
        text: " Dos ",
        image: "card-back.png",
        icons: [],
        fields: {},
      };
}

function icon(id: string): ComponentDefinition["icons"][number] {
  return { id, name: id, effectTemplateId: null, actionId: null, parameters: {} };
}

function component(
  id: string,
  type: ComponentDefinition["type"],
  size: ComponentDefinition["size"],
  appearance: NonNullable<ComponentDefinition["appearance"]>,
  icons: ComponentDefinition["icons"] = [],
  attributes: ComponentDefinition["attributes"] = [],
): ComponentDefinition {
  return {
    id,
    type,
    size,
    appearance,
    quantity: null,
    states: [],
    attributes,
    icons,
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function dieFaces(): DieFace[] {
  return Array.from({ length: 6 }, (_, index) => {
    const value = index + 1;
    return {
      id: `face-${value}`,
      text: value === 1 ? "1 ❄" : String(value),
      icon: value === 1 ? "icon-snow" : null,
      value,
    };
  });
}

function rectangle(x: number, y: number, width: number, height: number): ZoneDefinition["shape"] {
  return { kind: "rectangle", x, y, width, height };
}

function adjacency(id: string, zoneId: string, targetZoneId: string): ZoneAdjacency {
  return { id, zoneId, targetZoneId, kind: "zone", derivedValueId: null };
}

function zone(
  id: string,
  type: ZoneDefinition["type"],
  shape: ZoneDefinition["shape"],
  host: ZoneDefinition["host"],
  perSeat = false,
  visibility: ZoneDefinition["visibility"] = "public",
  links: ZoneDefinition["adjacency"] = [],
): ZoneDefinition {
  return {
    id,
    name: id,
    type,
    shape,
    host,
    perSeat,
    roleGranted: null,
    visibility,
    owner: null,
    adjacency: links,
  };
}

function layoutZone(id: string, componentIds: string[] = []): ZoneInstance {
  return { id, definitionId: id, seatId: null, componentIds };
}

function instance(
  id: string,
  zoneId: string,
  owner: string | null = null,
  cell: CellAddress | null = null,
  childZoneIds: string[] = [],
): ComponentInstance {
  return {
    id,
    definitionId: id,
    zoneId,
    position: 0,
    cell,
    state: null,
    owner,
    attributes: [],
    childZoneIds,
  };
}

export { createDefaultSeats } from "../../src/project.js";
import { createWorkspaceStateFromProject } from "../../src/workspaceState.js";

export function createDefaultWorkspaceState() {
  return createWorkspaceStateFromProject(createDefaultProject());
}

export function createDefaultProject(): Project {
  return {
    id: "project-default",
    name: "Untitled project",
    description: "A generic project for editing and local play.",
    table: { width: 600, height: 400, snapGrid: null },
    rulebook: {
      markdown: "# Untitled project\n\nGeneric rules.\n",
      version: "1.0.0",
      sources: [
        {
          id: "source-rulebook",
          title: "Untitled project rulebook",
          version: "1.0.0",
          kind: "rulebook",
        },
      ],
    },
    componentDefinitions: [
      component(
        "board",
        "board",
        { width: 300, height: 200 },
        { kind: "board", image: "board.png" },
      ),
      component(
        "card",
        "card",
        { width: 63.5, height: 88 },
        { kind: "card", front: cardFace(true), back: cardFace(false) },
        [icon("icon-sword")],
        [
          { id: "rank", name: "Rank", type: "number", defaultValue: 1 },
          { id: "active", name: "Active", type: "boolean", defaultValue: true },
          { id: "note", name: "Note", type: "json", defaultValue: null },
        ],
      ),
      component(
        "token",
        "token",
        { width: 20, height: 20 },
        {
          kind: "token",
          shape: "custom",
          color: "green",
          customShape: [
            { x: 0, y: 0 },
            { x: 20, y: 0 },
            { x: 10, y: 20 },
          ],
        },
      ),
      component(
        "die",
        "die",
        { width: 20, height: 20 },
        { kind: "die", sideCount: 6, faces: dieFaces() },
        [icon("icon-snow")],
      ),
    ],
    cardLayouts: [
      {
        id: cardLayoutId,
        name: "Standard card",
        regions: [
          region("region-title", "title", 2, 2, 59, 8),
          region("region-text", "text", 2, 12, 59, 28),
          region("region-icon", "icon", 2, 42, 8, 8),
          region("region-image", "image", 12, 42, 49, 40),
          region("region-rank", "field", 2, 82, 18, 4, "rank"),
          region("region-active", "field", 22, 82, 18, 4, "active"),
          region("region-note", "field", 42, 82, 19, 4, "note"),
        ],
      },
    ],
    zoneDefinitions: [
      zone("pool", "pool", rectangle(10, 10, 300, 200), { kind: "table" }, false, "public", [
        adjacency("pool-stack", "pool", "stack"),
        adjacency("pool-hand", "pool", "hand"),
      ]),
      zone("stack", "stack", rectangle(320, 10, 100, 80), { kind: "table" }),
      zone("hand", "hand", rectangle(10, 220, 180, 100), { kind: "table" }, true, "owner-only"),
      zone("grid", "grid", rectangle(320, 110, 150, 150), { kind: "table" }),
      zone(
        "board-pool",
        "pool",
        rectangle(20, 20, 100, 100),
        { kind: "board", componentId: "board" },
        false,
        "public",
        [adjacency("board-pool-pool", "board-pool", "pool")],
      ),
    ],
    layouts: [
      {
        id: "layout-default",
        name: "Default layout",
        zones: [
          layoutZone("pool", ["board"]),
          layoutZone("stack"),
          layoutZone("hand", ["card"]),
          layoutZone("grid", ["die"]),
          layoutZone("board-pool", ["token"]),
        ],
        components: [
          instance("board", "pool", null, null, ["board-pool"]),
          instance("card", "hand", "s1"),
          instance("token", "board-pool"),
          instance("die", "grid", null, { row: 0, column: 0 }),
        ],
        setupScript: [],
      },
    ],
    attributes: [],
    derivedValues: [],
    coreActions: [],
    standingRules: [],
    phases: [],
    effectTemplates: [],
    vocabulary: [],
  };
}
