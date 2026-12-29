import { describe, expect, it } from "vitest";
import { validatePresentation } from "../src/index.js";
import type { JsonValue, Project } from "../src/index.js";

const source = { id: "source", title: "Source", version: "1", kind: "rulebook" as const };
const literal = (value: JsonValue) => ({ kind: "literal" as const, value });

function project(): Project {
  return {
    id: "project",
    name: "Sheets",
    description: "Sheet validation",
    table: { width: 100, height: 100, snapGrid: null },
    rulebook: { markdown: "# Rules", version: "1", sources: [source] },
    componentDefinitions: [],
    zoneDefinitions: [],
    layouts: [],
    attributes: [],
    seatAttributes: [
      { id: "score", name: "Score", type: "number", defaultValue: null, optional: true },
    ],
    derivedValues: [
      { id: "value", name: "Value", formula: literal(1), sourceId: "source", perSeat: true },
      { id: "shared", name: "Shared", formula: literal(2), sourceId: "source" },
    ],
    coreActions: [
      {
        id: "action",
        name: "Action",
        condition: literal(true),
        cost: literal(null),
        sourceId: "source",
        moves: [],
        budgetExempt: true,
      },
    ],
    standingRules: [],
    phases: [],
    effectTemplates: [],
    vocabulary: [],
    sheets: [
      {
        id: "sheet",
        name: "Sheet",
        shape: { kind: "rectangle", x: 0, y: 0, width: 100, height: 100 },
        rows: [
          { id: "heading", kind: "heading", label: "Heading" },
          {
            id: "line",
            kind: "line",
            label: "Line",
            valueId: "value",
            previewId: "value",
            actionId: "action",
          },
          { id: "attribute", kind: "line", label: "Attribute", attributeId: "score" },
          { id: "total", kind: "total", label: "Total", valueId: "value" },
        ],
      },
    ],
  };
}

describe("score sheet presentation validation", () => {
  it("accepts headings, values, attributes, previews, actions and totals", () => {
    expect(() => validatePresentation(project())).not.toThrow();
  });

  it("rejects ambiguous rows and unknown or non-per-seat references", () => {
    const both = project();
    both.sheets![0]!.rows[1]!.attributeId = "score";
    expect(() => validatePresentation(both)).toThrow(/both valueId and attributeId/);

    const preview = project();
    preview.sheets![0]!.rows[1]!.previewId = "shared";
    expect(() => validatePresentation(preview)).toThrow(/previewId.*per-seat/);

    const action = project();
    action.sheets![0]!.rows[1]!.actionId = "missing";
    expect(() => validatePresentation(action)).toThrow(/actionId.*core action/);

    const heading = project();
    heading.sheets![0]!.rows[0]!.valueId = "value";
    expect(() => validatePresentation(heading)).toThrow(/heading rows show only a label/);
  });

  it("rejects invalid shapes, visibility and duplicate sheet IDs", () => {
    const shape = project();
    shape.sheets![0]!.shape.width = 0;
    expect(() => validatePresentation(shape)).toThrow(/positive finite size/);

    const visibility = project();
    Reflect.set(visibility.sheets![0]!, "shownInPlay", "yes");
    expect(() => validatePresentation(visibility)).toThrow(/shownInPlay/);

    const duplicate = project();
    duplicate.sheets!.push(
      JSON.parse(JSON.stringify(duplicate.sheets![0]!)) as NonNullable<Project["sheets"]>[number],
    );
    expect(() => validatePresentation(duplicate)).toThrow(/duplicate ID/);
  });
});
