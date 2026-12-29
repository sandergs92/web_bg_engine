import { createDefaultProject } from "./fixtures/defaultProject.js";
import { describe, expect, it } from "vitest";

import Workspace from "../src/shell/Workspace.js";
import { cardGame } from "../src/templates/index.js";
import { renderWithTheme } from "./render.js";

describe("Design tree", () => {
  it("server renders named rows without stable IDs in the tree", () => {
    const html = renderWithTheme(<Workspace initialProject={createDefaultProject()} />);
    const tree = html.match(/<nav[^>]*aria-label="Design items"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(tree).toContain("Design items");
    expect(tree).toContain("Board");
    expect(tree).toContain("Standard card");
    expect(tree).not.toContain("project-default");
    expect(tree).not.toContain("card-layout-standard");
    expect(tree).not.toContain(">token<");
  });

  it("folds cards with an automatic face into one row", () => {
    const html = renderWithTheme(<Workspace initialProject={cardGame()} />);
    const tree = html.match(/<nav[^>]*aria-label="Design items"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(tree).toContain("Automatic, 52 cards");
    expect(tree).not.toContain("Ace of Clubs");
  });
});
