import { describe, expect, it } from "vitest";

import {
  projectSelection,
  sameSelection,
  selectionAfterDelete,
  selectionIncludes,
  toggle,
  validSelection,
} from "../src/design/selection.js";
import type { Selection } from "../src/design/selection.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

const piece = (id: string): Selection => ({ kind: "pieces", ids: [id] });

describe("Design selection", () => {
  it("keeps existing targets and falls back when a target disappears", () => {
    const project = createDefaultProject();
    const selections: Selection[] = [
      projectSelection,
      piece("token"),
      { kind: "placed", id: "token" },
      { kind: "zone", id: "pool" },
      { kind: "layout", id: "layout-default" },
      { kind: "cardFace", id: "card-layout-standard" },
      { kind: "region", faceId: "card-layout-standard", id: "region-title" },
    ];
    for (const selection of selections)
      expect(validSelection(project, selection)).toEqual(selection);

    const withoutToken = {
      ...project,
      componentDefinitions: project.componentDefinitions.filter((item) => item.id !== "token"),
      layouts: project.layouts.map((layout) => ({
        ...layout,
        components: layout.components.filter((item) => item.definitionId !== "token"),
      })),
    };
    expect(validSelection(withoutToken, piece("token"))).toEqual(projectSelection);
    expect(validSelection(withoutToken, { kind: "placed", id: "token" })).toEqual(projectSelection);
    expect(validSelection(project, piece("missing"))).toEqual(projectSelection);
    expect(
      validSelection(project, { kind: "region", faceId: "missing", id: "region-title" }),
    ).toEqual(projectSelection);
  });

  it("keeps the sheet when a row disappears and chooses the next row after deletion", () => {
    const project = createDefaultProject();
    project.sheets = [
      {
        id: "score",
        name: "Score",
        shape: { kind: "rectangle", x: 0, y: 0, width: 100, height: 100 },
        rows: [
          { id: "one", kind: "line", label: "One" },
          { id: "two", kind: "line", label: "Two" },
        ],
      },
    ];
    const selected: Selection = { kind: "sheetRow", sheetId: "score", rowId: "one" };
    expect(validSelection(project, selected)).toEqual(selected);
    const withoutFirst = structuredClone(project);
    withoutFirst.sheets![0]!.rows = withoutFirst.sheets![0]!.rows.slice(1);
    expect(validSelection(withoutFirst, selected)).toEqual({ kind: "sheet", id: "score" });
    expect(selectionAfterDelete(project, selected)).toEqual({
      kind: "sheetRow",
      sheetId: "score",
      rowId: "two",
    });
    const empty = structuredClone(project);
    empty.sheets![0]!.rows = [];
    expect(selectionAfterDelete(empty, selected)).toEqual({ kind: "sheet", id: "score" });
  });

  it("keeps several zones in one selection and toggles them together", () => {
    const project = createDefaultProject();
    const first: Selection = { kind: "zone", id: "pool" };
    const second: Selection = { kind: "zone", id: "stack" };
    const multiple = toggle(first, second);
    expect(multiple).toEqual({ kind: "zone", id: "pool", zones: ["pool", "stack"] });
    expect(selectionIncludes(multiple, second)).toBe(true);
    expect(sameSelection(multiple, { kind: "zone", id: "pool", zones: ["stack", "pool"] })).toBe(
      true,
    );
    expect(validSelection(project, multiple)).toEqual(multiple);
    expect(toggle(multiple, first)).toEqual(second);
    expect(toggle(multiple, { kind: "zone", id: "missing" })).toEqual({
      kind: "zone",
      id: "pool",
      zones: ["pool", "stack", "missing"],
    });
  });

  it("compares multi-selections and toggles Shift selections", () => {
    const first = piece("card");
    const second = piece("token");
    expect(sameSelection(first, piece("card"))).toBe(true);
    expect(sameSelection(first, second)).toBe(false);
    expect(
      sameSelection(
        { kind: "pieces", ids: ["card", "token"] },
        { kind: "pieces", ids: ["token", "card"] },
      ),
    ).toBe(true);
    expect(toggle(first, second)).toEqual({ kind: "pieces", ids: ["card", "token"] });
    expect(toggle({ kind: "pieces", ids: ["card", "token"] }, first)).toEqual(second);
    expect(toggle(first, first)).toEqual(projectSelection);
  });
});
