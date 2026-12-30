import { describe, expect, it } from "vitest";

import {
  apply,
  areDirectlyAdjacent,
  componentZone,
  grantedRoleFor,
  initializeGame,
  zoneDefinitionFor,
} from "../src/index.js";
import { adjacentZoneIds, resolveZoneMove } from "../src/zones.js";
import type {
  CellAddress,
  ComponentDefinition,
  ComponentInstance,
  ComponentType,
  GameState,
  Move,
  Project,
  Seat,
  ZoneDefinition,
  ZoneInstance,
} from "../src/types.js";

function componentDefinition(
  id: string,
  type: ComponentType,
): ComponentDefinition {
  return {
    id,
    type,
    size: { width: 10, height: 10 },
    quantity: null,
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
  perSeat = false,
): ZoneDefinition {
  return {
    id,
    name: id,
    type,
    shape: { kind: "rectangle", x: 0, y: 0, width: 20, height: 20 },
    host: { kind: "table" },
    perSeat,
    roleGranted: null,
    visibility: "public",
    owner: null,
    adjacency: [],
  };
}

function componentInstance(
  id: string,
  zoneId: string,
  position = 0,
  owner: string | null = null,
  cell: CellAddress | null = null,
  childZoneIds: string[] = [],
  definitionId = "card-def",
): ComponentInstance {
  return {
    id,
    definitionId,
    zoneId,
    position,
    cell,
    state: null,
    owner,
    attributes: [],
    childZoneIds,
  };
}

function layoutZone(
  id: string,
  definitionId: string,
  componentIds: string[],
): ZoneInstance {
  return { id, definitionId, seatId: null, componentIds };
}

function makeProject(): Project {
  const table = zoneDefinition("table-def", "stack");
  table.roleGranted = "role-table";
  table.adjacency = [
    {
      id: "table-row",
      zoneId: "table-def",
      targetZoneId: "row-def",
      kind: "zone",
      derivedValueId: null,
    },
    {
      id: "table-hand",
      zoneId: "table-def",
      targetZoneId: "hand-def",
      kind: "zone",
      derivedValueId: null,
    },
    {
      id: "table-track-derived",
      zoneId: "table-def",
      targetZoneId: "track-def",
      kind: "derived",
      derivedValueId: "derived",
    },
  ];
  const row = zoneDefinition("row-def", "row");
  row.roleGranted = "role-row";
  const hand = zoneDefinition("hand-def", "hand", true);
  hand.visibility = "owner-only";
  const hidden = zoneDefinition("hidden-def", "stack");
  hidden.visibility = "hidden-from-all";
  const owner = zoneDefinition("owner-def", "pool");
  owner.visibility = "owner-only";
  owner.owner = "s1";
  const otherOwner = zoneDefinition("other-owner-def", "pool");
  otherOwner.visibility = "owner-only";
  otherOwner.owner = "s2";
  const role = zoneDefinition("role-def", "pool");
  role.roleGranted = "role-special";
  const hostChild = zoneDefinition("host-child-def", "pool");
  hostChild.host = { kind: "component", componentId: "host" };
  const nestedChild = zoneDefinition("nested-child-def", "stack");
  nestedChild.host = { kind: "component", componentId: "nested" };

  return {
    id: "project",
    name: "Zone test project",
    description: "Zone operation fixture",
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
      componentDefinition("card-def", "card"),
      componentDefinition("token-def", "token"),
    ],
    zoneDefinitions: [
      table,
      row,
      zoneDefinition("track-def", "track"),
      hand,
      zoneDefinition("pool-def", "pool"),
      zoneDefinition("grid-def", "grid"),
      hidden,
      owner,
      otherOwner,
      role,
      hostChild,
      nestedChild,
    ],
    layouts: [
      {
        id: "layout",
        name: "Zone layout",
        zones: [
          layoutZone("table", "table-def", ["a", "b", "c", "host"]),
          layoutZone("row", "row-def", ["row-a", "row-b"]),
          layoutZone("track", "track-def", ["track-a"]),
          layoutZone("hand", "hand-def", ["hand-card"]),
          layoutZone("pool", "pool-def", ["pool-a", "pool-b"]),
          layoutZone("grid", "grid-def", ["grid-a", "grid-b", "grid-c"]),
          layoutZone("hidden", "hidden-def", ["hidden-a"]),
          layoutZone("owner", "owner-def", ["owner-a"]),
          layoutZone("other-owner", "other-owner-def", []),
          layoutZone("role", "role-def", ["role-a"]),
          layoutZone("host-child", "host-child-def", ["nested"]),
          layoutZone("nested-child", "nested-child-def", ["deep"]),
        ],
        components: [
          componentInstance("a", "table", 0),
          componentInstance("b", "table", 1),
          componentInstance("c", "table", 2),
          componentInstance("host", "table", 3, null, null, ["host-child"]),
          componentInstance("row-a", "row", 0),
          componentInstance("row-b", "row", 1),
          componentInstance("track-a", "track", 0),
          componentInstance("hand-card", "hand", 0, "s1"),
          componentInstance("pool-a", "pool", 0),
          componentInstance("pool-b", "pool", 1),
          componentInstance("grid-a", "grid", 0, null, { row: 0, column: 0 }, [], "token-def"),
          componentInstance("grid-b", "grid", 1, null, { row: 0, column: 0 }, [], "token-def"),
          componentInstance("grid-c", "grid", 0, null, { row: 1, column: 1 }, [], "token-def"),
          componentInstance("hidden-a", "hidden", 0),
          componentInstance("owner-a", "owner", 0),
          componentInstance("role-a", "role", 0),
          componentInstance("nested", "host-child", 0, null, null, ["nested-child"], "token-def"),
          componentInstance("deep", "nested-child", 0, null, null, [], "token-def"),
        ],
        setupScript: [],
      },
    ],
    attributes: [],
    derivedValues: [{
      id: "derived",
      name: "Derived",
      formula: { kind: "literal", value: null },
      sourceId: "source-rulebook",
    }],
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

function makeState(): GameState {
  return initializeGame(makeProject(), "layout", makeSeats(), 42).state;
}

function move(
  componentId: string,
  toZoneId: string,
  position: number | null = null,
  cell: CellAddress | null = null,
  actor = "s1",
  id = "move-1",
): Move {
  return {
    id,
    type: "component.move",
    actor,
    payload: {
      componentId,
      toZoneId,
      position,
      cell: cell === null ? null : { row: cell.row, column: cell.column },
    },
  };
}

function zone(state: GameState, id: string): ZoneInstance {
  const result = state.zones.find((candidate) => candidate.id === id);
  if (result === undefined) {
    throw new Error(`Missing fixture zone ${id}`);
  }
  return result;
}

function component(state: GameState, id: string): ComponentInstance {
  const result = state.components.find((candidate) => candidate.id === id);
  if (result === undefined) {
    throw new Error(`Missing fixture component ${id}`);
  }
  return result;
}

function throughJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("zone queries", () => {
  it("resolves concrete, template, and definition IDs and current roles", () => {
    const state = makeState();
    expect(zoneDefinitionFor(state, "table").id).toBe("table-def");
    expect(zoneDefinitionFor(state, "table-def").id).toBe("table-def");
    expect(zoneDefinitionFor(state, "hand::s2").id).toBe("hand-def");
    expect(componentZone(state, "a").id).toBe("table");
    expect(componentZone(state, "hand-card").id).toBe("hand::s1");
    expect(grantedRoleFor(state, "a")).toBe("role-table");
    expect(grantedRoleFor(state, "row-a")).toBe("role-row");

    const result = resolveZoneMove(state, move("a", "row", 0));
    expect(grantedRoleFor(result.state, "a")).toBe("role-row");
    expect(() => zoneDefinitionFor(state, "missing")).toThrow(/unknown zone/i);
    expect(() => componentZone(state, "missing")).toThrow(/unknown component/i);
    expect(() => grantedRoleFor(state, "missing")).toThrow(/unknown component/i);
  });

  it("treats direct adjacency as symmetric and expands per-seat references", () => {
    const state = makeState();
    expect(areDirectlyAdjacent(state, "table", "row")).toBe(true);
    expect(areDirectlyAdjacent(state, "row", "table-def")).toBe(true);
    expect(areDirectlyAdjacent(state, "hand::s1", "table")).toBe(true);
    expect(areDirectlyAdjacent(state, "table", "hand::s2")).toBe(true);
    expect(areDirectlyAdjacent(state, "hand", "table")).toBe(true);
    expect(areDirectlyAdjacent(state, "hand-def", "table-def")).toBe(true);
    expect(areDirectlyAdjacent(state, "table", "track")).toBe(false);
    expect(areDirectlyAdjacent(state, "missing", "table")).toBe(false);
    expect(areDirectlyAdjacent(state, "row", "pool")).toBe(false);
  });
});

describe("ordered and unordered zone moves", () => {
  it("inserts at the start, appends at the end, and reindexes stack/row/track/hand", () => {
    const state = makeState();
    const inserted = resolveZoneMove(state, move("c", "table", 0));
    expect(zone(inserted.state, "table").componentIds).toEqual([
      "c",
      "a",
      "b",
      "host",
    ]);
    expect(inserted.state.components.filter((item) => item.zoneId === "table").map((item) => item.position)).toEqual([1, 2, 0, 3]);

    const appended = resolveZoneMove(state, move("a", "table", null));
    expect(zone(appended.state, "table").componentIds).toEqual([
      "b",
      "c",
      "host",
      "a",
    ]);
    expect(component(appended.state, "a").position).toBe(3);

    const row = resolveZoneMove(state, move("a", "row", 1));
    expect(zone(row.state, "row").componentIds).toEqual(["row-a", "a", "row-b"]);
    expect(zone(row.state, "table").componentIds).toEqual(["b", "c", "host"]);
    expect(component(row.state, "b").position).toBe(0);

    const track = resolveZoneMove(state, move("a", "track", null));
    expect(zone(track.state, "track").componentIds).toEqual(["track-a", "a"]);

    const hand = resolveZoneMove(state, move("a", "hand-def", 0));
    expect(zone(hand.state, "hand::s1").componentIds).toEqual(["a", "hand-card"]);
    expect(component(hand.state, "a").zoneId).toBe("hand::s1");
  });

  it("keeps pool membership unordered and rejects ordered placement fields", () => {
    const state = makeState();
    const result = resolveZoneMove(state, move("a", "pool"));
    expect(zone(result.state, "pool").componentIds).toEqual([
      "pool-a",
      "pool-b",
      "a",
    ]);
    expect(component(result.state, "a").position).toBe(0);
    expect(result.events[0]?.payload.position).toBeNull();
    expect(() => resolveZoneMove(state, move("a", "pool", 0))).toThrow(/pool/i);
    expect(() =>
      resolveZoneMove(state, move("a", "pool", null, { row: 0, column: 0 })),
    ).toThrow(/pool/i);
    expect(() => resolveZoneMove(state, move("pool-a", "pool"))).toThrow(/already/i);
  });

  it("supports grid cell stacks, append within a cell, and position reindexing", () => {
    const state = makeState();
    const inserted = resolveZoneMove(
      state,
      move("grid-c", "grid", 1, { row: 0, column: 0 }),
    );
    expect(zone(inserted.state, "grid").componentIds).toEqual([
      "grid-a",
      "grid-c",
      "grid-b",
    ]);
    expect(component(inserted.state, "grid-a").position).toBe(0);
    expect(component(inserted.state, "grid-c").position).toBe(1);
    expect(component(inserted.state, "grid-b").position).toBe(2);
    expect(component(inserted.state, "grid-c").cell).toEqual({ row: 0, column: 0 });

    const appended = resolveZoneMove(
      state,
      move("grid-c", "grid", null, { row: 0, column: 0 }),
    );
    expect(zone(appended.state, "grid").componentIds).toEqual([
      "grid-a",
      "grid-b",
      "grid-c",
    ]);
    expect(component(appended.state, "grid-c").position).toBe(2);

    const reordered = resolveZoneMove(
      state,
      move("grid-b", "grid", 0, { row: 0, column: 0 }),
    );
    expect(zone(reordered.state, "grid").componentIds).toEqual([
      "grid-b",
      "grid-a",
      "grid-c",
    ]);
    expect(component(reordered.state, "grid-b").position).toBe(0);
    expect(component(reordered.state, "grid-a").position).toBe(1);

    const acrossCells = resolveZoneMove(
      state,
      move("grid-a", "grid", null, { row: 1, column: 1 }),
    );
    expect(zone(acrossCells.state, "grid").componentIds).toEqual([
      "grid-b",
      "grid-c",
      "grid-a",
    ]);
    expect(component(acrossCells.state, "grid-b").position).toBe(0);
    expect(component(acrossCells.state, "grid-c").position).toBe(0);
    expect(component(acrossCells.state, "grid-a").position).toBe(1);
    expect(() =>
      resolveZoneMove(state, move("grid-b", "grid", 1, { row: 0, column: 0 })),
    ).toThrow(/already/i);
    expect(() =>
      resolveZoneMove(state, move("grid-b", "grid", null, { row: 0, column: 0 })),
    ).toThrow(/already/i);
  });

  it("rejects invalid cells, positions, and non-grid cell payloads", () => {
    const state = makeState();
    expect(() => resolveZoneMove(state, move("a", "grid", null, null))).toThrow(/cell/i);
    expect(() =>
      resolveZoneMove(state, move("a", "grid", null, { row: -1, column: 0 })),
    ).toThrow(RangeError);
    expect(() =>
      resolveZoneMove(state, move("a", "grid", null, { row: 0.5, column: 0 })),
    ).toThrow(RangeError);
    expect(() => resolveZoneMove(state, move("a", "row", -1))).toThrow(RangeError);
    expect(() => resolveZoneMove(state, move("a", "row", 0.5))).toThrow(RangeError);
    expect(() => resolveZoneMove(state, move("a", "row", 99))).toThrow(RangeError);
    expect(() =>
      resolveZoneMove(state, move("a", "row", null, { row: 0, column: 0 })),
    ).toThrow(/non-grid/i);
    expect(() =>
      resolveZoneMove(state, move("grid-a", "grid", 9, { row: 0, column: 0 })),
    ).toThrow(RangeError);
  });

  it("enforces declared grid bounds for moves and starting placements", () => {
    const project = makeProject();
    project.zoneDefinitions.find((zone) => zone.id === "grid-def")!.grid = { rows: 2, columns: 2 };
    const state = initializeGame(project, "layout", makeSeats(), 42).state;
    for (const cell of [{ row: 2, column: 0 }, { row: 0, column: 2 }]) {
      expect(() => resolveZoneMove(state, move("a", "grid", null, cell))).toThrow(/cell/);
    }
    const rejected = apply(state, move("a", "grid", null, { row: 2, column: 0 }));
    expect(rejected.events[0]).toMatchObject({
      type: "move.rejected", payload: { reason: "placement" },
    });

    const invalidStart = makeProject();
    invalidStart.zoneDefinitions.find((zone) => zone.id === "grid-def")!.grid = { rows: 2, columns: 2 };
    invalidStart.layouts[0]!.components.find((component) => component.id === "grid-c")!.cell = {
      row: 2, column: 0,
    };
    expect(() => initializeGame(invalidStart, "layout", makeSeats(), 42)).toThrow(/cell/);
  });

  it("refuses missing cells for moves and starting placements", () => {
    const project = makeProject();
    const grid = project.zoneDefinitions.find((zone) => zone.id === "grid-def")!;
    grid.grid = { rows: 2, columns: 2, missing: [{ row: 1, column: 1 }] };
    project.layouts[0]!.components.find((component) => component.id === "grid-c")!.cell = {
      row: 0, column: 1,
    };
    const state = initializeGame(project, "layout", makeSeats(), 42).state;
    const requested = move("a", "grid", null, { row: 1, column: 1 });
    expect(() => resolveZoneMove(state, requested)).toThrow(/missing/);
    const rejected = apply(state, requested);
    expect(rejected.events[0]).toMatchObject({
      type: "move.rejected", payload: { reason: "placement" },
    });

    const invalidStart = makeProject();
    invalidStart.zoneDefinitions.find((zone) => zone.id === "grid-def")!.grid = {
      rows: 2, columns: 2, missing: [{ row: 1, column: 1 }],
    };
    expect(() => initializeGame(invalidStart, "layout", makeSeats(), 42)).toThrow(/missing/);
  });

  it("validates declared grid dimensions and shapes", () => {
    for (const rows of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      const project = makeProject();
      project.zoneDefinitions.find((zone) => zone.id === "grid-def")!.grid = { rows, columns: 2 };
      expect(() => initializeGame(project, "layout", makeSeats(), 42)).toThrow(/positive safe integers/);
    }
    const nonGrid = makeProject();
    nonGrid.zoneDefinitions.find((zone) => zone.id === "pool-def")!.grid = { rows: 1, columns: 1 };
    expect(() => initializeGame(nonGrid, "layout", makeSeats(), 42)).toThrow(/rectangular grid/);
    const polygon = makeProject();
    const grid = polygon.zoneDefinitions.find((zone) => zone.id === "grid-def")!;
    grid.shape = { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 20 }] };
    grid.grid = { rows: 2, columns: 2 };
    expect(() => initializeGame(polygon, "layout", makeSeats(), 42)).toThrow(/rectangular grid/);
  });
});

