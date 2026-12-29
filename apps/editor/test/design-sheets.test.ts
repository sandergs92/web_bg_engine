import { describe, expect, it } from "vitest";
import { EditError } from "../src/design/edit.js";
import {
  addSheet,
  addSheetRow,
  deleteSheet,
  deleteSheetRow,
  duplicateSheet,
  moveSheetRow,
  updateSheet,
  updateSheetRow,
  usedBy,
} from "../src/design/edits/index.js";
import { createDiceProject } from "./fixtures/diceProject.js";
import { presentationSnapshot, stripPresentation } from "./helpers.js";

describe("score sheet Design edits", () => {
  it("creates the default rows, edits rows, duplicates and deletes", () => {
    const project = { ...createDiceProject(), sheets: [] };
    const added = addSheet(project, "Test sheet");
    const sheet = added.sheets!.at(-1)!;
    expect(sheet.rows.map((row) => row.kind)).toEqual(["heading", "line", "line", "line"]);
    const withRow = addSheetRow(added, sheet.id, "total");
    const row = withRow.sheets!.at(-1)!.rows.at(-1)!;
    const edited = updateSheetRow(withRow, sheet.id, row.id, {
      label: "Total score",
      valueId: "total",
      previewId: "ones-preview",
      actionId: "score-fours",
    });
    expect(edited.sheets!.at(-1)!.rows.at(-1)).toMatchObject({
      label: "Total score",
      valueId: "total",
      previewId: "ones-preview",
      actionId: "score-fours",
    });
    const moved = moveSheetRow(edited, sheet.id, row.id, 0);
    expect(moved.sheets!.at(-1)!.rows[0]!.id).toBe(row.id);
    const duplicated = duplicateSheet(moved, sheet.id);
    expect(duplicated.sheets).toHaveLength(2);
    expect(duplicated.sheets!.at(-1)!.id).not.toBe(sheet.id);
    expect(deleteSheet(duplicated, sheet.id).sheets).toHaveLength(1);
    expect(deleteSheetRow(edited, sheet.id, row.id).sheets!.at(-1)!.rows).toHaveLength(4);
  });

  it("strips and snapshots sheet presentation data", () => {
    const original = createDiceProject();
    const stripped = stripPresentation(original);
    expect(stripped.sheets![0]!.shownInPlay).toBeUndefined();
    expect(stripped.sheets![0]!.rows[1]!.valueId).toBeUndefined();
    expect(stripped.sheets![0]!.rows[1]!.previewId).toBeUndefined();
    expect(stripped.sheets![0]!.rows[1]!.actionId).toBeUndefined();
    expect(presentationSnapshot(stripped)).not.toEqual(presentationSnapshot(original));
    const snapshot = presentationSnapshot(original) as { sheets?: unknown[] };
    expect(snapshot.sheets).toHaveLength(1);
  });

  it("validates references with readable errors and tracks sheet uses", () => {
    const project = createDiceProject();
    const sheet = project.sheets![0]!;
    expect(() => updateSheet(project, sheet.id, { name: "" })).toThrow(EditError);
    expect(() => updateSheetRow(project, sheet.id, "ones", { valueId: "missing" })).toThrow(
      /per-player value/,
    );
    expect(() =>
      updateSheetRow(project, sheet.id, "ones", { valueId: "ones", attributeId: "twos" }),
    ).toThrow(/both a value and a player attribute/);
    expect(usedBy(project, "derived", "ones")).toContain("Score sheet");
    expect(usedBy(project, "attribute", "twos")).toContain("Score sheet");
    expect(usedBy(project, "derived", "ones-preview")).toContain("Score sheet");
  });
});
