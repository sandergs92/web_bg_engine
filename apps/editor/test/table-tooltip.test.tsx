import { initializeGame, viewFor } from "@web-bg/engine";
import type { GameState, Seat } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { componentName, zoneName } from "../src/playMoves.js";
import { samples } from "../src/samples/index.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";
import { layoutTable } from "../src/table/layout.js";
import type { TableLayout } from "../src/table/layout.js";
import { buildScene } from "../src/table/scene.js";
import type { Scene, SceneItem } from "../src/table/scene.js";
import { StageTooltip } from "../src/table/stage/StageTooltip.js";
import { sceneTooltipText } from "../src/table/stage/tooltipText.js";
import { TableStage } from "../src/table/stage/TableStage.js";
import { tablePalette } from "../src/theme/palette.js";
import { renderWithTheme } from "./render.js";

const seats: Seat[] = [
  { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
  { id: "s2", kind: "human", displayName: "Player 2", attributes: [] },
];

function regicide(): GameState {
  const sample = samples.find((candidate) => candidate.id === "regicide");
  if (sample === undefined) throw new Error("Missing Regicide");
  return initializeGame(sample.load(), "regicide-layout", seats, 42).state;
}

function sceneFor(state: GameState): { scene: Scene; layout: TableLayout } {
  const viewer = "s1";
  const view = viewFor(state, viewer);
  const layout = layoutTable(state, { viewer, view, play: true });
  const scene = buildScene({
    state,
    layout,
    view,
    viewer,
    values: view.derivedValues ?? {},
    size: { width: 1200, height: 800 },
    insets: { top: 12, right: 12, bottom: 12, left: 12 },
    camera: null,
    measure: (text, size) => text.length * size * 0.55,
  });
  return { scene, layout };
}

const names = (state: GameState) => ({
  piece: (id: string) => componentName(state, id) ?? "Piece",
  zone: (id: string) => zoneName(state, id) ?? "Zone",
});

describe("public hidden-zone annotations", () => {
  it("names a hidden pile and its public count without naming its pieces", () => {
    const state = regicide();
    const { scene, layout } = sceneFor(state);
    const hiddenZones = new Set(
      layout.zones.filter((zone) => zone.hidden).map((zone) => zone.zoneId),
    );
    const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === "tavern-deck");
    const hiddenPiece = scene.items.find(
      (item) => item.kind === "piece" && item.piece.zoneId === "tavern-deck",
    );
    if (zone?.kind !== "zone" || hiddenPiece?.kind !== "piece") {
      throw new Error("Missing hidden deck items");
    }
    expect(sceneTooltipText(state, layout, hiddenZones, zone, names(state))).toMatch(
      /^Tavern deck, \d+ cards$/,
    );
    expect(sceneTooltipText(state, layout, hiddenZones, hiddenPiece, names(state))).toBeNull();
  });

  it("uses pieces for a hidden non-card pile and gives a described zone a proxy", () => {
    const project = createDefaultProject();
    const stack = project.zoneDefinitions.find((candidate) => candidate.id === "stack");
    if (stack === undefined) throw new Error("Missing stack");
    stack.visibility = "hidden-from-all";
    const state = initializeGame(project, "layout-default", createDefaultSeats(2), 42).state;
    const next = structuredClone(state);
    const token = next.components.find((candidate) => candidate.id === "token");
    const pool = next.zones.find((candidate) => candidate.id === "board-pool");
    const hidden = next.zones.find((candidate) => candidate.id === "stack");
    if (token === undefined || pool === undefined || hidden === undefined) {
      throw new Error("Missing default pieces");
    }
    pool.componentIds = pool.componentIds.filter((id) => id !== "token");
    hidden.componentIds = ["token"];
    token.zoneId = "stack";
    token.position = 0;
    const viewer = "s1";
    const view = viewFor(next, viewer);
    const layout = layoutTable(next, { viewer, view, play: true });
    const zone = layout.zones.find((candidate) => candidate.zoneId === "stack");
    if (zone === undefined) throw new Error("Missing hidden stack");
    const item: SceneItem = {
      kind: "zone",
      id: "zone:stack",
      zoneId: "stack",
      polygon: zone.polygon,
      box: zone.box,
      tray: false,
      hidden: true,
      count: 1,
    };
    const hiddenZones = new Set(["stack"]);
    expect(sceneTooltipText(next, layout, hiddenZones, item, names(next))).toBe("stack, 1 piece");
    const proxyState = regicide();
    const html = renderWithTheme(
      <TableStage
        state={proxyState}
        view={viewFor(proxyState, "s1")}
        viewer="s1"
        play={true}
        values={{}}
        insets={{ top: 12, right: 12, bottom: 12, left: 12 }}
        interaction={{ selected: null, legalPieces: new Set(), legalTargets: [] }}
        names={names(proxyState)}
        describe={(candidate) =>
          candidate.kind === "zone" && candidate.zoneId === "tavern-deck" ? "Tavern deck" : null
        }
      />,
    );
    expect(html).toContain('aria-label="Tavern deck"');
  });
});

describe("pin tooltip fallback", () => {
  it("keeps omitted pin values in the zone tooltip", () => {
    const project = createDefaultProject();
    project.derivedValues.push({
      id: "score",
      name: "Score",
      formula: { kind: "literal", value: 12 },
      sourceId: "source-rulebook",
      pins: Array.from({ length: 20 }, () => ({
        target: { kind: "zone" as const, zoneId: "stack" },
        label: "Score",
      })),
    });
    const state = initializeGame(project, "layout-default", createDefaultSeats(2), 42).state;
    const { scene, layout } = sceneFor(state);
    const zone = scene.items.find((item) => item.kind === "zone" && item.zoneId === "stack");
    if (zone?.kind !== "zone") throw new Error("Missing stack zone");
    expect(zone.pinText).toContain("Score: 12");
    expect(
      scene.items.filter((item) => item.kind === "pin" && item.valueId === "score").length,
    ).toBeLessThan(20);
    const hiddenZones = new Set(
      layout.zones.filter((candidate) => candidate.hidden).map((candidate) => candidate.zoneId),
    );
    expect(sceneTooltipText(state, layout, hiddenZones, zone, names(state), scene)).toContain(
      "Score: 12",
    );
  });
});

describe("card preview placement", () => {
  it("leaves a 12 px gap above the lifted card and moves beside it when needed", () => {
    const state = regicide();
    const { scene } = sceneFor(state);
    const item = scene.items.find(
      (candidate) => candidate.kind === "piece" && candidate.piece.componentId === "hearts-7",
    );
    if (item?.kind !== "piece") throw new Error("Missing preview card");
    const above = renderWithTheme(
      <StageTooltip
        state={state}
        item={item}
        text="7 of Hearts"
        box={{ ...item.box, y: 320 }}
        stageSize={{ width: 1200, height: 800 }}
        palette={tablePalette("light")}
        revision={0}
        lift={4}
      />,
    );
    expect(above).toContain("bottom:496px");
    const beside = renderWithTheme(
      <StageTooltip
        state={state}
        item={item}
        text="7 of Hearts"
        box={{ ...item.box, y: 50 }}
        stageSize={{ width: 1200, height: 800 }}
        palette={tablePalette("light")}
        revision={0}
        lift={4}
      />,
    );
    expect(beside).toContain("top:46px");
    expect(beside).not.toContain("bottom:");
  });
});
