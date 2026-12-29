import { describe, expect, it } from "vitest";

import { deletePiece } from "../src/design/edits/pieces.js";
import { formatTable, parseTable, planPaste } from "../src/design/sheet/paste.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

const layoutId = "layout-default";

function cardColumn(project: ReturnType<typeof createDefaultProject>, name: string) {
  return project.componentDefinitions
    .find((piece) => piece.id === "card")
    ?.attributes.find((attribute) => attribute.name === name);
}

describe("sheet table text", () => {
  it("reads Excel and LibreOffice rows, quotes, and embedded line breaks", () => {
    expect(parseTable("Name\tRank\r\nAce\t1\r\nKing\t13\r\n")).toEqual([
      ["Name", "Rank"],
      ["Ace", "1"],
      ["King", "13"],
    ]);
    expect(parseTable('Name\tText\n"A\tB"\t"line 1\nline ""2"""\n')).toEqual([
      ["Name", "Text"],
      ["A\tB", 'line 1\nline "2"'],
    ]);
  });

  it("round-trips quoted cells and empty rows", () => {
    const cells = [
      ["Name", "Text"],
      ["A\tB", 'say "hello"'],
      ["", "line 1\nline 2"],
      ["", ""],
    ];
    expect(parseTable(formatTable(cells))).toEqual(cells);
  });
});

describe("sheet paste planning", () => {
  it("maps names, infers new columns, creates rows, and starts cards in the first zone", () => {
    const project = createDefaultProject();
    const plan = planPaste(
      project,
      layoutId,
      "card",
      [
        ["Name", "Rank", "Active", "Suit", "Score", "Enabled"],
        ["Second", "7", "yes", "hearts", "2", "no"],
        ["Third", "8", "no", "clubs", "3", "yes"],
      ],
      { row: 1, column: 0 },
    );
    expect(plan.created).toBe(2);
    expect(plan.newColumns).toEqual(["Suit", "Score", "Enabled"]);
    expect(plan.problems).toEqual([]);
    const next = plan.edit(project);
    expect(next.componentDefinitions.filter((piece) => piece.type === "card")).toHaveLength(3);
    expect(cardColumn(next, "Score")?.type).toBe("number");
    expect(cardColumn(next, "Enabled")?.type).toBe("boolean");
    const second = next.componentDefinitions.find((piece) => piece.name === "Second")!;
    expect(second.attributes.find((attribute) => attribute.name === "Rank")?.defaultValue).toBe(7);
    expect(second.attributes.find((attribute) => attribute.name === "Enabled")?.defaultValue).toBe(
      false,
    );
    expect(
      next.layouts[0]?.components.filter((piece) => piece.definitionId === second.id),
    ).toHaveLength(1);
    expect(
      next.layouts[0]?.components.find((piece) => piece.definitionId === second.id)?.zoneId,
    ).toBe("pool");
  });

  it("treats the first row as names in an empty sheet and infers a number column", () => {
    let project = createDefaultProject();
    project = deletePiece(project, "card");
    const plan = planPaste(
      project,
      layoutId,
      "card",
      [
        ["Name", "Suit", "Value"],
        ["Ace", "hearts", "7"],
      ],
      { row: 0, column: 0 },
    );
    expect(plan.created).toBe(1);
    expect(plan.newColumns).toEqual(["Suit", "Value"]);
    const next = plan.edit(project);
    expect(
      next.componentDefinitions
        .find((piece) => piece.name === "Ace")
        ?.attributes.find((attribute) => attribute.name === "Value")?.type,
    ).toBe("number");
    expect(next.componentDefinitions.find((piece) => piece.name === "Ace")).toBeDefined();
  });

  it("can treat a rectangle value as data even when it is a column name", () => {
    const project = createDefaultProject();
    const plan = planPaste(
      project,
      layoutId,
      "card",
      [["Name"], ["Name"]],
      { row: 0, column: 0 },
      [],
      { allowHeader: false },
    );
    expect(plan.created).toBe(1);
    expect(
      plan.edit(project).componentDefinitions.filter((piece) => piece.type === "card"),
    ).toHaveLength(2);
  });

  it("accepts Card face as an alias and honors a Copies column for new rows", () => {
    const project = createDefaultProject();
    const plan = planPaste(
      project,
      layoutId,
      "card",
      [
        ["Name", "Card face", "Copies"],
        ["Second", "Standard card", "0"],
      ],
      { row: 1, column: 0 },
    );
    expect(plan.created).toBe(1);
    expect(plan.problems).toEqual([]);
    const next = plan.edit(project);
    const second = next.componentDefinitions.find((piece) => piece.name === "Second")!;
    expect(
      next.layouts[0]?.components.filter((piece) => piece.definitionId === second.id),
    ).toHaveLength(0);
    const appearance = second.appearance;
    expect(appearance?.kind === "card" ? appearance.front.layoutId : "").toBe(
      "card-layout-standard",
    );
  });

  it("keeps the rest of a row when a face or zone is unknown", () => {
    const project = createDefaultProject();
    const plan = planPaste(
      project,
      layoutId,
      "card",
      [
        ["Name", "Face", "Starts in", "Rank"],
        ["Bad", "Missing face", "Nowhere", "9"],
      ],
      { row: 0, column: 0 },
    );
    expect(plan.problems).toHaveLength(2);
    expect(plan.problems.map((problem) => problem.column)).toEqual([1, 2]);
    expect(plan.problems[0]).toMatchObject({
      pieceName: "Bad",
      columnName: "Face",
      sheetRow: 0,
      sheetColumn: 3,
    });
    expect(plan.problems[0]?.reason).toContain("Unknown card face");
    expect(plan.problems[1]?.reason).toContain("Unknown starting zone");
    const next = plan.edit(project);
    expect(cardColumn(next, "Rank")?.defaultValue).toBe(9);
  });

  it("reports a wrong number without changing that value", () => {
    const project = createDefaultProject();
    const plan = planPaste(project, layoutId, "card", [["Rank"], ["wrong"]], {
      row: 0,
      column: 5,
    });
    expect(plan.problems).toHaveLength(1);
    expect(plan.problems[0]).toMatchObject({ row: 1, column: 0, text: "wrong" });
    expect(cardColumn(plan.edit(project), "Rank")?.defaultValue).toBe(1);
  });

  it("creates extra rows and new columns without a header", () => {
    const project = createDefaultProject();
    const plan = planPaste(
      project,
      layoutId,
      "card",
      [
        ["New", "1"],
        ["Next", "2"],
      ],
      { row: 0, column: 8 },
    );
    expect(plan.created).toBe(1);
    expect(plan.newColumns).toEqual(["Column 9", "Column 10"]);
    const next = plan.edit(project);
    expect(
      next.componentDefinitions
        .find((piece) => piece.type === "card")
        ?.attributes.find((attribute) => attribute.name === "Column 10")?.type,
    ).toBe("number");
    expect(next.componentDefinitions.filter((piece) => piece.type === "card")).toHaveLength(2);
  });
});
