import { describe, expect, it } from "vitest";

import {
  addLayout,
  deleteLayout,
  duplicateLayout,
  renameLayout,
} from "../src/design/edits/layouts.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

describe("table layout edits", () => {
  it("copies or empties a layout and renames it", () => {
    const project = createDefaultProject();
    const copied = addLayout(project, "layout-default", "copy");
    expect(copied.layouts).toHaveLength(2);
    expect(copied.layouts[1]?.components).toEqual(project.layouts[0]?.components);
    const empty = addLayout(project, "empty");
    expect(empty.layouts[1]).toMatchObject({ zones: [], components: [] });
    expect(renameLayout(copied, copied.layouts[1]!.id, "Two players").layouts[1]?.name).toBe(
      "Two players",
    );
  });

  it("duplicates and deletes layouts but never the last one", () => {
    const project = createDefaultProject();
    const duplicated = duplicateLayout(project, "layout-default");
    expect(duplicated.layouts).toHaveLength(2);
    const deleted = deleteLayout(duplicated, duplicated.layouts[1]!.id);
    expect(deleted.layouts).toHaveLength(1);
    expect(() => deleteLayout(deleted, "layout-default")).toThrow(/at least one/);
  });
});
