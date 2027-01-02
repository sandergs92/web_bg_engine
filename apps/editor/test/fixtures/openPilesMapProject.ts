import type {
  ComponentDefinition,
  ComponentInstance,
  CoreActionMove,
  Expression,
  Point,
  Project,
  SeatId,
  ZoneDefinition,
  ZoneShape,
} from "@web-bg/engine";
import { createDefaultProject } from "./defaultProject.js";

function literal(value: unknown): Expression {
  return { kind: "literal", value } as Expression;
}

function rectangle(x: number, y: number, width: number, height: number): ZoneShape {
  return { kind: "rectangle", x, y, width, height };
}

function zone(
  id: string,
  name: string,
  type: ZoneDefinition["type"],
  shape: ZoneShape,
  perSeat = false,
  visibility: ZoneDefinition["visibility"] = "public",
): ZoneDefinition {
  return {
    id,
    name,
    type,
    shape,
    host: { kind: "table" },
    perSeat,
    roleGranted: null,
    visibility,
    owner: null,
    adjacency: [],
  };
}

function instance(
  id: string,
  definitionId: string,
  zoneId: string,
  owner: SeatId | null,
  position: number,
): ComponentInstance {
  return {
    id,
    definitionId,
    zoneId,
    position,
    cell: null,
    state: null,
    owner,
    attributes: [],
    childZoneIds: [],
  };
}

function move(componentId: string, toZoneId: string): CoreActionMove {
  return {
    type: "component.move",
    payload: {
      componentId: literal(componentId),
      toZoneId: literal(toZoneId),
      position: literal(null),
      cell: literal(null),
    },
  };
}

function cardDefinition(base: ComponentDefinition, id: string, name: string): ComponentDefinition {
  const card = structuredClone(base);
  card.id = id;
  card.name = name;
  card.states = [];
  if (card.appearance?.kind === "card") {
    const shortName = (name === "Public card" ? "Pub" : name)
      .replace("Lower one ", "Low 1 ")
      .replace("Lower two ", "Low 2 ")
      .replace("Player ", "P");
    card.appearance.front.title = shortName;
    card.appearance.front.text = `${name} front`;
    card.appearance.front.fields = {};
    card.appearance.back.title = "Card back";
    card.appearance.back.text = "Public back";
  }
  return card;
}

