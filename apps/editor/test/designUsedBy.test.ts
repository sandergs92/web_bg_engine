import { describe, expect, it } from "vitest";

import { addZone } from "../src/design/edits/zones.js";
import { usedBy } from "../src/design/edits/usedBy.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";
import { createWorkspaceState } from "../src/workspaceState.js";

describe("delete usage questions", () => {
  it("returns names rather than internal IDs", () => {
    const project = createDefaultProject();
    expect(usedBy(project, { kind: "zone", id: "pool" })).toContain("Default layout");
    expect(usedBy(project, { kind: "piece", id: "card" })).toContain("Default layout");
    expect(usedBy(project, { kind: "attribute", id: "rank", pieceType: "card" })).toContain(
      "Standard card",
    );
    expect(usedBy(project, { kind: "cardFace", id: "card-layout-standard" })).toEqual([
      "Unnamed piece",
    ]);
    expect(usedBy(project, "zone", "pool")).toContain("Default layout");
    expect(usedBy(project, project.zoneDefinitions[0]!)).toContain("Default layout");
    expect(usedBy(project, project.componentDefinitions[1]!)).toContain("Default layout");
    expect(usedBy(project, project.componentDefinitions[1]!.attributes[0]!)).toContain(
      "Standard card",
    );
    project.derivedValues.push({
      id: "zone-count",
      name: "Zone count",
      formula: { kind: "zoneCount", zoneId: { kind: "literal", value: "pool" } },
      sourceId: "source",
    });
    expect(usedBy(project, { kind: "zone", id: "pool" })).toContain("Zone count");
  });

  it("lists real zone and attribute uses in the Regicide sample", () => {
    const project = createWorkspaceState("regicide").project;
    const withZone = addZone(project, "pool", "Unused zone", {
      kind: "rectangle",
      x: 0,
      y: 0,
      width: 20,
      height: 20,
    });
    const unusedId = withZone.zoneDefinitions.at(-1)!.id;
    expect(usedBy(withZone, { kind: "zone", id: unusedId })).toEqual([]);

    const zoneUses = usedBy(project, { kind: "zone", id: "enemy" });
    for (const name of [
      "Current enemy",
      "Damage",
      "Attack",
      "Shields",
      "Immune to",
      "Turn the top Castle card face up",
      "Defeat the enemy",
    ]) {
      expect(zoneUses).toContain(name);
    }
    expect(zoneUses).not.toContain("Regicide table");

    const attributeUses = usedBy(project, {
      kind: "attribute",
      id: "suit",
      pieceType: "card",
    });
    expect(attributeUses).toContain("Number card");
    expect(attributeUses).toContain("Hearts power");
    expect(attributeUses).not.toContain("2 of Clubs");
    expect(attributeUses).not.toContain("Regicide table");
  });
});
