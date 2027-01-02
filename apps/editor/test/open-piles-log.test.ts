import { apply, initializeGame, redactEventsFor, viewFor } from "@web-bg/engine";
import type { ZoneDefinition } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { createDefaultSeats } from "./fixtures/defaultProject.js";
import { createOpenPilesMapProject } from "./fixtures/openPilesMapProject.js";
import { tellStory } from "../src/play/story.js";

describe("Open piles log redaction", () => {
  it("ends a hidden lower card's journey instead of naming it", () => {
    const project = createOpenPilesMapProject(2);
    const vault: ZoneDefinition = {
      id: "vault",
      name: "Vault",
      type: "pool",
      shape: { kind: "rectangle", x: 750, y: 370, width: 100, height: 40 },
      host: { kind: "table" },
      perSeat: false,
      roleGranted: null,
      visibility: "hidden-from-all",
      owner: null,
      adjacency: [],
    };
    project.zoneDefinitions.push(vault);
    project.layouts[0]!.zones.push({
      id: vault.id,
      definitionId: vault.id,
      seatId: null,
      componentIds: [],
    });
    project.coreActions[0]!.moves.push({
      type: "component.move",
      payload: {
        componentId: { kind: "literal", value: "lower-one-s1" },
        toZoneId: { kind: "literal", value: vault.id },
        position: { kind: "literal", value: null },
        cell: { kind: "literal", value: null },
      },
    });
    const initial = initializeGame(project, project.layouts[0]!.id, createDefaultSeats(2), 42);
    const result = apply(initial.state, {
      id: "hidden-lower",
      type: "component.move",
      actor: "s1",
      payload: {
        componentId: "lower-one-s1",
        toZoneId: vault.id,
        position: null,
        cell: null,
      },
    });
    const events = [...initial.events, ...result.events];
    const view = viewFor(result.state, "s2");
    const lines = tellStory(result.state, redactEventsFor(events, result.state, "s2"), view)
      .flatMap((turn) => turn.lines.map((line) => line.text))
      .join("\n");
    expect(lines).not.toContain("Lower one Player 1");
    expect(lines).not.toContain("lower-one-s1");
  });
});
