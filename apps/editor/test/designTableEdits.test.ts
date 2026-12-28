import type { Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { applyEdit } from "../src/design/edit.js";
import {
  moveOnTable,
  placeOnTable,
  removeFromTable,
  setCopiesOnTable,
  setStartZone,
} from "../src/design/edits/table.js";
import { createWorkspaceState } from "../src/workspaceState.js";

/** Tic-tac-toe with an empty table: a 3 × 3 grid and a supply per player. */
function start() {
  const loaded = createWorkspaceState("tic-tac-toe");
  const layout = loaded.project.layouts[0]!;
  const project: Project = {
    ...loaded.project,
    layouts: [
      {
        ...layout,
        components: [],
        zones: layout.zones.map((zone) => ({ ...zone, componentIds: [] })),
      },
    ],
  };
  const state = { ...loaded, project };
  const id = layout.id;
  const placed = (next: Project) => next.layouts[0]!.components;
  const starts = (next: Project) => applyEdit(state, () => next).error;
  return { project, id, placed, starts };
}

describe("placing pieces on the table", () => {
  it("gives the first piece of an empty grid a cell the engine accepts", () => {
    const { project, id, placed, starts } = start();
    const next = placeOnTable(project, id, "mark-x", { zoneId: "board" });
    expect(placed(next)[0]?.cell).toEqual({ row: 0, column: 0 });
    expect(starts(next)).toBeNull();
  });

  it("fills a grid row by row and says when it is full", () => {
    const { project, id, placed } = start();
    let next = project;
    for (let count = 0; count < 9; count += 1) {
      next = placeOnTable(next, id, "mark-x", { zoneId: "board" });
    }
    expect(placed(next)[3]?.cell).toEqual({ row: 1, column: 0 });
    expect(() => placeOnTable(next, id, "mark-x", { zoneId: "board" })).toThrow(
      "“Board” has no free cell left.",
    );
  });

  it("gives a piece in a per-player zone its player, the first one by default", () => {
    const { project, id, placed, starts } = start();
    const first = placeOnTable(project, id, "mark-x", { zoneId: "supply" });
    const second = placeOnTable(first, id, "mark-o", { zoneId: "supply", player: "s2" });
    expect(placed(second).map((piece) => piece.owner)).toEqual(["s1", "s2"]);
    expect(starts(second)).toBeNull();
  });

  it("gives each player five starting copies in one per-player zone", () => {
    const { project, id, placed, starts } = start();
    let next = project;
    for (let count = 0; count < 5; count += 1) {
      next = placeOnTable(next, id, "mark-x", { zoneId: "supply", player: "s1" });
      next = placeOnTable(next, id, "mark-o", { zoneId: "supply", player: "s2" });
    }
    expect(placed(next).filter((piece) => piece.owner === "s1")).toHaveLength(5);
    expect(placed(next).filter((piece) => piece.owner === "s2")).toHaveLength(5);
    expect(new Set(placed(next).map((piece) => piece.definitionId))).toEqual(
      new Set(["mark-x", "mark-o"]),
    );
    expect(starts(next)).toBeNull();
  });

  it("moves a piece out of a grid and back, and removes it", () => {
    const { project, id, placed } = start();
    const onBoard = placeOnTable(project, id, "mark-x", { zoneId: "board" });
    const piece = placed(onBoard)[0]!;
    const away = moveOnTable(onBoard, id, piece.id, { zoneId: "supply", player: "s2" });
    expect(placed(away)[0]).toMatchObject({ zoneId: "supply", cell: null, owner: "s2" });
    const back = moveOnTable(away, id, piece.id, { zoneId: "board", cell: { row: 2, column: 1 } });
    expect(placed(back)[0]?.cell).toEqual({ row: 2, column: 1 });
    expect(placed(removeFromTable(back, id, piece.id))).toEqual([]);
  });

  it("starts a piece without copies in a chosen zone and adds copies there", () => {
    const { project, id, placed, starts } = start();
    const one = setStartZone(project, id, "mark-o", { zoneId: "supply", player: "s2" });
    const five = setCopiesOnTable(one, id, "mark-o", 5);
    expect(placed(five)).toHaveLength(5);
    expect(new Set(placed(five).map((piece) => `${piece.zoneId} ${piece.owner}`))).toEqual(
      new Set(["supply s2"]),
    );
    expect(starts(five)).toBeNull();
    expect(placed(setCopiesOnTable(five, id, "mark-o", 2))).toHaveLength(2);
    const moved = setStartZone(five, id, "mark-o", { zoneId: "board" });
    expect(new Set(placed(moved).map((piece) => piece.zoneId))).toEqual(new Set(["board"]));
    expect(starts(moved)).toBeNull();
  });
});
