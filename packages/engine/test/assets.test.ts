import { describe, expect, it } from "vitest";

import { initializeGame, validatePresentation, withoutAssets } from "../src/index.js";
import type { Project, Seat } from "../src/index.js";

const data = "data:image/png;base64,iVBORw0KGgo=";
const asset = { id: "picture", name: "Picture", data };
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const seats: Seat[] = [
  { id: "s1", kind: "human", displayName: "Player 1", attributes: [] },
  { id: "s2", kind: "human", displayName: "Player 2", attributes: [] },
];

async function project(): Promise<Project> {
  const modulePath = "../../../apps/editor/test/fixtures/defaultProject.js";
  const loaded: unknown = await import(modulePath);
  const { createDefaultProject } = loaded as { createDefaultProject: () => Project };
  return createDefaultProject();
}

function withPicture(project: Project): Project {
  const next = clone(project);
  next.assets = [clone(asset)];
  const card = next.componentDefinitions.find((definition) => definition.type === "card");
  if (card?.appearance?.kind !== "card") throw new Error("Missing card fixture");
  card.appearance.front.image = "asset:picture";
  return next;
}

describe("project pictures", () => {
  it("validates asset references but keeps payloads out of the game state", async () => {
    const input = withPicture(await project());
    validatePresentation(input);
    const result = initializeGame(input, input.layouts[0]!.id, seats, 7, { setup: false });
    expect(result.state.project.assets).toBeUndefined();
    expect(result.state.project.componentDefinitions[0]?.appearance).toBeDefined();
    expect(input.assets).toHaveLength(1);
    const card = result.state.project.componentDefinitions.find(
      (definition) => definition.type === "card",
    );
    expect(card?.appearance?.kind === "card" && card.appearance.front.image).toBe("asset:picture");
  });

  it("rejects duplicate IDs, unknown kinds, and missing picture references", async () => {
    const duplicate = withPicture(await project());
    duplicate.assets!.push(clone(asset));
    expect(() => validatePresentation(duplicate)).toThrow(/duplicate ID/);

    const wrongKind = withPicture(await project());
    wrongKind.assets![0]!.data = "data:text/plain;base64,bm90IGFuIGltYWdl";
    expect(() => validatePresentation(wrongKind)).toThrow(/PNG, JPEG, WebP or SVG/);

    const missing = withPicture(await project());
    missing.assets = [];
    expect(() => validatePresentation(missing)).toThrow(/unknown picture/);
  });

  it("allows a board without a picture", async () => {
    const input = await project();
    const board = input.componentDefinitions.find((definition) => definition.type === "board");
    if (board?.appearance?.kind !== "board") throw new Error("Missing board fixture");
    board.appearance.image = "";
    expect(() =>
      initializeGame(input, input.layouts[0]!.id, seats, 7, { setup: false }),
    ).not.toThrow();
  });

  it("removes only the payload collection without changing picture references", async () => {
    const input = withPicture(await project());
    const gameProject = withoutAssets(input);
    expect(gameProject.assets).toBeUndefined();
    expect(input.assets).toHaveLength(1);
    const card = gameProject.componentDefinitions.find((definition) => definition.type === "card");
    expect(card?.appearance?.kind === "card" && card.appearance.front.image).toBe("asset:picture");
  });
});
