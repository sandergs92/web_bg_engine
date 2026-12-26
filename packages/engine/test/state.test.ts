import { describe, expect, it } from "vitest";

import { initializeGame } from "../src/index.js";
import type {
  CellAddress,
  ComponentDefinition,
  ComponentInstance,
  ComponentType,
  Project,
  Seat,
  ZoneDefinition,
} from "../src/types.js";

function componentDefinition(
  id: string,
  type: ComponentType,
  quantity: number | null,
): ComponentDefinition {
  return {
    id,
    type,
    size: { width: 10, height: 10 },
    quantity,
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
  type: ZoneDefinition["type"],
  host: ZoneDefinition["host"],
  perSeat = false,
): ZoneDefinition {
  return {
    id,
    name: id,
    type,
    shape: { kind: "rectangle", x: 0, y: 0, width: 20, height: 20 },
    host,
    perSeat,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
  };
}

function componentInstance(
  id: string,
  definitionId: string,
  zoneId: string,
  owner: string | null = null,
  cell: CellAddress | null = null,
  childZoneIds: string[] = [],
): ComponentInstance {
  return {
    id,
    definitionId,
    zoneId,
    position: 0,
    cell,
    state: null,
    owner,
    attributes: [],
    childZoneIds,
  };
}

function makeProject(): Project {
  const table = zoneDefinition("table-def", "stack", { kind: "table" });
  table.adjacency.push({
    id: "table-hand-adjacency",
    zoneId: "table-def",
    targetZoneId: "hand-def",
    kind: "zone",
    derivedValueId: null,
  });

  return {
    id: "project",
    name: "Test project",
    description: "Layout instantiation fixture",
    table: {
      width: 200,
      height: 100,
      snapGrid: { width: 10, height: 10 },
    },
    rulebook: {
      markdown: "# Rules",
      version: "1",
      sources: [{ id: "source-rulebook", title: "Rulebook", version: "1", kind: "rulebook" }],
    },
    componentDefinitions: [
      componentDefinition("board-def", "board", 1),
      componentDefinition("card-def", "card", 1),
      componentDefinition("token-def", "token", null),
    ],
    zoneDefinitions: [
      table,
      zoneDefinition("board-child-def", "pool", {
        kind: "board",
        componentId: "board",
      }),
      zoneDefinition("card-child-def", "pool", {
        kind: "component",
        componentId: "card",
      }),
      zoneDefinition("hand-def", "hand", { kind: "table" }, true),
      zoneDefinition("grid-def", "grid", { kind: "table" }),
    ],
    layouts: [
      {
        id: "layout",
        name: "Starting layout",
        zones: [
          {
            id: "table",
            definitionId: "table-def",
            seatId: null,
            componentIds: ["board"],
          },
          {
            id: "board-child",
            definitionId: "board-child-def",
            seatId: null,
            componentIds: ["token"],
          },
          {
            id: "card-child",
            definitionId: "card-child-def",
            seatId: null,
            componentIds: [],
          },
          {
            id: "hand",
            definitionId: "hand-def",
            seatId: null,
            componentIds: ["card"],
          },
          {
            id: "grid",
            definitionId: "grid-def",
            seatId: null,
            componentIds: ["grid-token"],
          },
        ],
        components: [
          componentInstance("board", "board-def", "table", null, null, [
            "board-child",
          ]),
          componentInstance("card", "card-def", "hand", "s1", null, [
            "card-child",
          ]),
          componentInstance("token", "token-def", "board-child"),
          componentInstance("grid-token", "token-def", "grid", null, {
            row: 0,
            column: 0,
          }),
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

function makeSeats(): Seat[] {
  return [
    { id: "s1", kind: "human", displayName: "One", attributes: [] },
    { id: "s2", kind: "bot", displayName: "Two", attributes: [] },
  ];
}

function layoutOf(project: Project) {
  const layout = project.layouts[0];
  if (layout === undefined) {
    throw new Error("Fixture layout is missing");
  }
  return layout;
}

function componentOf(project: Project, id: string): ComponentInstance {
  const component = layoutOf(project).components.find(
    (candidate) => candidate.id === id,
  );
  if (component === undefined) {
    throw new Error(`Fixture component ${id} is missing`);
  }
  return component;
}

function throughJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("initializeGame", () => {
  it("is deterministic, deeply clones inputs, and survives JSON round-trips", () => {
    const project = makeProject();
    const seats = makeSeats();
    const projectBefore = throughJson(project);
    const seatsBefore = throughJson(seats);

    const first = initializeGame(project, "layout", seats, 42);
    const second = initializeGame(project, "layout", seats, 42);

    expect(first).toEqual(second);
    expect(project).toEqual(projectBefore);
    expect(seats).toEqual(seatsBefore);
    expect(first.state.project).not.toBe(project);
    expect(first.state.seats).not.toBe(seats);
    expect(throughJson(first.state)).toEqual(first.state);
    expect(throughJson(first.events)).toEqual(first.events);

    // Changing the inputs afterwards must not reach the returned state.
    const returned = throughJson(first);
    project.name = "Changed project";
    project.layouts[0]!.zones[0]!.componentIds.push("changed");
    seats[0]!.displayName = "Changed seat";
    expect(first).toEqual(returned);
  });

  it("expands shared and per-seat zones and resolves owner placements", () => {
    const result = initializeGame(makeProject(), "layout", makeSeats(), 7);
    const { zones, components } = result.state;

    expect(zones.map((zone) => zone.id)).toEqual([
      "table",
      "board-child",
      "card-child",
      "hand::s1",
      "hand::s2",
      "grid",
    ]);
    expect(zones.find((zone) => zone.id === "hand::s1")).toMatchObject({
      definitionId: "hand-def",
      seatId: "s1",
      componentIds: ["card"],
    });
    expect(zones.find((zone) => zone.id === "hand::s2")).toMatchObject({
      definitionId: "hand-def",
      seatId: "s2",
      componentIds: [],
    });
    expect(zones.find((zone) => zone.id === "table")?.seatId).toBeNull();
    expect(components.find((component) => component.id === "card")?.zoneId).toBe(
      "hand::s1",
    );
    expect(
      components.find((component) => component.id === "board")?.childZoneIds,
    ).toEqual(["board-child"]);
    expect(components.find((component) => component.id === "card")?.childZoneIds).toEqual([
      "card-child",
    ]);
    expect(result.state.generator).toEqual({
      algorithm: "mulberry32",
      seed: 7,
      state: 7,
    });
  });

  it("routes multiple per-seat placements and expands hosted per-seat children", () => {
    const project = makeProject();
    project.componentDefinitions.find(
      (definition) => definition.id === "card-def",
    )!.quantity = 2;
    const layout = layoutOf(project);
    layout.components.push(
      componentInstance("card-2", "card-def", "hand", "s2"),
    );
    layout.zones.find((zone) => zone.id === "hand")!.componentIds.push("card-2");
    project.zoneDefinitions.push(
      zoneDefinition("card-hand-def", "hand", {
        kind: "component",
        componentId: "card",
      }, true),
    );
    layout.zones.push({
      id: "card-hand",
      definitionId: "card-hand-def",
      seatId: null,
      componentIds: [],
    });
    componentOf(project, "card").childZoneIds.push("card-hand");

    const result = initializeGame(project, "layout", makeSeats(), 7);
    expect(
      result.state.zones.find((zone) => zone.id === "hand::s1")?.componentIds,
    ).toEqual(["card"]);
    expect(
      result.state.zones.find((zone) => zone.id === "hand::s2")?.componentIds,
    ).toEqual(["card-2"]);
    expect(
      result.state.components.find((component) => component.id === "card")
        ?.childZoneIds,
    ).toEqual(["card-child", "card-hand::s1", "card-hand::s2"]);
  });

  it("preserves nested host and adjacency definition metadata", () => {
    const project = makeProject();
    const result = initializeGame(project, "layout", makeSeats(), 7);

    expect(result.state.project).toEqual(project);
    expect(
      result.state.project.zoneDefinitions.find(
        (definition) => definition.id === "board-child-def",
      )?.host,
    ).toEqual({ kind: "board", componentId: "board" });
    expect(
      result.state.project.zoneDefinitions.find(
        (definition) => definition.id === "table-def",
      )?.adjacency,
    ).toEqual(project.zoneDefinitions[0]?.adjacency);
    expect(result.state.layoutId).toBe("layout");
    expect(result.state.phasePointer).toBeNull();
    expect(result.state.attributes).toEqual([]);
    expect(result.state.modifiers).toEqual([]);
    expect(result.state.pendingDecision).toBeNull();
    expect(result.state.openWindows).toEqual([]);
  });

  it("emits the public initialization event and sequence metadata", () => {
    const result = initializeGame(makeProject(), "layout", makeSeats(), 123);

    expect(result.events).toEqual([
      {
        sequence: 1,
        actor: null,
        type: "game.initialized",
        cause: {
          moveId: null,
          clauseId: null,
          effectId: null,
          parentSequence: null,
        },
        payload: { layoutId: "layout", seed: 123 },
        visibility: "public",
        viewers: [],
      },
    ]);
    expect(result.state.sequence).toEqual({
      nextEventSequence: 2,
      nextMoveSequence: 1,
    });
  });

  it("rejects unknown layouts and definition references", () => {
    const project = makeProject();
    const seats = makeSeats();
    expect(() => initializeGame(project, "missing", seats, 1)).toThrow(
      /unknown layout/i,
    );

    const badZone = makeProject();
    layoutOf(badZone).zones[0]!.definitionId = "missing-zone-def";
    expect(() => initializeGame(badZone, "layout", seats, 1)).toThrow(
      /unknown zone definition/i,
    );

    const badComponent = makeProject();
    layoutOf(badComponent).components[0]!.definitionId = "missing-component-def";
    expect(() => initializeGame(badComponent, "layout", seats, 1)).toThrow(
      /unknown component definition/i,
    );
  });

  it("rejects unknown initial component states", () => {
    const valid = makeProject();
    valid.componentDefinitions.find(
      (definition) => definition.id === "card-def",
    )!.states.push({ id: "face-up", name: "Face up" });
    componentOf(valid, "card").state = "face-up";
    expect(() =>
      initializeGame(valid, "layout", makeSeats(), 1),
    ).not.toThrow();

    const invalid = makeProject();
    componentOf(invalid, "card").state = "missing";
    expect(() =>
      initializeGame(invalid, "layout", makeSeats(), 1),
    ).toThrow(/unknown state/i);
  });

  it("rejects malformed adjacency kind and reference combinations", () => {
    const nullDerived = makeProject();
    const nullDerivedLink = nullDerived.zoneDefinitions[0]!.adjacency[0]!;
    nullDerivedLink.kind = "derived";
    nullDerivedLink.derivedValueId = null;
    expect(() =>
      initializeGame(nullDerived, "layout", makeSeats(), 1),
    ).toThrow(/requires a derived value/i);

    const unknownTarget = makeProject();
    unknownTarget.derivedValues.push({
      id: "derived",
      name: "Derived",
      formula: { kind: "literal", value: null },
      sourceId: "source-rulebook",
    });
    const unknownTargetLink = unknownTarget.zoneDefinitions[0]!.adjacency[0]!;
    unknownTargetLink.kind = "derived";
    unknownTargetLink.derivedValueId = "derived";
    unknownTargetLink.targetZoneId = "missing-target";
    expect(() =>
      initializeGame(unknownTarget, "layout", makeSeats(), 1),
    ).toThrow(/unknown target zone/i);

    const forbiddenDerived = makeProject();
    forbiddenDerived.derivedValues.push({
      id: "derived",
      name: "Derived",
      formula: { kind: "literal", value: null },
      sourceId: "source-rulebook",
    });
    const forbiddenLink = forbiddenDerived.zoneDefinitions[0]!.adjacency[0]!;
    forbiddenLink.derivedValueId = "derived";
    expect(() =>
      initializeGame(forbiddenDerived, "layout", makeSeats(), 1),
    ).toThrow(/null derivedValueId/i);

    const validDerived = makeProject();
    validDerived.derivedValues.push({
      id: "derived",
      name: "Derived",
      formula: { kind: "literal", value: null },
      sourceId: "source-rulebook",
    });
    const validLink = validDerived.zoneDefinitions[0]!.adjacency[0]!;
    validLink.kind = "derived";
    validLink.derivedValueId = "derived";
    expect(() =>
      initializeGame(validDerived, "layout", makeSeats(), 1),
    ).not.toThrow();
    const unused = throughJson(validDerived.zoneDefinitions[0]!);
    unused.id = "unused-def";
    Object.assign(unused.adjacency[0]!, { zoneId: unused.id, kind: "bogus" });
    validDerived.zoneDefinitions.push(unused);
    expect(() => initializeGame(validDerived, "layout", makeSeats(), 1)).toThrow(/unknown adjacency kind/i);
    Reflect.deleteProperty(unused.adjacency[0]!, "kind");
    expect(() => initializeGame(validDerived, "layout", makeSeats(), 1)).toThrow(/unknown adjacency kind/i);
    Object.assign(unused.adjacency[0]!, { kind: "zone", derivedValueId: null, zoneId: "missing-source" });
    expect(() => initializeGame(validDerived, "layout", makeSeats(), 1)).toThrow(/unknown source zone/i);
    Object.assign(unused.adjacency[0]!, { zoneId: unused.id, targetZoneId: "missing-target" });
    expect(() => initializeGame(validDerived, "layout", makeSeats(), 1)).toThrow(/unknown target zone/i);
  });

  it("rejects duplicate seat, zone, component, and definition IDs", () => {
    const duplicateSeats = makeSeats();
    duplicateSeats[1]!.id = "s1";
    expect(() =>
      initializeGame(makeProject(), "layout", duplicateSeats, 1),
    ).toThrow(/duplicate seat/i);

    const duplicateZone = makeProject();
    layoutOf(duplicateZone).zones[1]!.id = "table";
    expect(() =>
      initializeGame(duplicateZone, "layout", makeSeats(), 1),
    ).toThrow(/duplicate layout zone/i);

    const duplicateComponent = makeProject();
    layoutOf(duplicateComponent).components[1]!.id = "board";
    expect(() =>
      initializeGame(duplicateComponent, "layout", makeSeats(), 1),
    ).toThrow(/duplicate component/i);

    const duplicateDefinition = makeProject();
    duplicateDefinition.componentDefinitions[1]!.id = "board-def";
    expect(() =>
      initializeGame(duplicateDefinition, "layout", makeSeats(), 1),
    ).toThrow(/duplicate component definition/i);
  });

  it("rejects hard quantity overflow but allows unlimited definitions", () => {
    const project = makeProject();
    project.componentDefinitions.find(
      (definition) => definition.id === "card-def",
    )!.quantity = 0;
    expect(() =>
      initializeGame(project, "layout", makeSeats(), 1),
    ).toThrow(RangeError);

    // token-def is null and two token instances are valid in the fixture.
    expect(() =>
      initializeGame(makeProject(), "layout", makeSeats(), 1),
    ).not.toThrow();
  });

  it("rejects inconsistent or missing starting zone membership", () => {
    const wrongZone = makeProject();
    componentOf(wrongZone, "card").zoneId = "table";
    expect(() =>
      initializeGame(wrongZone, "layout", makeSeats(), 1),
    ).toThrow(/inconsistent|exactly one/i);

    const missingMembership = makeProject();
    layoutOf(missingMembership).zones.find(
      (zone) => zone.id === "hand",
    )!.componentIds = [];
    expect(() =>
      initializeGame(missingMembership, "layout", makeSeats(), 1),
    ).toThrow(/exactly one/i);

    const unknownComponent = makeProject();
    layoutOf(unknownComponent).zones.find(
      (zone) => zone.id === "table",
    )!.componentIds.push("missing-component");
    expect(() =>
      initializeGame(unknownComponent, "layout", makeSeats(), 1),
    ).toThrow(/unknown component/i);
  });

  it("rejects invalid grid addresses and cells on non-grid zones", () => {
    const negative = makeProject();
    componentOf(negative, "grid-token").cell = { row: -1, column: 0 };
    expect(() =>
      initializeGame(negative, "layout", makeSeats(), 1),
    ).toThrow(RangeError);

    const fractional = makeProject();
    componentOf(fractional, "grid-token").cell = { row: 0.5, column: 0 };
    expect(() =>
      initializeGame(fractional, "layout", makeSeats(), 1),
    ).toThrow(RangeError);

    const missing = makeProject();
    componentOf(missing, "grid-token").cell = null;
    expect(() =>
      initializeGame(missing, "layout", makeSeats(), 1),
    ).toThrow(/cell address/i);

    const nonGrid = makeProject();
    componentOf(nonGrid, "card").cell = { row: 0, column: 0 };
    expect(() =>
      initializeGame(nonGrid, "layout", makeSeats(), 1),
    ).toThrow(/non-grid/i);
  });

  it("rejects unowned per-seat placements and broken child references", () => {
    const unowned = makeProject();
    componentOf(unowned, "card").owner = null;
    expect(() =>
      initializeGame(unowned, "layout", makeSeats(), 1),
    ).toThrow(/without an owner|ambiguous/i);

    const unknownOwner = makeProject();
    componentOf(unknownOwner, "card").owner = "missing-seat";
    expect(() =>
      initializeGame(unknownOwner, "layout", makeSeats(), 1),
    ).toThrow(/unknown seat/i);

    const unknownChild = makeProject();
    componentOf(unknownChild, "card").childZoneIds.push("missing-child");
    expect(() =>
      initializeGame(unknownChild, "layout", makeSeats(), 1),
    ).toThrow(/unknown child zone/i);
  });
});