function tokenDefinition(
  base: ComponentDefinition,
  id: string,
  name: string,
  color: string,
  shape: "disc" | "meeple" = "meeple",
): ComponentDefinition {
  return {
    ...structuredClone(base),
    id,
    name,
    type: "token",
    size: { width: 48, height: 48 },
    appearance: { kind: "token", shape, color, customShape: null },
    states: [],
    attributes: [],
    icons: [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

const ROW_Y = [0, 170, 360, 560];
const GLOBAL_X = [0, 100, 200, 350, 500];

interface MapCell {
  row: number;
  start: number;
  end: number;
}

function verticalPoint(row: number, column: number, middle = false, yRow = row): Point {
  const offset = ((column * 29) % 37) - 18;
  return {
    x: GLOBAL_X[column]! + offset,
    y: middle ? (ROW_Y[row]! + ROW_Y[row + 1]!) / 2 : ROW_Y[yRow]!,
  };
}

function horizontalPoint(row: number, column: number, yRow = row): Point {
  const left = verticalPoint(row, column, false, yRow);
  const right = verticalPoint(row, column + 1, false, yRow);
  return {
    x: (left.x + right.x) / 2 + (column === 0 ? (yRow % 2 === 0 ? 8 : -8) : 0),
    y: ROW_Y[yRow]! + (column === 0 ? (yRow % 2 === 0 ? 6 : -6) : 0),
  };
}

function edgePoints(row: number, start: number, end: number, yRow: number): Point[] {
  const points: Point[] = [];
  for (let column = start; column <= end; column += 1) {
    if (column > start && (end - start === 1 || column < end)) {
      points.push(horizontalPoint(row, column - 1, yRow));
    }
    points.push(verticalPoint(row, column, false, yRow));
  }
  return points;
}

function mapPolygon(cell: MapCell): ZoneShape {
  const top = edgePoints(cell.row, cell.start, cell.end, cell.row);
  const bottom = edgePoints(cell.row, cell.start, cell.end, cell.row + 1);
  const points = [
    ...top,
    verticalPoint(cell.row, cell.end, true),
    ...bottom.reverse(),
    ...(cell.end - cell.start === 1 ? [verticalPoint(cell.row, cell.start, true)] : []),
  ];
  return {
    kind: "polygon",
    points: points.map((point) => ({ x: point.x + 30, y: point.y + 40 })),
  };
}

function followerCounts(total: number): [number, number, number] {
  const red = Math.ceil(total / 3);
  const blue = Math.floor(total / 3);
  return [red, blue, total - red - blue];
}

/** A game-independent open-pile and map proof project, with no sample data. */
export function createOpenPilesMapProject(count = 2): Project {
  const project = structuredClone(createDefaultProject());
  const baseCard = project.componentDefinitions.find((definition) => definition.id === "card");
  const baseToken = project.componentDefinitions.find((definition) => definition.id === "token");
  if (baseCard === undefined || baseToken === undefined) throw new Error("Missing card fixture");
  for (const face of project.cardLayouts ?? []) {
    face.regions = face.regions.filter((region) => region.kind !== "field");
    for (const region of face.regions) {
      if (region.kind === "title") {
        region.height = 14;
        region.style = { size: 8, weight: "bold", align: "left", valign: "top" };
      }
      if (region.kind === "text") {
        region.y = 18;
        region.height = 22;
      }
    }
  }
  project.name = `Open piles map fixture ${count}`;
  project.table = { width: 1000, height: 620, snapGrid: null };
  project.seatRange = { minimum: count, maximum: count };
  project.attributes = [];
  project.seatAttributes = [];
  project.derivedValues = [];
  project.phases = [];
  project.standingRules = [];
  project.effectTemplates = [];

  const followerDefinitions = [
    tokenDefinition(baseToken, "follower-red", "Red follower", "red"),
    tokenDefinition(baseToken, "follower-blue", "Blue follower", "blue"),
    tokenDefinition(baseToken, "follower-green", "Green follower", "green"),
  ];
  const disc = tokenDefinition(baseToken, "control-disc", "Control disc", "purple", "disc");
  disc.size = { width: 40, height: 40 };
  const cardDefinitions: ComponentDefinition[] = [];
  const components: ComponentInstance[] = [];
  let position = 0;
  const add = (
    id: string,
    definitionId: string,
    zoneId: string,
    owner: SeatId | null = null,
  ): void => {
    components.push(instance(id, definitionId, zoneId, owner, position));
    position += 1;
  };

  const cells: MapCell[] = [
    { row: 2, start: 0, end: 2 },
    { row: 0, start: 0, end: 1 },
    { row: 0, start: 1, end: 3 },
    { row: 0, start: 3, end: 4 },
    { row: 1, start: 0, end: 2 },
    { row: 1, start: 2, end: 3 },
    { row: 1, start: 3, end: 4 },
    { row: 2, start: 2, end: 4 },
  ];
  const regions = cells.map((cell, index) => {
    const region = zone(`area-${index + 1}`, `A${index + 1}`, "pool", mapPolygon(cell));
    region.stackEqual = true;
    return region;
  });
  const byPosition = new Map(
    cells.map((cell, index) => [`${cell.row}:${cell.start}`, regions[index]!]),
  );
  for (const [index, cell] of cells.entries()) {
    const region = regions[index]!;
    for (const [row, column] of [
      [cell.row, cell.end],
      [cell.row + 1, cell.start],
    ]) {
      const target = byPosition.get(`${row}:${column}`);
      if (target === undefined) continue;
      region.adjacency.push({
        id: `border-${region.id}-${target.id}`,
        zoneId: region.id,
        targetZoneId: target.id,
        kind: "zone",
        derivedValueId: null,
      });
    }
  }

  for (const [index, region] of regions.entries()) {
    if (index === 0) {
      for (const definition of followerDefinitions) {
        for (let copy = 0; copy < 10; copy += 1) {
          add(`${region.id}-${definition.id}-${copy}`, definition.id, region.id);
        }
      }
      add("area-1-control-disc", disc.id, region.id);
      continue;
    }
    if (index === 1) {
      add("area-2-control-disc", disc.id, region.id);
      continue;
    }
    const counts = followerCounts(index === 4 ? 4 : index + 2);
    for (const [definitionIndex, definition] of followerDefinitions.entries()) {
      for (let copy = 0; copy < (counts[definitionIndex] ?? 0); copy += 1) {
        add(`${region.id}-${definition.id}-${copy}`, definition.id, region.id);
      }
    }
  }
  const publicCard = cardDefinition(baseCard, "public-card", "Public card");
  cardDefinitions.push(publicCard);
  const pub = zone("pub", "Pub", "pool", rectangle(250, 100, 70, 100));
  add(publicCard.id, publicCard.id, pub.id);

  const court = zone("court", "Court", "pool", rectangle(570, 60, 100, 70), true);
  court.stackEqual = true;
  court.otherPlaces = [
    { x: 680, y: 60, width: 100, height: 70 },
    { x: 790, y: 60, width: 100, height: 70 },
    { x: 900, y: 60, width: 100, height: 70 },
  ];
  const discard = zone(
    "discard",
    "Discard",
    "stack",
    rectangle(570, 280, 100, 100),
    true,
    "owner-only",
  );
  discard.topVisible = true;
  discard.otherPlaces = [
    { x: 680, y: 280, width: 100, height: 100 },
    { x: 790, y: 280, width: 100, height: 100 },
    { x: 900, y: 280, width: 100, height: 100 },
  ];
  const hand = zone("hand", "Hand", "hand", rectangle(570, 450, 430, 60), true, "owner-only");
  project.zoneDefinitions = [...regions, pub, court, discard, hand];

  const moves: CoreActionMove[] = [];
  for (let seatIndex = 0; seatIndex < count; seatIndex += 1) {
    const seat = `s${seatIndex + 1}` as SeatId;
    const playerName = `Player ${seatIndex + 1}`;
    const lowerOne = cardDefinition(baseCard, `lower-one-${seat}`, `Lower one ${playerName}`);
    const lowerTwo = cardDefinition(baseCard, `lower-two-${seat}`, `Lower two ${playerName}`);
    const top = cardDefinition(baseCard, `top-${seat}`, `Top ${playerName}`);
    const handCard = cardDefinition(baseCard, `hand-card-${seat}`, `Hand ${playerName}`);
    cardDefinitions.push(lowerOne, lowerTwo, top, handCard);
    add(lowerOne.id, lowerOne.id, "discard", seat);
    add(lowerTwo.id, lowerTwo.id, "discard", seat);
    add(top.id, top.id, "discard", seat);
    add(handCard.id, handCard.id, "hand", seat);
    add(`court-red-${seat}`, followerDefinitions[0]!.id, "court", seat);
    add(`court-blue-${seat}`, followerDefinitions[1]!.id, "court", seat);
    moves.push(
      move(publicCard.id, `discard::${seat}`),
      move(top.id, regions[0]!.id),
      move(lowerOne.id, regions[0]!.id),
      move(handCard.id, `discard::${seat}`),
    );
  }
  project.componentDefinitions = [...followerDefinitions, disc, ...cardDefinitions];
  project.layouts = [
    {
      id: "open-piles-map-layout",
      name: "Open piles map",
      zones: [
        ...regions.map((region) => ({
          id: region.id,
          definitionId: region.id,
          seatId: null,
          componentIds: components
            .filter((component) => component.zoneId === region.id)
            .map((component) => component.id),
        })),
        {
          id: pub.id,
          definitionId: pub.id,
          seatId: null,
          componentIds: [publicCard.id],
        },
        {
          id: court.id,
          definitionId: court.id,
          seatId: null,
          componentIds: components
            .filter((component) => component.zoneId === court.id)
            .map((component) => component.id),
        },
        {
          id: discard.id,
          definitionId: discard.id,
          seatId: null,
          componentIds: components
            .filter((component) => component.zoneId === discard.id)
            .map((component) => component.id),
        },
        {
          id: hand.id,
          definitionId: hand.id,
          seatId: null,
          componentIds: components
            .filter((component) => component.zoneId === hand.id)
            .map((component) => component.id),
        },
      ],
      components,
      setupScript: [],
    },
  ];
  project.coreActions = [
    {
      id: "move-proof-pieces",
      name: "Move proof pieces",
      condition: literal(true),
      cost: literal(null),
      moves,
      effectTemplateId: null,
      budgetExempt: true,
      sourceId: "source-rulebook",
    },
  ];
  return project;
}