describe("hand access and nested hosts", () => {
  it("enforces only the owning seat for per-seat hand source and target", () => {
    const state = makeState();
    expect(() => resolveZoneMove(state, move("hand-card", "table", null, null, "s2"))).toThrow(/hand/i);
    expect(() => resolveZoneMove(state, move("a", "hand::s1", null, null, "s2"))).toThrow(/hand/i);
    const ownHand = resolveZoneMove(state, move("a", "hand-def", null, null, "s2"));
    expect(zone(ownHand.state, "hand::s2").componentIds).toEqual(["a"]);
    const otherVisibility = resolveZoneMove(state, move("hidden-a", "table"));
    expect(component(otherVisibility.state, "hidden-a").zoneId).toBe("table");
  });

  it("travels nested child zones with their host and rejects direct/indirect cycles", () => {
    const state = makeState();
    expect(() => resolveZoneMove(state, move("host", "host-child"))).toThrow(/descendant/i);
    expect(() => resolveZoneMove(state, move("host", "nested-child"))).toThrow(/descendant/i);

    const result = resolveZoneMove(state, move("host", "row", null));
    expect(component(result.state, "host").zoneId).toBe("row");
    expect(component(result.state, "nested").zoneId).toBe("host-child");
    expect(component(result.state, "deep").zoneId).toBe("nested-child");
    expect(component(result.state, "host").childZoneIds).toEqual(["host-child"]);
    expect(zone(result.state, "host-child").componentIds).toEqual(["nested"]);
    expect(zone(result.state, "nested-child").componentIds).toEqual(["deep"]);
  });
});

