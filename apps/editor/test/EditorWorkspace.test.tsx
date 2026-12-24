import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import EditorWorkspace, { nextMode } from "../src/EditorWorkspace.js";

describe("EditorWorkspace", () => {
  it("server-renders the design shell, every editor section, and canvas", () => {
    const html = renderToStaticMarkup(<EditorWorkspace />);
    for (const text of [
      "Untitled project", "Current mode: design", "Switch to play", "Project",
      "Component", "Add state", "Add attribute", "board-image", "Card layout",
      "Zone", "Game layout", "Layout", "Game table",
    ]) expect(html).toContain(text);
    for (const id of ["component-selector", "card-layout-selector", "zone-selector", "game-layout-selector"]) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("server-renders local play with bot seats, manual moves, and the log", () => {
    const html = renderToStaticMarkup(<EditorWorkspace initialMode="play" />);
    for (const text of [
      "Current mode: play", "Switch to design", "Player 2 (bot)",
      "Manual move JSON", "Game log",
    ]) expect(html).toContain(text);
  });

  it("toggles design and play modes", () => {
    expect(nextMode("design")).toBe("play");
    expect(nextMode("play")).toBe("design");
  });
});
