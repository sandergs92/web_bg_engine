import { createDefaultProject } from "./fixtures/defaultProject.js";
import { describe, expect, it } from "vitest";

import Workspace from "../src/shell/Workspace.js";
import { projectSelection } from "../src/design/selection.js";
import { surfaceForSelection, surfaces } from "../src/design/surfaces.js";
import type { SurfaceDefinition } from "../src/design/surfaces.js";
import { renderWithTheme } from "./render.js";

describe("Design surfaces", () => {
  it("routes selections to a surface that accepts them", () => {
    expect(surfaceForSelection({ kind: "pieces", ids: ["card"] }, "table")).toBe("table");
    expect(surfaceForSelection({ kind: "pieces", ids: ["card"] }, "cardFaces")).toBe("pieces");
    expect(surfaceForSelection({ kind: "zone", id: "pool" }, "pieces")).toBe("table");
    expect(surfaceForSelection({ kind: "cardFace", id: "card-layout-standard" }, "table")).toBe(
      "cardFaces",
    );
    expect(surfaceForSelection(projectSelection, "pieces")).toBe("pieces");
  });

  it("adds a fake surface to the registry without changing the screen", () => {
    const fake: SurfaceDefinition = {
      kind: "fake",
      label: "Fake surface",
      icon: () => null,
      Main: () => <div>Fake main</div>,
      Inspector: () => <div>Fake inspector</div>,
      accepts: () => true,
    };
    surfaces.push(fake);
    try {
      expect(surfaceForSelection(projectSelection, "table")).toBe("table");
      expect(surfaceForSelection({ kind: "pieces", ids: ["card"] }, "cardFaces")).toBe("fake");
      const html = renderWithTheme(<Workspace initialProject={createDefaultProject()} />);
      expect(html).toContain("Fake surface");
    } finally {
      surfaces.splice(surfaces.indexOf(fake), 1);
    }
  });
});
