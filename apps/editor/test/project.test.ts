import { initializeGame } from "@web-bg/engine";
import type { Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";

import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

function card(project: Project) {
  const appearance = project.componentDefinitions.find((item) => item.type === "card")?.appearance;
  if (appearance?.kind !== "card") throw new Error("Default card appearance is missing");
  return appearance;
}

describe("default project factory", () => {
  it("returns deterministic, deeply detached project and seat JSON", () => {
    const first = createDefaultProject();
    const second = createDefaultProject();
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.componentDefinitions[0]!.size).not.toBe(second.componentDefinitions[0]!.size);
    first.componentDefinitions[0]!.size.width = 1;
    first.cardLayouts![0]!.regions[0]!.x = 99;
    first.rulebook.sources[0]!.version = "changed";
    first.layouts[0]!.zones[0]!.componentIds.push("changed");
    expect(second.componentDefinitions[0]!.size.width).toBe(300);
    expect(second.cardLayouts![0]!.regions[0]!.x).toBe(2);
    expect(second.rulebook.sources[0]!.version).toBe("1.0.0");
    expect(second.layouts[0]!.zones[0]!.componentIds).toEqual(["board"]);

    const seats = createDefaultSeats();
    const otherSeats = createDefaultSeats();
    expect(seats).toMatchObject([{ id: "s1", kind: "human" }, { id: "s2", kind: "open" }]);
    expect(seats).toEqual(otherSeats);
    expect(seats[0]!.attributes).not.toBe(otherSeats[0]!.attributes);
    seats[0]!.displayName = "Changed";
    expect(otherSeats[0]!.displayName).toBe("Player 1");
  });

  it("creates the requested number of detached seats", () => {
    const seats = createDefaultSeats(4);
    expect(seats.map((seat) => [seat.id, seat.kind, seat.displayName])).toEqual([
      ["s1", "human", "Player 1"],
      ["s2", "open", "Player 2"],
      ["s3", "open", "Player 3"],
      ["s4", "open", "Player 4"],
    ]);
    expect(createDefaultSeats()).toHaveLength(2);
    expect(createDefaultSeats(1)).toHaveLength(1);
    expect(seats[2]!.attributes).not.toBe(createDefaultSeats(4)[2]!.attributes);
  });

  it("initializes both hand copies and preserves every visual definition", () => {
    const project = createDefaultProject();
    const layout = project.layouts[0]!;
    const { state } = initializeGame(project, layout.id, createDefaultSeats(), 42);
    expect(state.zones.filter((zone) => zone.definitionId === "hand").map((zone) => zone.id)).toEqual(["hand::s1", "hand::s2"]);
    expect(state.components.find((component) => component.id === "card")?.zoneId).toBe("hand::s1");
    expect(state.components.find((component) => component.id === "board")?.childZoneIds).toEqual(["board-pool"]);
    expect(state.project).toEqual(project);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    expect(project.componentDefinitions.map((definition) => definition.appearance?.kind)).toEqual(["board", "card", "token", "die"]);
    expect(card(project)).toMatchObject({
      front: { title: "Café 東京", text: "保持 é\nSecond line", image: null, icons: ["icon-sword"], fields: { rank: 7, active: true, note: null } },
      back: { title: "Verso", text: " Dos ", image: "card-back.png", icons: [], fields: {} },
    });
    expect(JSON.parse(JSON.stringify(project))).toEqual(project);
  });

  it("places every instance once and authors the required zones", () => {
    const project = createDefaultProject();
    const layout = project.layouts[0]!;
    for (const component of layout.components) {
      const memberships = layout.zones.filter((zone) => zone.componentIds.includes(component.id));
      expect(memberships).toHaveLength(1);
      expect(memberships[0]?.id).toBe(component.zoneId);
    }
    expect(project.zoneDefinitions.map((zone) => zone.type)).toEqual(expect.arrayContaining(["pool", "stack", "hand", "grid"]));
    expect(project.zoneDefinitions.find((zone) => zone.id === "hand")).toMatchObject({ perSeat: true, visibility: "owner-only" });
    expect(project.zoneDefinitions.some((zone) => zone.host.kind === "board" && zone.adjacency.some((link) => link.kind === "zone"))).toBe(true);
    expect(layout.setupScript).toEqual([]);
  });
});
