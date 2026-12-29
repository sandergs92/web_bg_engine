import { apply, initializeGame } from "@web-bg/engine";
import type { CellAddress, GameState, Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import {
  firstEmptyGameCell,
  manualLegalMoves,
  manualLegalZones,
} from "../src/manualMoves.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

function game(change?: (project: Project) => void): GameState {
  const project = createDefaultProject();
  change?.(project);
  return structuredClone(initializeGame(project, project.layouts[0]!.id, createDefaultSeats(), 42).state);
}

function gridState(cells: CellAddress[]): GameState {
  const project = createDefaultProject();
  const layout = project.layouts[0]!;
  const grid = layout.zones.find((zone) => zone.id === "grid")!;
  const stack = layout.zones.find((zone) => zone.id === "stack")!;
  const die = layout.components.find((component) => component.id === "die")!;
  grid.componentIds = [];
  stack.componentIds.push("die");
  die.zoneId = "stack";
  die.cell = null;
  cells.forEach((cell, index) => {
    const instance = index === 0 ? die : structuredClone(die);
    instance.id = index === 0 ? "die" : `die-${index}`;
    instance.zoneId = "grid";
    instance.cell = cell;
    if (index > 0) layout.components.push(instance);
    grid.componentIds.push(instance.id);
  });
  if (cells.length > 0) stack.componentIds = [];
  return structuredClone(initializeGame(project, layout.id, createDefaultSeats(), 42).state);
}

describe("manual legal move provider", () => {
  it("accepts visible moves and filters same-zone no-ops without mutation", () => {
    const state = game();
    const before = structuredClone(state);
    const moves = manualLegalMoves(state, "s1", "token");
    const pool = moves.find((move) => move.payload.toZoneId === "pool");
    expect(pool).toMatchObject({
      id: "manual:token:pool",
      type: "component.move",
      actor: "s1",
      payload: { componentId: "token", toZoneId: "pool", position: null, cell: null },
    });
    expect(apply(state, pool!).events[0]?.type).toBe("move.applied");
    expect(moves.some((move) => move.payload.toZoneId === "board-pool")).toBe(false);
    expect(manualLegalMoves(state, "s1", "die").filter((move) => move.payload.toZoneId === "grid")).toEqual([]);
    expect(state).toEqual(before);
  });

  it("uses only the selected seat's visible hand and components", () => {
    const state = game();
    const own = manualLegalMoves(state, "s1", "token");
    expect(own.some((move) => move.payload.toZoneId === "hand::s1")).toBe(true);
    expect(own.some((move) => move.payload.toZoneId === "hand::s2")).toBe(false);
    const other = manualLegalMoves(state, "s2", "token");
    expect(other.some((move) => move.payload.toZoneId === "hand::s1")).toBe(false);
    expect(other.some((move) => move.payload.toZoneId === "hand::s2")).toBe(true);
    expect(manualLegalMoves(state, "s2", "card")).toEqual([]);
    expect(manualLegalMoves(state, "s2", "missing")).toEqual([]);

    const hidden = game((project) => {
      project.zoneDefinitions.find((zone) => zone.id === "board-pool")!.visibility = "hidden-from-all";
    });
    for (const player of ["s1", "s2"] as const) {
      const moves = manualLegalMoves(hidden, player);
      expect(moves.some((move) => move.payload.componentId === "token" || move.payload.toZoneId === "board-pool")).toBe(false);
      expect(manualLegalMoves(hidden, player, "token")).toEqual([]);
    }
  });

  it("offers distinct existing grid cells and the exact first empty cell", () => {
    expect(firstEmptyGameCell(gridState([]), "grid")).toEqual({ row: 0, column: 0 });
    expect(firstEmptyGameCell(gridState([{ row: 0, column: 0 }]), "grid")).toEqual({ row: 1, column: 0 });
    const state = gridState([
      { row: 0, column: 0 },
      { row: 0, column: 1 },
      { row: 1, column: 0 },
    ]);
    expect(firstEmptyGameCell(state, "grid")).toEqual({ row: 1, column: 1 });
    expect(firstEmptyGameCell(state, "grid", "die-1")).toEqual({ row: 0, column: 1 });
    const moves = manualLegalMoves(state, "s1", "token").filter((move) => move.payload.toZoneId === "grid");
    expect(moves.map((move) => move.payload.cell)).toEqual([
      { row: 0, column: 0 },
      { row: 0, column: 1 },
      { row: 1, column: 0 },
      { row: 1, column: 1 },
    ]);
    expect(moves.map((move) => move.id)).toEqual([
      "manual:token:grid:0",
      "manual:token:grid:1",
      "manual:token:grid:2",
      "manual:token:grid:3",
    ]);
    for (const move of moves) expect(apply(state, move).events[0]?.type).toBe("move.applied");
    expect(() => firstEmptyGameCell(state, "missing")).toThrow();
  });

  it("does not leak omitted occupants into seat-view grid choices", () => {
    const state = game();
    const hidden = state.components.find((component) => component.id === "token")!;
    hidden.id = "hidden-token";
    hidden.zoneId = "grid";
    hidden.cell = { row: 1, column: 0 };
    state.zones.find((zone) => zone.id === "board-pool")!.componentIds = [];
    state.zones.find((zone) => zone.id === "stack")!.componentIds = ["hidden-token"];
    state.project.zoneDefinitions.find((zone) => zone.id === "stack")!.visibility = "hidden-from-all";
    const before = structuredClone(state);

    expect(firstEmptyGameCell(state, "grid")).toEqual({ row: 2, column: 0 });
    const moves = manualLegalMoves(state, "s1");
    const boardGrid = moves.filter(
      (move) => move.payload.componentId === "board" && move.payload.toZoneId === "grid",
    );
    expect(boardGrid.map((move) => move.payload.cell)).toEqual([
      { row: 0, column: 0 },
      { row: 1, column: 0 },
    ]);
    const gridCells = moves
      .filter((move) => move.payload.toZoneId === "grid")
      .map((move) => move.payload.cell);
    expect(gridCells).not.toContainEqual({ row: 2, column: 0 });
    expect(JSON.stringify(moves)).not.toContain("hidden-token");
    expect(state).toEqual(before);
  });

  it("returns deterministic, JSON-safe deep clones and unique ordered zones", () => {
    const state = game();
    const before = structuredClone(state);
    const first = manualLegalMoves(state, "s1", "token");
    const second = manualLegalMoves(state, "s1", "token");
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first[0]).not.toBe(second[0]);
    expect(JSON.parse(JSON.stringify(second))).toEqual(second);
    const firstGrid = first.find((move) => move.payload.toZoneId === "grid")!;
    const secondGrid = second.find((move) => move.payload.toZoneId === "grid")!;
    expect(firstGrid.payload.cell).not.toBe(secondGrid.payload.cell);
    first[0]!.payload.componentId = "changed";
    expect(second[0]!.payload.componentId).toBe("token");
    const expected = manualLegalMoves(state, "s1", "token").map((move) => String(move.payload.toZoneId));
    expect(manualLegalZones(state, "s1", "token")).toEqual([...new Set(expected)]);
    expect(state).toEqual(before);
  });
});
