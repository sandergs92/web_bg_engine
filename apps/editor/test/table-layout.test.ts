import { initializeGame, viewFor } from "@web-bg/engine";
import type { ComponentInstance, GameState, Project, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import { layoutTable } from "../src/table/layout.js";
import type { Box } from "../src/table/layout.js";

function required<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Missing ${label}`);
  return value;
}
function game(project = createDefaultProject(), count = 2): GameState {
  const layout = project.layouts[0];
  if (layout === undefined) throw new Error("Sample has no layout");
  return structuredClone(initializeGame(project, layout.id, createDefaultSeats(count), 42).state);
}
function add(
  state: GameState,
  id: string,
  zoneId: string,
  cell: ComponentInstance["cell"] = null,
): void {
  const component: ComponentInstance = {
    id,
    definitionId: "token",
    zoneId,
    position: state.components.length,
    cell,
    state: null,
    owner: null,
    attributes: [],
    childZoneIds: [],
  };
  state.components.push(component);
  const zone = state.zones.find((candidate) => candidate.id === zoneId);
  if (zone === undefined) throw new Error(`Missing zone ${zoneId}`);
  zone.componentIds.push(id);
}
function contains(outer: Box, inner: Box, tolerance = 0): boolean {
  return (
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    inner.x + inner.width <= outer.x + outer.width + tolerance &&
    inner.y + inner.height <= outer.y + outer.height + tolerance
  );
}
function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
function clearZone(state: GameState, id: string): void {
  required(
    state.zones.find((candidate) => candidate.id === id),
    `Missing zone ${id}`,
  ).componentIds = [];
}
function definition(project: Project, id: string) {
  const result = project.zoneDefinitions.find((candidate) => candidate.id === id);
  if (result === undefined) throw new Error(`Missing definition ${id}`);
  return result;
}

describe("table layout", () => {
  it("lays out stacks, rows, pools, grids, and shrinks oversized pieces", () => {
    const project = createDefaultProject();
    definition(project, "stack").type = "stack";
    const state = game(project);
    for (let index = 0; index < 5; index += 1) add(state, `stack-${index}`, "stack");
    const stack = required(
      layoutTable(state, { viewer: null, view: null, play: false }).zones.find(
        (item) => item.zoneId === "stack",
      ),
      "stack layout",
    );
    expect(stack.pieces).toHaveLength(3);
    expect(stack.count).toBe(5);
    const firstStackPiece = required(stack.pieces[0], "first stack piece");
    const secondStackPiece = required(stack.pieces[1], "second stack piece");
    const thirdStackPiece = required(stack.pieces[2], "third stack piece");
    expect(secondStackPiece.box.x - firstStackPiece.box.x).toBeCloseTo(1);
    expect(thirdStackPiece.box.y - secondStackPiece.box.y).toBeCloseTo(1);

    const rowProject = createDefaultProject();
    definition(rowProject, "stack").type = "row";
    const rowShape = definition(rowProject, "stack").shape;
    if (rowShape.kind === "rectangle") rowShape.width = 50;
    const row = game(rowProject);
    for (let index = 0; index < 3; index += 1) add(row, `row-${index}`, "stack");
    const rowZone = required(
      layoutTable(row, { viewer: null, view: null, play: false }).zones.find(
        (item) => item.zoneId === "stack",
      ),
      "row layout",
    );
    expect(rowZone.pieces).toHaveLength(3);
    const last = required(rowZone.pieces[2], "last row piece").box;
    const firstRowPiece = required(rowZone.pieces[0], "first row piece").box;
    const secondRowPiece = required(rowZone.pieces[1], "second row piece").box;
    expect(last.x + last.width).toBeCloseTo(rowZone.box.x + rowZone.box.width - 4);
    expect(secondRowPiece.x - (firstRowPiece.x + firstRowPiece.width)).toBeLessThan(0);

    const smallProject = createDefaultProject();
    definition(smallProject, "stack").type = "row";
    if (definition(smallProject, "stack").shape.kind === "rectangle")
      Object.assign(definition(smallProject, "stack").shape, { width: 20, height: 20 });
    const small = game(smallProject);
    add(small, "large-card", "stack");
    const largeCard = small.components.find((component) => component.id === "large-card");
    if (largeCard === undefined) throw new Error("Missing large card");
    largeCard.definitionId = "card";
    const shrunk = layoutTable(small, { viewer: null, view: null, play: false }).zones.find(
      (item) => item.zoneId === "stack",
    );
    expect(shrunk?.pieces[0]?.box.width).toBeLessThan(20);
    expect(
      contains(
        shrunk?.box ?? { x: 0, y: 0, width: 0, height: 0 },
        shrunk?.pieces[0]?.box ?? { x: 0, y: 0, width: 0, height: 0 },
      ),
    ).toBe(true);
  });

  it("wraps and centres rectangular pools and places polygon pools on interior grid points", () => {
    const project = createDefaultProject();
    const pool = definition(project, "pool");
    pool.type = "pool";
    if (pool.shape.kind === "rectangle") Object.assign(pool.shape, { width: 150, height: 100 });
    const state = game(project);
    clearZone(state, "pool");
    for (let index = 0; index < 4; index += 1) add(state, `pool-${index}`, "pool");
    const laidOut = required(
      layoutTable(state, { viewer: null, view: null, play: false }).zones.find(
        (item) => item.zoneId === "pool",
      ),
      "pool layout",
    );
    expect(laidOut?.pieces).toHaveLength(4);
    for (const piece of laidOut.pieces) expect(contains(laidOut.box, piece.box, 3)).toBe(true);

    const tightProject = createDefaultProject();
    const tightPool = definition(tightProject, "pool");
    tightPool.type = "pool";
    if (tightPool.shape.kind === "rectangle")
      Object.assign(tightPool.shape, { width: 150, height: 40 });
    const tight = game(tightProject);
    clearZone(tight, "pool");
    for (let index = 0; index < 8; index += 1) add(tight, `tight-${index}`, "pool");
    const tightZone = required(
      layoutTable(tight, { viewer: null, view: null, play: false }).zones.find(
        (item) => item.zoneId === "pool",
      ),
      "tight pool",
    );
    for (const piece of tightZone.pieces) expect(contains(tightZone.box, piece.box, 3)).toBe(true);

    const polygonProject = createDefaultProject();
    definition(polygonProject, "pool").shape = {
      kind: "polygon",
      points: [
        { x: 10, y: 10 },
        { x: 200, y: 10 },
        { x: 100, y: 150 },
      ],
    };
    const polygon = game(polygonProject);
    clearZone(polygon, "pool");
    for (let index = 0; index < 4; index += 1) add(polygon, `polygon-${index}`, "pool");
    const polygonZone = required(
      layoutTable(polygon, { viewer: null, view: null, play: false }).zones.find(
        (item) => item.zoneId === "pool",
      ),
      "polygon layout",
    );
    expect(polygonZone?.polygon).toHaveLength(3);
    for (const piece of polygonZone.pieces)
      expect(contains(polygonZone.box, piece.box, 3)).toBe(true);
  });

  it("lists declared grid cells and shows only the top piece and count in a cell", () => {
    const project = createDefaultProject();
    definition(project, "grid").grid = { rows: 2, columns: 2 };
    const state = game(project);
    clearZone(state, "grid");
    add(state, "grid-a", "grid", { row: 0, column: 0 });
    add(state, "grid-b", "grid", { row: 0, column: 0 });
    const laidOut = required(
      layoutTable(state, { viewer: null, view: null, play: false }).zones.find(
        (item) => item.zoneId === "grid",
      ),
      "grid layout",
    );
    expect(laidOut.cells).toHaveLength(4);
    const inCell = laidOut.pieces.filter(
      (piece) => piece.cell?.row === 0 && piece.cell?.column === 0,
    );
    expect(inCell).toHaveLength(2);
    expect(inCell.at(-1)?.componentId).toBe("grid-b");
    expect(
      laidOut.cells.find((cell) => cell.cell.row === 0 && cell.cell.column === 0)?.count,
    ).toBe(2);
    const undeclared = game();
    const grid = layoutTable(undeclared, { viewer: null, view: null, play: false }).zones.find(
      (item) => item.zoneId === "grid",
    );
    expect(grid?.cells).toEqual([]);

    const piled = game();
    clearZone(piled, "grid");
    add(piled, "piled-a", "grid", { row: 0, column: 0 });
    add(piled, "piled-b", "grid", { row: 0, column: 0 });
    const piledGrid = layoutTable(piled, { viewer: null, view: null, play: false }).zones.find(
      (item) => item.zoneId === "grid",
    );
    expect(piledGrid?.cells).toHaveLength(1);
    expect(piledGrid?.cells[0]?.count).toBe(2);
    expect(piledGrid?.pieces).toHaveLength(2);
    expect(piledGrid?.pieces.at(-1)?.componentId).toBe("piled-b");
  });

  it("redacts hidden zones and hidden components for both Regicide seats", () => {
    const project = samples.find((sample) => sample.id === "regicide")?.load();
    if (project === undefined) throw new Error("Missing Regicide");
    const state = game(project, 2);
    for (const seat of state.seats) {
      const view = viewFor(state, seat.id);
      const result = layoutTable(state, { viewer: seat.id, view, play: true });
      const json = JSON.stringify(result);
      const visible = new Set(view.components.map((component) => component.id));
      for (const component of state.components)
        if (!visible.has(component.id)) {
          expect(json).not.toContain(component.id);
          const name = project.componentDefinitions.find(
            (item) => item.id === component.definitionId,
          )?.name;
          if (name !== undefined) expect(json).not.toContain(name);
        }
      for (const laidOut of result.zones)
        if (laidOut.hidden) {
          expect(
            laidOut.pieces.every((piece) => piece.componentId === null && piece.face === "back"),
          ).toBe(true);
          expect(laidOut.pieces.length).toBeLessThanOrEqual(
            laidOut.definition.type === "stack" ? 3 : 8,
          );
        }
    }
  });

  it("leaves out zones that lie on a hidden piece", () => {
    const project = createDefaultProject();
    definition(project, "pool").visibility = "hidden-from-all";
    const state = game(project);
    const view = viewFor(state, "s1");
    const open = layoutTable(state, { viewer: "s1", view: null, play: false });
    const seen = layoutTable(state, { viewer: "s1", view, play: false });
    expect(open.zones.some((zone) => zone.zoneId === "board-pool")).toBe(true);
    expect(seen.zones.some((zone) => zone.zoneId === "board-pool")).toBe(false);
    expect(JSON.stringify(seen.zones)).not.toContain("board-pool");
  });

  it("does not show in which cell of a hidden grid a piece lies", () => {
    const layoutOf = (row: number, column: number) => {
      const project = createDefaultProject();
      const grid = definition(project, "grid");
      grid.visibility = "hidden-from-all";
      grid.grid = { rows: 3, columns: 3 };
      const state = game(project);
      clearZone(state, "grid");
      add(state, "secret", "grid", { row, column });
      const view = viewFor(state, "s1");
      const { zones } = layoutTable(state, { viewer: "s1", view, play: false });
      return zones.find((zone) => zone.zoneId === "grid");
    };
    expect(layoutOf(0, 0)?.pieces).toHaveLength(1);
    expect(layoutOf(0, 0)).toEqual(layoutOf(2, 1));
  });

  it("scales a polygon together with the piece it lies on", () => {
    const project = createDefaultProject();
    definition(project, "board-pool").shape = {
      kind: "polygon",
      points: [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
        { x: 300, y: 200 },
        { x: 0, y: 200 },
      ],
    };
    definition(project, "pool").shape = { kind: "rectangle", x: 0, y: 0, width: 154, height: 104 };
    const { zones } = layoutTable(game(project), { viewer: null, view: null, play: false });
    const zone = required(
      zones.find((candidate) => candidate.zoneId === "board-pool"),
      "board-pool",
    );
    const xs = zone.polygon.map((point) => point.x);
    const ys = zone.polygon.map((point) => point.y);
    expect(zone.box.width).toBeLessThan(300);
    expect(Math.max(...xs)).toBeCloseTo(zone.box.x + zone.box.width);
    expect(Math.max(...ys)).toBeCloseTo(zone.box.y + zone.box.height);
  });

  it("reads the side of a state from its own definition, also with colons in IDs", () => {
    const project = createDefaultProject();
    const token = required(
      project.componentDefinitions.find((candidate) => candidate.id === "token"),
      "token",
    );
    token.states = [{ id: "b:c", name: "Up", side: "front" }];
    project.componentDefinitions.push({
      ...structuredClone(token),
      id: "token:b",
      states: [{ id: "c", name: "Down", side: "back" }],
    });
    const state = game(project);
    add(state, "first", "stack");
    add(state, "second", "stack");
    const first = required(state.components.at(-2), "first");
    const second = required(state.components.at(-1), "second");
    first.state = "b:c";
    second.definitionId = "token:b";
    second.state = "c";
    const { zones } = layoutTable(state, { viewer: null, view: null, play: false });
    const pieces = zones.flatMap((zone) => zone.pieces);
    expect(pieces.find((piece) => piece.key === "first")?.face).toBe("front");
    expect(pieces.find((piece) => piece.key === "second")?.face).toBe("back");
  });

  it("omits play helpers and their hosted zones, and lays out the hand tray separately", () => {
    const project = createDefaultProject();
    definition(project, "pool").shownInPlay = false;
    const state = game(project);
    const play = layoutTable(state, { viewer: "s1", view: viewFor(state, "s1"), play: true });
    expect(play.zones.some((item) => item.zoneId === "pool" || item.zoneId === "board-pool")).toBe(
      false,
    );
    const design = layoutTable(state, { viewer: null, view: null, play: false });
    expect(design.zones.some((item) => item.zoneId === "pool")).toBe(true);
    expect(design.zones.some((item) => item.zoneId === "board-pool")).toBe(true);

    const regicide = samples.find((sample) => sample.id === "regicide")?.load();
    if (regicide === undefined) throw new Error("Missing Regicide");
    const regicideState = game(regicide, 2);
    const tray = layoutTable(regicideState, {
      viewer: "s1",
      view: viewFor(regicideState, "s1"),
      play: true,
    });
    const hand = tray.zones.find((item) => item.zoneId === "hand::s1");
    expect(hand?.tray).toBe(true);
    expect(hand?.box.x).toBe(0);
    expect(hand?.box.y).toBe(0);
    expect(tray.content).not.toEqual({
      x: 0,
      y: 0,
      width: regicide.table.width,
      height: regicide.table.height,
    });
    for (let index = 1; index < (hand?.pieces.length ?? 0); index += 1) {
      const previous = hand?.pieces[index - 1]?.box;
      const current = hand?.pieces[index]?.box;
      if (previous !== undefined && current !== undefined)
        expect(current.x - (previous.x + previous.width)).toBeCloseTo(3);
    }
    const narrowProject = regicide;
    const narrowShape = definition(narrowProject, "hand").shape;
    if (narrowShape.kind === "rectangle") narrowShape.width = 20;
    const narrow = game(narrowProject, 2);
    const narrowHand = required(
      layoutTable(narrow, { viewer: "s1", view: viewFor(narrow, "s1"), play: true }).zones.find(
        (item) => item.zoneId === "hand::s1",
      ),
      "narrow hand",
    );
    for (let index = 1; index < narrowHand.pieces.length; index += 1) {
      const previous = required(narrowHand.pieces[index - 1], "previous tray piece").box;
      const current = required(narrowHand.pieces[index], "current tray piece").box;
      expect(current.x - (previous.x + previous.width)).toBeCloseTo(3);
    }
  });

  it("hides empty whenNotEmpty zones only during Play", () => {
    const project = createDefaultProject();
    definition(project, "pool").shownInPlay = "whenNotEmpty";
    const empty = game(project);
    clearZone(empty, "pool");
    const view = viewFor(empty, "s1");
    const play = layoutTable(empty, { viewer: "s1", view, play: true });
    expect(play.zones.some((item) => item.zoneId === "pool")).toBe(false);
    const design = layoutTable(empty, { viewer: null, view: null, play: false });
    expect(design.zones.some((item) => item.zoneId === "pool")).toBe(true);

    const filled = game(project);
    const filledPlay = layoutTable(filled, {
      viewer: "s1",
      view: viewFor(filled, "s1"),
      play: true,
    });
    expect(filledPlay.zones.some((item) => item.zoneId === "pool")).toBe(true);
  });

  it("places hosted zones relative to scaled hosts and reports host cycles", () => {
    const state = game();
    const result = layoutTable(state, { viewer: null, view: null, play: false });
    const board = result.zones
      .find((item) => item.zoneId === "pool")
      ?.pieces.find((piece) => piece.componentId === "board");
    const hosted = result.zones.find((item) => item.zoneId === "board-pool");
    expect(board).toBeDefined();
    expect(hosted?.box.width).toBeCloseTo(100 * ((board?.box.width ?? 0) / 300));
    const reversed = game();
    reversed.zones.reverse();
    const reversedResult = layoutTable(reversed, { viewer: null, view: null, play: false });
    expect(reversedResult.zones.findIndex((item) => item.zoneId === "pool")).toBeLessThan(
      reversedResult.zones.findIndex((item) => item.zoneId === "board-pool"),
    );
    const cyclic = game();
    const cyclicDefinition = cyclic.project.zoneDefinitions.find((item) => item.id === "pool");
    if (cyclicDefinition === undefined) throw new Error("Missing pool definition");
    cyclicDefinition.host = { kind: "component", componentId: "board" };
    expect(() => layoutTable(cyclic, { viewer: null, view: null, play: false })).toThrow(/pool/);
  });

  it("redacts an individual hidden piece without hiding its visible zone", () => {
    const state = game();
    const view = viewFor(state, "s1");
    view.components = view.components.filter((component) => component.id !== "card");
    const hand = view.zones.find((item) => item.id === "hand::s1");
    if (hand === undefined) throw new Error("Missing view hand");
    hand.componentIds = [];
    const result = layoutTable(state, { viewer: "s1", view, play: true });
    const laidOut = required(
      result.zones.find((item) => item.zoneId === "hand::s1"),
      "hand layout",
    );
    expect(laidOut.hidden).toBe(false);
    expect(laidOut.pieces).toHaveLength(1);
    expect(laidOut.pieces[0]?.componentId).toBeNull();
    expect(laidOut.pieces[0]?.face).toBe("back");
    expect(laidOut.pieces[0]?.back).toMatchObject({
      layoutId: "",
      title: "Verso",
      text: "",
      image: "card-back.png",
      icons: [],
      fields: {},
    });
    expect(laidOut.pieces[0]?.back?.style).toBeDefined();
    expect(JSON.stringify(laidOut.pieces[0]?.back)).not.toContain(" Dos ");
    for (const zone of result.zones)
      for (const piece of zone.pieces)
        if (piece.componentId !== null) expect(piece.back).toBeNull();
    expect(JSON.stringify(result)).not.toContain('"card"');
  });

  it("uses the table size when no zones are shown", () => {
    const project = createDefaultProject();
    for (const item of project.zoneDefinitions) item.shownInPlay = false;
    const state = game(project);
    const result = layoutTable(state, { viewer: "s1", view: viewFor(state, "s1"), play: true });
    expect(result.zones).toEqual([]);
    expect(result.content).toEqual({
      x: 0,
      y: 0,
      width: project.table.width,
      height: project.table.height,
    });
  });

  it("keeps every Design zone separate", () => {
    for (const sample of samples) {
      const state = game(sample.load(), 2);
      const result = layoutTable(state, {
        viewer: null,
        view: null,
        play: false,
        seat: state.seats[0]!.id,
      });
      const zones = result.zones.filter((zone) => !zone.tray);
      for (let left = 0; left < zones.length; left += 1) {
        for (let right = left + 1; right < zones.length; right += 1) {
          const a = zones[left]!;
          const b = zones[right]!;
          expect(
            intersects(a.box, b.box),
            `${sample.id}: ${a.zoneId} overlaps ${b.zoneId}`,
          ).toBe(false);
        }
      }
    }
  });

  it("checks every sample, seat count, and viewer for containment and grid separation", () => {
    for (const sample of samples) {
      const project = sample.load();
      const range = project.seatRange ?? { minimum: 2, maximum: 2 };
      for (let count = range.minimum; count <= range.maximum; count += 1) {
        const state = game(project, count);
        const viewers: Seat[] = [...state.seats];
        for (const viewer of viewers) {
          const result = layoutTable(state, {
            viewer: viewer.id,
            view: viewFor(state, viewer.id),
            play: true,
          });
          for (const laidOut of result.zones)
            for (const piece of laidOut.pieces) {
              if (laidOut.definition.type !== "stack" && !laidOut.tray)
                expect(
                  contains(laidOut.box, piece.box, 3),
                  `${sample.id}/${count}/${viewer.id}/${laidOut.zoneId}`,
                ).toBe(true);
            }
          for (const laidOut of result.zones)
            if (laidOut.definition.type === "grid") {
              const pieces = laidOut.pieces.filter((piece) => piece.cell !== null);
              for (let left = 0; left < pieces.length; left += 1)
                for (let right = left + 1; right < pieces.length; right += 1) {
                  const a = pieces[left],
                    b = pieces[right];
                  if (
                    a !== undefined &&
                    b !== undefined &&
                    (a.cell?.row !== b.cell?.row || a.cell?.column !== b.cell?.column)
                  )
                    expect(intersects(a.box, b.box)).toBe(false);
                }
            }
        }
      }
    }
  });
});
