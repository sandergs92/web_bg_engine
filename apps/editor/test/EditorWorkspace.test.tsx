// @ts-expect-error Node types are not installed in this test project.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import EditorWorkspace, { canUndoWorkspace, nextMode, snapshotEditor, undoEditorSnapshot } from "../src/EditorWorkspace.js";
import { createDefaultProject } from "../src/project.js";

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

  it("toggles design and play modes", () => {
    expect(nextMode("design")).toBe("play");
    expect(nextMode("play")).toBe("design");
  });
});
