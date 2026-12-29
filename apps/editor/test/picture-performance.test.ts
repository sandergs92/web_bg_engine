import { describe, expect, it } from "vitest";

import { applyEdit } from "../src/design/edit.js";
import { createDefaultWorkspaceState, createDefaultProject } from "./fixtures/defaultProject.js";
import { changeProject } from "../src/workspaceState.js";
import type { Project } from "@web-bg/engine";
import type { WorkspaceState } from "../src/workspaceState.js";

function projectWithPictures(): Project {
  const project = createDefaultProject();
  const data = `data:image/png;base64,${btoa("x".repeat(5 * 1024 * 1024))}`;
  project.assets = [{ id: "large", name: "large.png", data }];
  const card = project.componentDefinitions.find((definition) => definition.type === "card");
  if (card?.appearance?.kind !== "card") throw new Error("Missing card fixture");
  card.appearance.front.image = "asset:large";
  return project;
}

function medianNameEdit(state: WorkspaceState): number {
  const times: number[] = [];
  let current = state;
  for (let index = 0; index < 200; index += 1) {
    const warmup = applyEdit(current, (project) => ({ ...project, name: `Warmup ${index}` }));
    if (warmup.error !== null) throw new Error(warmup.error);
    current = warmup.state;
  }
  for (let index = 0; index < 101; index += 1) {
    const start = performance.now();
    const result = applyEdit(current, (project) => ({ ...project, name: `Edited ${index}` }), {
      now: 1000 + index * 1000,
    });
    if (result.error !== null) throw new Error(result.error);
    times.push(performance.now() - start);
    current = result.state;
  }
  times.sort((left, right) => left - right);
  return times[50]!;
}

describe("picture editing performance", () => {
  it("measures a name edit with 5 MB of pictures and without them", () => {
    const initial = createDefaultWorkspaceState();
    const withPictures = changeProject(initial, projectWithPictures());
    const withoutPictures = changeProject(initial, createDefaultProject());
    const withTime = medianNameEdit(withPictures);
    const withoutTime = medianNameEdit(withoutPictures);
    console.log(
      `Picture name edit median: with 5 MB=${withTime.toFixed(2)} ms; without=${withoutTime.toFixed(2)} ms`,
    );
    expect(withPictures.canvasState.project.assets).toBeUndefined();
    expect(withPictures.session?.project.assets).toBeUndefined();
    expect(withPictures.session?.state.project.assets).toBeUndefined();
  }, 30_000);
});
