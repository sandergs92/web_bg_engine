import { initializeGame, viewFor } from "@web-bg/engine";
import type { GameState, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { componentName, zoneName } from "../src/playMoves.js";
import { samples } from "../src/samples/index.js";
import { TableStage } from "../src/table/stage/TableStage.js";
import type { SceneItem } from "../src/table/scene.js";
import { renderWithTheme } from "./render.js";

function seats(): Seat[] {
  return Array.from({ length: 2 }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "human",
    displayName: `Player ${index + 1}`,
    attributes: [],
  }));
}

function game(sampleId: string): GameState {
  const sample = samples.find((candidate) => candidate.id === sampleId);
  if (sample === undefined) throw new Error(`Missing ${sampleId}`);
  const project = sample.load();
  const layout = project.layouts[0];
  if (layout === undefined) throw new Error(`Missing layout for ${sampleId}`);
  return initializeGame(project, layout.id, seats(), 42).state;
}

function renderStage(state: GameState, describe: (item: SceneItem) => string | null): string {
  const viewer = "s1";
  const view = viewFor(state, viewer);
  return renderWithTheme(
    <TableStage
      state={state}
      view={view}
      viewer={viewer}
      play={true}
      values={view.derivedValues ?? {}}
      insets={{ top: 12, right: 12, bottom: 12, left: 12 }}
      interaction={{ selected: null, legalPieces: new Set(), legalTargets: [] }}
      names={{
        piece: (id) => componentName(state, id) ?? "Piece",
        zone: (id) => zoneName(state, id) ?? "Zone",
      }}
      describe={describe}
    />,
  );
}

function description(state: GameState) {
  return (item: SceneItem): string | null => {
    if (item.kind === "piece" && item.piece.componentId !== null) {
      return `Play ${componentName(state, item.piece.componentId) ?? "Piece"}`;
    }
    if (item.kind === "cell") {
      return `Row ${item.cell.row + 1}, column ${item.cell.column + 1}`;
    }
    if (item.kind === "zone") return zoneName(state, item.zoneId) ?? "Zone";
    return null;
  };
}

describe("TableStage server rendering", () => {
  it("renders the canvas label and one focus proxy for every usable cell", () => {
    const state = game("tic-tac-toe");
    const html = renderStage(state, description(state));
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Game table"');
    expect(html).toContain('aria-label="Row 1, column 1"');
    expect(html).toContain('aria-label="Row 3, column 3"');
    expect(html.match(/aria-label="Row /g)).toHaveLength(9);
    expect(html).not.toContain("cell:board");
  });

  it("does not put hidden names or IDs into labels and proxies", () => {
    const state = game("regicide");
    const view = viewFor(state, "s1");
    const visible = new Set(view.components.map((component) => component.id));
    const visibleNames = new Set(
      state.components
        .filter((component) => visible.has(component.id))
        .map((component) => componentName(state, component.id)),
    );
    const html = renderStage(state, description(state));
    expect(html).toContain("Play 7 of Hearts");
    for (const component of state.components) {
      if (visible.has(component.id)) continue;
      expect(html).not.toContain(component.id);
      const name = componentName(state, component.id);
      if (name !== undefined && !visibleNames.has(name)) expect(html).not.toContain(name);
    }
  });
});
