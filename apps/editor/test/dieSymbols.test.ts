import { describe, expect, it } from "vitest";

import { setDieFaceSymbol } from "../src/design/edits/dieSymbols.js";
import { createDefaultProject } from "./fixtures/defaultProject.js";

describe("die face symbols", () => {
  it("updates only dice that have the selected face", () => {
    const project = createDefaultProject();
    const six = project.componentDefinitions.find((piece) => piece.id === "die");
    if (six?.appearance?.kind !== "die") throw new Error("Missing six-sided die");
    const four = structuredClone(six);
    four.id = "die-four";
    if (four.appearance?.kind !== "die") throw new Error("Missing four-sided die");
    four.appearance.sideCount = 4;
    four.appearance.faces = four.appearance.faces.slice(0, 4);
    project.componentDefinitions.push(four);

    const updated = setDieFaceSymbol(project, "die", 5, "heart");
    const updatedSix = updated.componentDefinitions.find((piece) => piece.id === "die")!;
    const updatedFour = updated.componentDefinitions.find((piece) => piece.id === "die-four")!;
    expect(updatedSix.appearance?.kind === "die" && updatedSix.appearance.faces[5]?.icon).not.toBe(
      null,
    );
    expect(updatedFour).toEqual(four);

    const missing = setDieFaceSymbol(updated, "die-four", 5, "", {
      name: "new.png",
      data: "data:image/png;base64,AA==",
    });
    expect(missing).toBe(updated);
    expect(missing.assets).toEqual(updated.assets);
  });
});
