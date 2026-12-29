import { describe, expect, it } from "vitest";

import { setProjectField } from "../src/design/edits/project.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

describe("project edit fields", () => {
  it("updates metadata, table, rulebook, and player range without cloning other paths", () => {
    const project = createDefaultProject();
    const next = setProjectField(project, {
      name: "Café 東京",
      description: "A description",
      tableSize: { width: 800, height: 500 },
      snapGrid: { width: 10, height: 10 },
      rulebookText: "Rules",
      playersMinimum: 1,
      playersMaximum: 4,
    });
    expect(next.name).toBe("Café 東京");
    expect(next.table).toEqual({
      width: 800,
      height: 500,
      snapGrid: { width: 10, height: 10 },
    });
    expect(next.rulebook.markdown).toBe("Rules");
    expect(next.seatRange).toEqual({ minimum: 1, maximum: 4 });
    expect(next.componentDefinitions).toBe(project.componentDefinitions);
    expect(project.name).toBe("Untitled project");
  });

  it("supports one field at a time and rejects impossible numbers", () => {
    const project = createDefaultProject();
    expect(setProjectField(project, "tableWidth", 700).table.width).toBe(700);
    expect(setProjectField(project, "snapGrid", null).table.snapGrid).toBeNull();
    expect(() => setProjectField(project, "tableHeight", 0)).toThrow(/greater than zero/);
    expect(() =>
      setProjectField(project, {
        playersMinimum: 5,
        playersMaximum: 2,
      }),
    ).toThrow(/cannot exceed/);
  });
});
