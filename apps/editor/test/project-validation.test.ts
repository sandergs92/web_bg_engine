import { describe, expect, it } from "vitest";

import { validateProjectLayouts } from "../src/projectValidation.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

function twoLayouts() {
  const project = createDefaultProject();
  const second = structuredClone(project.layouts[0]!);
  second.id = "second-layout";
  second.name = "Two players";
  project.layouts.push(second);
  return project;
}

describe("validation of all table layouts", () => {
  it("names a layout only when it is not the open one", () => {
    const project = twoLayouts();
    const second = project.layouts[1]!;
    second.zones[0]!.definitionId = "missing";
    const seats = createDefaultSeats(2);
    const elsewhere = validateProjectLayouts(project, project.layouts[0]!.id, seats, 1);
    expect(elsewhere).toMatch(/^In the layout “Two players”: /);
    const here = validateProjectLayouts(project, second.id, seats, 1);
    expect(here).not.toBeNull();
    expect(here).not.toContain("In the layout");
  });

  it("accepts a project whose layouts all start", () => {
    const project = twoLayouts();
    expect(
      validateProjectLayouts(project, project.layouts[0]!.id, createDefaultSeats(2), 1),
    ).toBeNull();
  });
});
