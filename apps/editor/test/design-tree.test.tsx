import { describe, expect, it } from "vitest";

import Workspace from "../src/shell/Workspace.js";
import { renderWithTheme } from "./render.js";

describe("Design tree", () => {
  it("server renders named rows without stable IDs in the tree", () => {
    const html = renderWithTheme(<Workspace />);
    const tree = html.match(/<nav[^>]*aria-label="Design items"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(tree).toContain("Design items");
    expect(tree).toContain("Board");
    expect(tree).toContain("Standard card");
    expect(tree).not.toContain("project-default");
    expect(tree).not.toContain("card-layout-standard");
    expect(tree).not.toContain(">token<");
  });
});
