// @ts-expect-error Node types are not installed in this test project.
import { readFileSync } from "node:fs";
import { initializeGame } from "@web-bg/engine";
import type { ZoneShape } from "@web-bg/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import EditorWorkspace, {
  CanvasError,
  canUndoWorkspace,
  canvasZoneIdForDefinition,
  commitComponentMove,
  commitDefinitionDrop,
  commitZoneGeometry,
  definitionIdForCanvasZone,
  nextMode,
  selectedCanvasZoneIdForSelection,
  seatCountOptions,
  snapshotEditor,
  undoEditorSnapshot,
} from "../src/EditorWorkspace.js";
import { createDefaultProject, createDefaultSeats } from "../src/project.js";

describe("EditorWorkspace", () => {
  it("server-renders the design shell, item list, canvas, and default component properties", () => {
    const html = renderToStaticMarkup(<EditorWorkspace />);
    for (const text of [
      "Untitled project", "Current mode: design", "Switch to play", "Game layout",
      "Design items", "Project items", "Components", "Zones", "Game layouts", "Card layouts",
      "board (board)", "pool", "Default layout", "Standard card", "Design canvas", "Properties",
      "Component", "Add state", "Add attribute", "board-image", "Game table",
    ]) expect(html).toContain(text);
    for (const id of ["component-selector", "game-layout-selector"]) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain('aria-label="Editor top bar"');
    expect(html).toContain('aria-label="Design items"');
    expect(html).toContain('aria-label="Design canvas"');
    expect(html).toContain('aria-label="Properties"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('id="seat-count-selector"');
    for (const id of ["project-name", "zone-name", "layout-name", "card-region-0-id"]) {
      expect(html).not.toContain(`id="${id}"`);
    }
  });

  it("server-renders local play with bot seats, manual moves, and the log", () => {
    const html = renderToStaticMarkup(<EditorWorkspace initialMode="play" />);
    for (const text of [
      "Current mode: play", "Switch to design", "Player 2 (bot)", "Game layout",
      "Manual move JSON", "Game log", "Play canvas", "Play sidebar",
    ]) expect(html).toContain(text);
    expect(html).toContain('id="game-layout-selector"');
    expect(html).toContain('class="play-canvas"');
    expect(html).toContain('class="play-sidebar"');
    expect(html).not.toContain("Design items");
  });

  it("server-renders top-bar history controls in Design and Play", () => {
    for (const initialMode of ["design", "play"] as const) {
      const html = renderToStaticMarkup(<EditorWorkspace initialMode={initialMode} />);
      const topBar = html.match(/<header class="editor-topbar"[\s\S]*?<\/header>/)?.[0] ?? "";
      expect(topBar).toMatch(/<button[^>]*disabled[^>]*>Undo<\/button>/);
      expect(topBar).toMatch(/<button(?![^>]*disabled)[^>]*>Reset<\/button>/);
      expect(topBar).toContain('id="game-layout-selector"');
      expect(topBar).toContain("Untitled project");
      expect(topBar).toContain(initialMode === "design" ? "Switch to play" : "Switch to design");
    }
  });

  it("server-renders independent visibility, log, and active-seat toggles", () => {
    const html = renderToStaticMarkup(<EditorWorkspace initialMode="play" />);
    const topBar = html.match(/<header class="editor-topbar"[\s\S]*?<\/header>/)?.[0] ?? "";
    expect(topBar).toContain("See everything");
    expect(topBar).not.toContain("checked");
    expect(html).toContain("Full local log (privileged)");
    expect(html).toContain("Follow the active seat");
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toMatch(/<input type="checkbox"\/>Full local log \(privileged\)/);
    expect(html).toMatch(/<input type="checkbox"\/>Show timing windows/);
    expect(html).toContain('aria-label="Game table"');
  });

  it("lists every allowed seat count and nothing without a seat range", () => {
    const project = createDefaultProject();
    expect(seatCountOptions(project)).toEqual([]);
    project.seatRange = { minimum: 1, maximum: 4 };
    expect(seatCountOptions(project)).toEqual([1, 2, 3, 4]);
    project.seatRange = { minimum: 2, maximum: 2 };
    expect(seatCountOptions(project)).toEqual([2]);
  });

  it("restores the latest detached Design snapshot purely", () => {
    const project = createDefaultProject();
    const first = snapshotEditor(project, "layout-default");
    const secondProject = { ...project, name: "Second" };
    const second = snapshotEditor(secondProject, "layout-default");
    const history = [first, second];

    const undone = undoEditorSnapshot(history);
    expect(undone?.snapshot.project.name).toBe("Second");
    expect(undone?.snapshot.layoutId).toBe("layout-default");
    expect(undone?.history).toEqual([first]);
    expect(history).toHaveLength(2);
    expect(undone?.snapshot.project).not.toBe(second.project);
    expect(undone?.history[0]).not.toBe(first);
    expect(undone?.history[0]?.project).not.toBe(first.project);
    expect(undone?.history[0]?.project.componentDefinitions).not.toBe(first.project.componentDefinitions);
    undone!.history[0]!.project.name = "Changed remaining";
    undone!.history[0]!.project.componentDefinitions[0]!.id = "changed-definition";
    expect(first.project.name).toBe("Untitled project");
    expect(first.project.componentDefinitions[0]?.id).toBe("board");
    secondProject.name = "Changed later";
    expect(undone?.snapshot.project.name).toBe("Second");
    expect(undoEditorSnapshot([])).toBeNull();
  });

  it("derives Undo availability by mode", () => {
    expect(canUndoWorkspace("play", 1, 0)).toBe(false);
    expect(canUndoWorkspace("play", 0, 1)).toBe(true);
    expect(canUndoWorkspace("design", 1, 0)).toBe(true);
    expect(canUndoWorkspace("design", 0, 0)).toBe(false);
    expect(canUndoWorkspace("play", 0, 0)).toBe(false);
  });

  it("server-renders only the selected properties editor", () => {
    const cases = [
      ["project", "project-name", "zone-name"],
      ["zone", "zone-name", "project-name"],
      ["gameLayout", "layout-name", "zone-name"],
      ["cardLayout", "card-region-0-id", "layout-name"],
    ] as const;
    for (const [selection, expected, absent] of cases) {
      const html = renderToStaticMarkup(<EditorWorkspace initialSelection={selection} />);
      expect(html).toContain(`id="${expected}"`);
      expect(html).not.toContain(`id="${absent}"`);
      expect(html).not.toContain('id="component-type"');
    }
  });

  it("keeps the canvas largest and stacks narrow shells", () => {
    const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
    for (const rule of [
      "grid-template-columns: minmax(9rem, 0.75fr) minmax(0, 2.5fr) minmax(15rem, 1fr)",
      "grid-template-columns: minmax(0, 2.5fr) minmax(15rem, 1fr)",
      "@media (max-width: 48rem)",
      'grid-template-areas: "canvas" "list" "properties"',
      'grid-template-areas: "canvas" "sidebar"',
      "max-height: 12rem",
    ]) expect(css).toContain(rule);
  });

  it("preserves geometry commit overrides and clears them on undo and reset", () => {
    const source = readFileSync(new URL("../src/EditorWorkspace.tsx", import.meta.url), "utf8");
    const geometry = source.match(/function handleZoneGeometryChange\([^)]*\): void \{([\s\S]*?)\n {2}\}/)?.[1] ?? "";
    const undo = source.match(/function undo\(\): void \{([\s\S]*?)\n {2}\}/)?.[1] ?? "";
    const reset = source.match(/function reset\(\): void \{([\s\S]*?)\n {2}\}/)?.[1] ?? "";
    expect(geometry).toMatch(/const override = canvasZoneOverride;[\s\S]*changeProject\(next\);[\s\S]*setCanvasZoneOverride\(override\);/);
    expect(undo.match(/setCanvasZoneOverride\(undefined\)/g)).toHaveLength(2);
    expect(reset).toContain("setCanvasZoneOverride(undefined);");
  });

  it("commits valid definition drops with initialization and first-seat ownership", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const projectBefore = structuredClone(project);
    const seatsBefore = structuredClone(seats);

    const updated = commitDefinitionDrop(project, "layout-default", "token", "hand", seats);
    const instance = updated.layouts[0]!.components.find((item) => item.id === "token-instance-1");
    expect(instance).toMatchObject({ definitionId: "token", zoneId: "hand", position: 1, owner: "s1" });
    expect(updated).not.toBe(project);
    expect(updated.layouts[0]).not.toBe(project.layouts[0]);
    expect(project).toEqual(projectBefore);
    expect(seats).toEqual(seatsBefore);
    const { state } = initializeGame(updated, "layout-default", seats, 42);
    expect(state.components.find((item) => item.id === "token-instance-1"))
      .toMatchObject({ zoneId: "hand::s1", owner: "s1" });
  });

  it("preserves the project when a definition or zone is invalid", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const before = structuredClone(project);
    for (const [definitionId, zoneId] of [["missing", "pool"], ["token", "missing"]] as const) {
      expect(() => commitDefinitionDrop(project, "layout-default", definitionId, zoneId, seats)).toThrow();
      expect(project).toEqual(before);
    }
  });

  it("commits valid component moves and rejects same-zone moves without mutation", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const before = structuredClone(project);
    const updated = commitComponentMove(project, "layout-default", "token", "pool", seats);
    expect(updated.layouts[0]!.components.find((item) => item.id === "token"))
      .toMatchObject({ zoneId: "pool", position: 1 });
    expect(updated.layouts[0]!.zones.find((item) => item.id === "pool")!.componentIds)
      .toEqual(["board", "token"]);
    const { state } = initializeGame(updated, "layout-default", seats, 42);
    expect(state.components.find((item) => item.id === "token")?.zoneId).toBe("pool");
    expect(project).toEqual(before);

    expect(() => commitComponentMove(project, "layout-default", "token", "board-pool", seats))
      .toThrow(/already in zone/);
    expect(project).toEqual(before);
  });

  it("preserves concrete per-seat targets and rejects repeated targets", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const before = structuredClone(project);

    const dropped = commitDefinitionDrop(project, "layout-default", "token", "hand", seats, "s2");
    expect(dropped.layouts[0]!.components.find((item) => item.id === "token-instance-1"))
      .toMatchObject({ zoneId: "hand", owner: "s2" });
    const droppedState = initializeGame(dropped, "layout-default", seats, 42).state;
    expect(droppedState.components.find((item) => item.id === "token-instance-1"))
      .toMatchObject({ zoneId: "hand::s2", owner: "s2" });
    expect(project).toEqual(before);

    const moved = commitComponentMove(project, "layout-default", "card", "hand", seats, "s2");
    expect(moved.layouts[0]!.components.find((item) => item.id === "card"))
      .toMatchObject({ zoneId: "hand", owner: "s2" });
    const movedState = initializeGame(moved, "layout-default", seats, 42).state;
    expect(movedState.components.find((item) => item.id === "card"))
      .toMatchObject({ zoneId: "hand::s2", owner: "s2" });
    expect(project).toEqual(before);
    const movedBefore = structuredClone(moved);
    expect(() => commitComponentMove(moved, "layout-default", "card", "hand", seats, "s2"))
      .toThrow(/already in zone/);
    expect(moved).toEqual(movedBefore);
  });

  it("rejects unknown target seats and retains an existing owner by default", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const before = structuredClone(project);
    for (const run of [
      () => commitDefinitionDrop(project, "layout-default", "token", "pool", seats, "missing"),
      () => commitComponentMove(project, "layout-default", "card", "pool", seats, "missing"),
      () => commitDefinitionDrop(project, "layout-default", "token", "hand", seats, "missing"),
      () => commitComponentMove(project, "layout-default", "card", "hand", seats, "missing"),
    ]) {
      expect(run).toThrow('Unknown target seat "missing"');
      expect(project).toEqual(before);
    }

    const handed = commitComponentMove(project, "layout-default", "card", "hand", seats, "s2");
    const pooled = commitComponentMove(handed, "layout-default", "card", "pool", seats);
    const returned = commitComponentMove(pooled, "layout-default", "card", "hand", seats);
    expect(returned.layouts[0]!.components.find((item) => item.id === "card"))
      .toMatchObject({ zoneId: "hand", owner: "s2" });
    const { state } = initializeGame(returned, "layout-default", seats, 42);
    expect(state.components.find((item) => item.id === "card"))
      .toMatchObject({ zoneId: "hand::s2", owner: "s2" });
    expect(project).toEqual(before);
  });

  it("commits valid rectangle moves and resizes with initialization and preserved inputs", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const projectBefore = structuredClone(project);
    const seatsBefore = structuredClone(seats);
    const shapes: ZoneShape[] = [
      { kind: "rectangle", x: 20, y: 30, width: 100, height: 80 },
      { kind: "rectangle", x: 10, y: 10, width: 120, height: 90 },
    ];
    for (const shape of shapes) {
      const shapeBefore = structuredClone(shape);
      const updated = commitZoneGeometry(project, "pool", shape, seats);
      const definition = updated.zoneDefinitions.find((zone) => zone.id === "pool")!;
      expect(definition.shape).toEqual(shape);
      expect(definition.shape).not.toBe(shape);
      expect(definition).not.toBe(project.zoneDefinitions.find((zone) => zone.id === "pool"));
      const { state } = initializeGame(updated, "layout-default", seats, 42);
      expect(state.project.zoneDefinitions.find((zone) => zone.id === "pool")?.shape).toEqual(shape);
      expect(project).toEqual(projectBefore);
      expect(seats).toEqual(seatsBefore);
      expect(shape).toEqual(shapeBefore);
    }
  });

  it("rejects nonpositive rectangles and invalid polygons without mutation", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const projectBefore = structuredClone(project);
    const seatsBefore = structuredClone(seats);
    const shapes: ZoneShape[] = [
      { kind: "rectangle", x: 10, y: 10, width: 0, height: 80 },
      { kind: "rectangle", x: 10, y: 10, width: 100, height: -1 },
      { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 20, y: 0 }] },
      { kind: "polygon", points: [{ x: 0, y: 0 }, { x: Number.NaN, y: 0 }, { x: 0, y: 20 }] },
    ];
    for (const shape of shapes) {
      const shapeBefore = structuredClone(shape);
      expect(() => commitZoneGeometry(project, "pool", shape, seats)).toThrow();
      expect(project).toEqual(projectBefore);
      expect(seats).toEqual(seatsBefore);
      expect(shape).toEqual(shapeBefore);
    }
  });

  it("rejects missing and ambiguous zone definitions without mutation", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const shape: ZoneShape = { kind: "rectangle", x: 20, y: 30, width: 100, height: 80 };
    const projectBefore = structuredClone(project);
    const seatsBefore = structuredClone(seats);
    const shapeBefore = structuredClone(shape);
    expect(() => commitZoneGeometry(project, "missing", shape, seats))
      .toThrow('Zone "missing" must match exactly one definition.');
    expect(project).toEqual(projectBefore);
    expect(seats).toEqual(seatsBefore);
    expect(shape).toEqual(shapeBefore);

    const ambiguous = structuredClone(project);
    ambiguous.zoneDefinitions.push(structuredClone(ambiguous.zoneDefinitions.find((zone) => zone.id === "pool")!));
    const ambiguousBefore = structuredClone(ambiguous);
    expect(() => commitZoneGeometry(ambiguous, "pool", shape, seats))
      .toThrow('Zone "pool" must match exactly one definition.');
    expect(ambiguous).toEqual(ambiguousBefore);
    expect(seats).toEqual(seatsBefore);
    expect(shape).toEqual(shapeBefore);
  });

  it("maps per-seat, shared, and custom canvas zone IDs in both directions", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const custom = structuredClone(project);
    custom.layouts[0]!.zones.find((zone) => zone.definitionId === "stack")!.id = "custom-stack";
    const state = initializeGame(custom, "layout-default", seats, 42).state;

    expect(canvasZoneIdForDefinition(state, "hand", "s2")).toBe("hand::s2");
    expect(canvasZoneIdForDefinition(state, "pool", "s2")).toBe("pool");
    expect(canvasZoneIdForDefinition(state, "stack", "s1")).toBe("custom-stack");
    expect(definitionIdForCanvasZone(state, "hand::s2")).toBe("hand");
    expect(definitionIdForCanvasZone(state, "custom-stack")).toBe("stack");
    expect(definitionIdForCanvasZone(state, "missing")).toBeUndefined();
    expect(canvasZoneIdForDefinition(state, "missing", "s1")).toBeUndefined();

    const unused = structuredClone(state);
    unused.zones = unused.zones.filter((zone) => zone.definitionId !== "pool");
    expect(canvasZoneIdForDefinition(unused, "pool", "s1")).toBeUndefined();

    const ambiguous = structuredClone(state);
    ambiguous.zones.push(structuredClone(ambiguous.zones.find((zone) => zone.id === "pool")!));
    expect(canvasZoneIdForDefinition(ambiguous, "pool", "s1")).toBeUndefined();
    expect(definitionIdForCanvasZone(ambiguous, "pool")).toBeUndefined();

    const duplicateDefinition = structuredClone(state);
    duplicateDefinition.project.zoneDefinitions.push(
      structuredClone(duplicateDefinition.project.zoneDefinitions.find((zone) => zone.id === "pool")!),
    );
    expect(canvasZoneIdForDefinition(duplicateDefinition, "pool", "s1")).toBeUndefined();
  });

  it("preserves clicked concrete zone overrides with safe selection fallback", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const custom = structuredClone(project);
    custom.layouts[0]!.zones.find((zone) => zone.definitionId === "stack")!.id = "custom-stack";
    const state = initializeGame(custom, "layout-default", seats, 42).state;

    expect(selectedCanvasZoneIdForSelection(state, "hand", "s1")).toBe("hand::s1");
    expect(selectedCanvasZoneIdForSelection(state, "hand", "s1", "hand::s2")).toBe("hand::s2");
    expect(selectedCanvasZoneIdForSelection(state, "hand", "s1", "missing")).toBe("hand::s1");
    expect(selectedCanvasZoneIdForSelection(state, "stack", "s1", "custom-stack")).toBe("custom-stack");
    expect(selectedCanvasZoneIdForSelection(state, "pool", "s1", "hand::s2")).toBe("pool");

    const ambiguous = structuredClone(state);
    ambiguous.zones.push(structuredClone(ambiguous.zones.find((zone) => zone.id === "hand::s2")!));
    expect(selectedCanvasZoneIdForSelection(ambiguous, "hand", "s1", "hand::s2")).toBe("hand::s1");
  });

  it("resolves a canvas callback instance before committing geometry without mutation", () => {
    const project = createDefaultProject();
    const seats = createDefaultSeats();
    const state = initializeGame(project, "layout-default", seats, 42).state;
    const stateBefore = structuredClone(state);
    const projectBefore = structuredClone(project);
    const seatsBefore = structuredClone(seats);
    const shape: ZoneShape = { kind: "rectangle", x: 20, y: 120, width: 160, height: 80 };
    const shapeBefore = structuredClone(shape);

    const definitionId = definitionIdForCanvasZone(state, "hand::s2");
    expect(definitionId).toBe("hand");
    const updated = commitZoneGeometry(project, definitionId!, shape, seats);
    expect(updated.zoneDefinitions.find((zone) => zone.id === "hand")?.shape).toEqual(shape);
    expect(updated.zoneDefinitions.find((zone) => zone.id === "pool")?.shape)
      .toEqual(project.zoneDefinitions.find((zone) => zone.id === "pool")?.shape);
    const { state: nextState } = initializeGame(updated, "layout-default", seats, 42);
    expect(nextState.zones.find((zone) => zone.id === "hand::s2")).toBeDefined();
    expect(nextState.project.zoneDefinitions.find((zone) => zone.id === "hand")?.shape).toEqual(shape);
    expect(state).toEqual(stateBefore);
    expect(project).toEqual(projectBefore);
    expect(seats).toEqual(seatsBefore);
    expect(shape).toEqual(shapeBefore);
  });

  it("server-renders draggable definitions, instructions, and canvas error states", () => {
    const html = renderToStaticMarkup(<EditorWorkspace />);
    expect(html).toContain("Drag components onto a zone, or select one for properties.");
    expect(html.match(/draggable="true"/g)).toHaveLength(4);
    expect(renderToStaticMarkup(<CanvasError message={null} />)).toBe("");
    const error = renderToStaticMarkup(<CanvasError message="Drop failed" />);
    expect(error).toContain('role="alert"');
    expect(error).toContain("Drop failed");
  });

  it("toggles design and play modes", () => {
    expect(nextMode("design")).toBe("play");
    expect(nextMode("play")).toBe("design");
  });
});
