// @ts-expect-error Node types are not installed in this test project.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import EditorWorkspace, { nextMode } from "../src/EditorWorkspace.js";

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