describe("move events and transactions", () => {
  it("emits cause-linked payload, visibility, viewers, and exact sequence metadata", () => {
    const state = makeState();
    const publicResult = resolveZoneMove(state, move("a", "row", 1, null, "s1", "move-public"));
    expect(publicResult.events).toHaveLength(1);
    expect(publicResult.events[0]).toMatchObject({
      sequence: 2,
      actor: "s1",
      type: "component.moved",
      cause: {
        moveId: "move-public",
        clauseId: null,
        effectId: null,
        parentSequence: null,
      },
      payload: {
        componentId: "a",
        fromZoneId: "table",
        toZoneId: "row",
        position: 1,
        cell: null,
      },
      visibility: "public",
      viewers: [],
    });
    expect(publicResult.state.sequence).toEqual({
      nextEventSequence: 3,
      nextMoveSequence: 2,
    });

    const ownerResult = resolveZoneMove(state, move("a", "owner"));
    expect(ownerResult.events[0]?.visibility).toBe("public");
    expect(ownerResult.events[0]?.viewers).toEqual([]);
    const hiddenResult = resolveZoneMove(state, move("a", "hidden"));
    expect(hiddenResult.events[0]?.visibility).toBe("public");
    expect(hiddenResult.events[0]?.viewers).toEqual([]);
    const handResult = resolveZoneMove(state, move("hand-card", "table"));
    expect(handResult.events[0]?.visibility).toBe("public");
    expect(handResult.events[0]?.viewers).toEqual([]);
    const twoOwners = resolveZoneMove(state, move("owner-a", "other-owner"));
    expect(twoOwners.events[0]?.viewers).toEqual(["s1", "s2"]);
    const hiddenSource = resolveZoneMove(state, move("hidden-a", "owner"));
    expect(hiddenSource.events[0]?.visibility).toBe("owner-only");
    expect(hiddenSource.events[0]?.viewers).toEqual(["s1"]);

    const first = resolveZoneMove(state, move("a", "row", 0, null, "s1", "move-1"));
    const second = resolveZoneMove(
      first.state,
      move("b", "track", null, null, "s1", "move-2"),
    );
    expect(first.state.sequence).toEqual({
      nextEventSequence: 3,
      nextMoveSequence: 2,
    });
    expect(second.events[0]?.sequence).toBe(3);
    expect(second.state.sequence).toEqual({
      nextEventSequence: 4,
      nextMoveSequence: 3,
    });
  });

  it("rejects unknown, malformed, and no-op moves without mutating input", () => {
    const state = makeState();
    const before = throughJson(state);
    expect(() => resolveZoneMove(state, move("missing", "table"))).toThrow(/unknown component/i);
    expect(() => resolveZoneMove(state, move("a", "missing"))).toThrow(/unknown target zone/i);
    expect(() => resolveZoneMove(state, move("a", "table", 0))).toThrow(/already/i);
    expect(() =>
      resolveZoneMove(state, {
        ...move("a", "row"),
        payload: { componentId: "a", toZoneId: "row" },
      }),
    ).toThrow(/missing/i);
    expect(() =>
      resolveZoneMove(state, { ...move("a", "row"), type: "other" }),
    ).toThrow(/unsupported/i);
    expect(state).toEqual(before);
  });

  it("is deterministic, deeply cloned, and JSON-round-trippable", () => {
    const state = makeState();
    const before = throughJson(state);
    const first = resolveZoneMove(state, move("a", "grid", null, { row: 2, column: 3 }));
    const second = resolveZoneMove(state, move("a", "grid", null, { row: 2, column: 3 }));
    expect(first).toEqual(second);
    expect(state).toEqual(before);
    expect(first.state).not.toBe(state);
    // The project is an immutable snapshot, shared by all states of a game.
    expect(first.state.project).toBe(state.project);
    expect(throughJson(first.state)).toEqual(first.state);
    expect(throughJson(first.events)).toEqual(first.events);
    expect(first.events[0]?.payload.cell).toEqual({ row: 2, column: 3 });
  });
});

describe("zones left out of a layout", () => {
  it("gives no neighbours for a zone that is not on the selected table", () => {
    const project = makeProject();
    const other = JSON.parse(
      JSON.stringify(project.layouts[0]!),
    ) as Project["layouts"][number];
    other.id = "other-layout";
    project.layouts.push(other);
    const current = project.layouts[0]!;
    current.zones = current.zones.filter((zone) => zone.id !== "row");
    current.components = current.components.filter((component) => component.zoneId !== "row");
    for (const zone of current.zones) {
      zone.componentIds = zone.componentIds.filter((id) => id !== "row-a" && id !== "row-b");
    }
    const row = project.zoneDefinitions.find((zone) => zone.id === "row-def")!;
    row.adjacency = [
      {
        id: "row-table",
        zoneId: "row",
        targetZoneId: "table-def",
        kind: "zone",
        derivedValueId: null,
      },
    ];
    const state = initializeGame(project, "layout", makeSeats(), 42).state;
    const neighbours = adjacentZoneIds(state, "table", () => true);
    expect(neighbours).not.toContain("row");
  });
});
