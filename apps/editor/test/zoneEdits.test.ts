import { initializeGame } from "@web-bg/engine";
import type { Project, Visibility, ZoneDefinition, ZoneType } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { nextAdjacencyId, nextZoneId, updateZoneDefinition } from "../src/zoneEdits.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

function zone(project: Project, id = "stack"): ZoneDefinition {
  const value = project.zoneDefinitions.find((candidate) => candidate.id === id);
  if (value === undefined) throw new Error(`Missing zone ${id}`);
  return value;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function reject(project: Project, id: string, candidate: ZoneDefinition): void {
  const before = clone(project);
  expect(() => updateZoneDefinition(project, id, candidate, createDefaultSeats())).toThrow();
  expect(project).toEqual(before);
}

function addSecondLayout(project: Project): void {
  const second = clone(project.layouts[0]!);
  second.id = "layout-second";
  project.layouts.push(second);
}

describe("zone definition edits", () => {
  it("chooses the smallest noncolliding deterministic IDs", () => {
    const project = createDefaultProject();
    expect(nextZoneId(project)).toBe("zone-1");
    project.zoneDefinitions.push(
      { ...zone(project), id: "zone-1" },
      { ...zone(project), id: "zone-3" },
    );
    expect(nextZoneId(project)).toBe("zone-2");
    const pool = zone(project, "pool");
    expect(nextAdjacencyId(pool)).toBe("adjacency-1");
    pool.adjacency.push(
      { ...pool.adjacency[0]!, id: "adjacency-1" },
      { ...pool.adjacency[0]!, id: "adjacency-3" },
    );
    expect(nextAdjacencyId(pool)).toBe("adjacency-2");
  });

  it("applies valid edits to every layout without retaining input data", () => {
    const project = createDefaultProject();
    addSecondLayout(project);
    const before = clone(project);
    const input = clone(zone(project, "board-pool"));
    Object.assign(input, {
      name: "Café 東京", type: "row", visibility: "hidden-from-all",
      shape: { kind: "rectangle", x: -2.5, y: 3, width: 40, height: 50 },
      host: { kind: "component", componentId: "board" }, perSeat: false, roleGranted: "role-1", owner: "s1",
      adjacency: [{ id: "board-pool-link", zoneId: "board-pool", targetZoneId: "pool", kind: "zone", derivedValueId: null }],
    });
    const updated = updateZoneDefinition(project, "board-pool", input, createDefaultSeats());
    expect(project).toEqual(before);
    expect(zone(updated, "board-pool")).toEqual(input);
    expect(zone(updated, "board-pool")).not.toBe(input);
    expect(zone(updated, "board-pool").shape).not.toBe(input.shape);
    expect(updated.layouts).not.toBe(project.layouts);
    for (const layout of updated.layouts) {
      expect(() => initializeGame(updated, layout.id, createDefaultSeats(), 0)).not.toThrow();
    }
    input.name = "changed";
    if (input.shape.kind === "rectangle") input.shape.x = 99;
    expect(zone(updated, "board-pool").name).toBe("Café 東京");
    expect(zone(updated, "board-pool").shape).toMatchObject({ x: -2.5 });
  });

  it("accepts polygon geometry and every zone type with valid references", () => {
    const project = createDefaultProject();
    const polygon = {
      ...zone(project),
      shape: { kind: "polygon" as const, points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 10, y: 20 }] },
    };
    const updated = updateZoneDefinition(project, "stack", polygon, createDefaultSeats());
    expect(zone(updated).shape.kind).toBe("polygon");
    for (const type of ["stack", "pool", "grid", "row", "track", "hand"] as const) {
      const candidate = { ...zone(project), type };
      expect(() => updateZoneDefinition(project, "stack", candidate, createDefaultSeats())).not.toThrow();
    }
  });

  it("rejects invalid geometry before cloning or mutating the project", () => {
    const project = createDefaultProject();
    const base = zone(project);
    const shapes: unknown[] = [
      { ...base.shape, width: 0 }, { ...base.shape, height: -1 },
      { ...base.shape, x: Number.NaN }, { ...base.shape, y: Number.POSITIVE_INFINITY },
      { ...base.shape, width: Number.POSITIVE_INFINITY },
      { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
      { kind: "polygon", points: [{ x: Number.NaN, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] },
      { kind: "circle" },
    ];
    for (const shape of shapes) reject(project, "stack", { ...base, shape } as ZoneDefinition);
  });

  it("rejects invalid identity, scalar fields, hosts, and duplicate targets", () => {
    const project = createDefaultProject();
    const base = zone(project);
    reject(project, "missing", base);
    reject(project, "stack", { ...base, id: "other" });
    reject(project, "stack", { ...base, name: " " });
    reject(project, "stack", { ...base, type: "unknown" as ZoneType });
    reject(project, "stack", { ...base, visibility: "private" as Visibility });
    reject(project, "stack", { ...base, perSeat: "yes" as unknown as boolean });
    reject(project, "stack", { ...base, roleGranted: "" });
    reject(project, "stack", { ...base, owner: "" });
    reject(project, "stack", { ...base, host: { kind: "void" } as unknown as ZoneDefinition["host"] });
    const duplicate = clone(project);
    duplicate.zoneDefinitions.push(clone(zone(duplicate)));
    reject(duplicate, "stack", zone(duplicate));
  });

  it("lets engine validation reject broken hosts, owners, adjacency, and placements", () => {
    const project = createDefaultProject();
    reject(project, "stack", { ...zone(project), owner: "missing" });
    const pool = zone(project, "pool");
    reject(project, "pool", { ...pool, adjacency: [{ ...pool.adjacency[0]!, targetZoneId: "missing" }] });
    const missingHost = clone(project);
    const boardPool = zone(missingHost, "board-pool");
    boardPool.host = { kind: "board", componentId: "missing" };
    reject(missingHost, "board-pool", boardPool);
    const wrongHostType = clone(project);
    wrongHostType.layouts[0]!.components.find((item) => item.id === "board")!.definitionId = "card";
    reject(wrongHostType, "board-pool", zone(wrongHostType, "board-pool"));
    const ambiguous = clone(project);
    ambiguous.layouts[0]!.components.find((item) => item.id === "card")!.owner = null;
    reject(ambiguous, "hand", zone(ambiguous, "hand"));
    const bogus = clone(project);
    bogus.rulebook.sources = [{ id: "source-rulebook", title: "Rulebook", version: "1", kind: "rulebook" }];
    bogus.derivedValues.push({
      id: "derived",
      name: "Derived",
      formula: { kind: "literal", value: null },
      sourceId: "source-rulebook",
    });
    const unused = clone(zone(bogus, "pool"));
    unused.id = "unused-pool";
    Object.assign(unused.adjacency[0]!, { zoneId: unused.id, kind: "bogus", derivedValueId: "derived" });
    bogus.zoneDefinitions.push(unused);
    const before = clone(bogus);
    expect(() => updateZoneDefinition(bogus, "unused-pool", unused, createDefaultSeats())).toThrow(/unknown adjacency kind/i);
    expect(bogus).toEqual(before);
    Object.assign(unused.adjacency[0]!, { kind: "zone", derivedValueId: null, zoneId: "missing-source" });
    expect(() => updateZoneDefinition(bogus, "unused-pool", unused, createDefaultSeats())).toThrow(/unknown source zone/i);
    Object.assign(unused.adjacency[0]!, { zoneId: unused.id, targetZoneId: "missing-target" });
    expect(() => updateZoneDefinition(bogus, "unused-pool", unused, createDefaultSeats())).toThrow(/unknown target zone/i);
  });

  it("checks later layouts as well as the first", () => {
    const project = createDefaultProject();
    addSecondLayout(project);
    project.layouts[1]!.components.find((item) => item.id === "card")!.owner = "unknown";
    reject(project, "stack", zone(project));
  });
});
