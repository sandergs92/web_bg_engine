import { createDefaultWorkspaceState } from "./fixtures/defaultProject.js";
import { describe, expect, it, vi } from "vitest";

import { applyEdit, endEditGroup, plainError } from "../src/design/edit.js";
import { setZoneGrid, setZoneShape } from "../src/design/edits/zones.js";
import { applyPlayMove } from "../src/playSession.js";
import { samples } from "../src/samples/index.js";
import {
  changeSeatCount,
  createWorkspaceState,
  openProject,
  redoDesign,
  setSession,
  undoDesign,
} from "../src/workspaceState.js";

describe("design edit history", () => {
  it("joins keyed edits for 600 ms and separates them after a group ends", () => {
    let state = createDefaultWorkspaceState();
    const original = state;
    const rename = (name: string) => (project: typeof state.project) => ({
      ...project,
      name,
    });
    const first = applyEdit(state, rename("First"), { key: "name", now: 1000 });
    expect(first.error).toBeNull();
    state = first.state;
    state = applyEdit(state, rename("Second"), { key: "name", now: 1500 }).state;
    expect(state.history).toHaveLength(1);
    state = applyEdit(state, rename("Third"), { key: "name", now: 2101 }).state;
    expect(state.history).toHaveLength(2);
    state = endEditGroup(state);
    state = applyEdit(state, rename("Fourth"), { key: "name", now: 2102 }).state;
    expect(state.history).toHaveLength(3);
    const once = undoDesign(state);
    expect(once.project.name).toBe("Third");
    expect(undoDesign(once).project.name).toBe("Second");
    expect(redoDesign(once).project.name).toBe("Fourth");
    expect(original.project.name).not.toBe("Fourth");
  });

  it("does not add a step for a JSON no-op or share a deep project clone", () => {
    const state = createDefaultWorkspaceState();
    const unchanged = applyEdit(state, (project) => ({ ...project }));
    expect(unchanged.state).toBe(state);
    expect(unchanged.state.history).toHaveLength(0);
    const definitions = state.project.componentDefinitions;
    const changed = applyEdit(state, (project) => ({ ...project, name: "Changed" }));
    expect(changed.state.project.componentDefinitions).toBe(definitions);
    expect(changed.state.history[0]?.project).toBe(state.project);
  });

  it("returns plain errors without internal IDs and leaves the state intact", () => {
    let state = createDefaultWorkspaceState();
    state = {
      ...state,
      project: {
        ...state.project,
        zoneDefinitions: state.project.zoneDefinitions.map((zone) =>
          zone.id === "grid" ? { ...zone, name: "Playing cells" } : zone,
        ),
        componentDefinitions: state.project.componentDefinitions.map((piece) =>
          piece.id === "die" ? { ...piece, name: "Roll die" } : piece,
        ),
      },
    };
    const withGrid = setZoneGrid(state.project, "grid", { rows: 1, columns: 1 });
    const bad = {
      ...withGrid,
      layouts: withGrid.layouts.map((layout) => ({
        ...layout,
        components: layout.components.map((component) =>
          component.definitionId === "die"
            ? { ...component, cell: { row: 4, column: 4 } }
            : component,
        ),
      })),
    };
    const result = applyEdit(state, () => bad);
    expect(result.state).toBe(state);
    expect(result.error).toMatch(/cell outside the grid/i);
    expect(result.error).toContain("Roll die");
    expect(result.error).not.toContain('"die"');
    expect(result.error).not.toContain('"grid"');

    const shape = applyEdit(state, (project) =>
      setZoneShape(project, "grid", {
        kind: "polygon",
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      }),
    );
    expect(shape.error).toMatch(/at least three points/i);
    expect(shape.state).toBe(state);
  });

  it("translates card-face and supply diagnostics without IDs", () => {
    const state = createDefaultWorkspaceState();
    const badCard = structuredClone(state.project);
    const card = badCard.componentDefinitions.find((piece) => piece.id === "card")!;
    if (card.appearance?.kind !== "card") throw new Error("Missing card appearance.");
    card.appearance.front.fields.rank = "seven";
    const cardResult = applyEdit(state, () => badCard);
    expect(cardResult.error).toMatch(/card face.*value/i);
    expect(cardResult.error).not.toContain('"rank"');

    const badSupply = structuredClone(state.project);
    badSupply.componentDefinitions.find((piece) => piece.id === "token")!.quantity = 0;
    const supplyResult = applyEdit(state, () => badSupply);
    expect(supplyResult.error).toMatch(/supply allows/i);
    expect(supplyResult.error).not.toContain('"token"');
  });

  it("keeps the running game for presentation-only edits", () => {
    let state = createDefaultWorkspaceState();
    const move = {
      id: "move-1",
      type: "component.move" as const,
      actor: "s1",
      payload: { componentId: "token", toZoneId: "pool", position: null, cell: null },
    };
    state = setSession(state, applyPlayMove(state.session!, move));
    const session = state.session;
    const canvasState = state.canvasState;
    const result = applyEdit(state, (project) => ({
      ...project,
      name: "Presentation only",
      description: "No rules changed",
      table: { ...project.table, width: 700, snapGrid: { width: 5, height: 5 } },
      rulebook: { ...project.rulebook, markdown: "Same rules" },
    }));
    expect(result.error).toBeNull();
    expect(result.state.session).not.toBe(session);
    expect(result.state.canvasState).not.toBe(canvasState);
    expect(result.state.session?.moves).toEqual(session?.moves);
    expect(result.state.session?.state.components).toBe(session?.state.components);
    expect(result.state.canvasState.components).toBe(canvasState.components);
    expect(result.state.session?.state.project).toBe(result.state.project);
    expect(result.state.canvasState.project).toBe(result.state.project);
    expect(
      result.state.session?.states.every((state) => state.project === result.state.project),
    ).toBe(true);
    expect(result.state.project.name).toBe("Presentation only");

    const restarted = applyEdit(state, (project) => ({
      ...project,
      zoneDefinitions: project.zoneDefinitions.map((zone) =>
        zone.id === "pool" ? { ...zone, name: "Renamed zone" } : zone,
      ),
    }));
    expect(restarted.state.session).not.toBe(session);
    expect(restarted.state.canvasState).not.toBe(canvasState);
  });

  it("starts a new undo group after opening another project", async () => {
    let state = createDefaultWorkspaceState();
    state = applyEdit(state, (project) => ({ ...project, name: "First" }), {
      key: "project-name",
      now: 1000,
    }).state;
    const other = samples.find((sample) => sample.id === "tic-tac-toe")!.load();
    state = await openProject(state, other);
    state = applyEdit(state, (project) => ({ ...project, name: "Second" }), {
      key: "project-name",
      now: 1100,
    }).state;
    expect(state.history).toHaveLength(1);
  });

  it("restores the seat count that fits undo and redo projects", () => {
    let state = createWorkspaceState("tic-tac-toe");
    state = applyEdit(state, (project) => ({
      ...project,
      seatRange: { minimum: 3, maximum: 3 },
    })).state;
    state = changeSeatCount(state, 3);
    const undone = undoDesign(state);
    expect(undone.startError).toBeNull();
    expect(undone.seats).toHaveLength(2);
    const redone = redoDesign(undone);
    expect(redone.startError).toBeNull();
    expect(redone.seats).toHaveLength(3);
  });

  it("accepts an ordinary edit for every shipped sample", () => {
    for (const sample of samples) {
      const state = createWorkspaceState(sample.id);
      const result = applyEdit(state, (project) => ({ ...project, name: "Edited sample" }));
      expect(result.error, sample.id).toBeNull();
    }
  });

  it("uses the generic sentence and logs unknown engine diagnostics", () => {
    const state = createDefaultWorkspaceState();
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    try {
      const result = applyEdit(state, () => {
        throw new Error("mystery engine diagnostic");
      });
      expect(result.error).toBe("That change is not possible here.");
      expect(debug).toHaveBeenCalledWith("mystery engine diagnostic");
      expect(plainError(new Error("unknown"), state.project)).toBe(
        "That change is not possible here.",
      );
    } finally {
      debug.mockRestore();
    }
  });
});
