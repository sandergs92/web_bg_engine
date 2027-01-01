import { afterEach, describe, expect, it, vi } from "vitest";

import {
  addAsset,
  assetSource,
  assetUseCount,
  deleteAsset,
  renameAsset,
  setAssetOneColour,
  MAX_FILE_BYTES,
  MAX_PICTURE_BYTES,
  pictureLinkNotice,
  prepareProject,
  readPicture,
  removeUnusedAssets,
} from "../src/assets.js";
import { applyEdit } from "../src/design/edit.js";
import { createDefaultWorkspaceState, createDefaultProject } from "./fixtures/defaultProject.js";
import {
  changeProject,
  exportProject,
  importProject,
  undoDesign,
} from "../src/workspaceState.js";
import type { Project } from "@web-bg/engine";
import { duplicatePicture } from "../src/design/edits/pictures.js";

class MockImage {
  static width = 100;
  static height = 50;
  naturalWidth = MockImage.width;
  naturalHeight = MockImage.height;
  complete = false;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private source = "";

  set src(value: string) {
    this.source = value;
    queueMicrotask(() => {
      this.complete = true;
      this.onload?.();
    });
  }

  get src(): string {
    return this.source;
  }
}

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

afterEach(() => {
  vi.unstubAllGlobals();
  MockImage.width = 100;
  MockImage.height = 50;
});

function useMockImage(): void {
  vi.stubGlobal("Image", MockImage);
}

function useMockCanvas(): {
  canvas: { width: number; height: number };
  context: { drawImage: ReturnType<typeof vi.fn> };
} {
  const context = { clearRect: vi.fn(), drawImage: vi.fn() };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toDataURL: (type: string) => `data:${type};base64,AA==`,
  };
  vi.stubGlobal("document", { createElement: () => canvas });
  return { canvas, context };
}

describe("picture reading", () => {
  it.each([
    ["png", png, "image/png"],
    ["jpeg", jpeg, "image/jpeg"],
    ["webp", webp, "image/webp"],
    ["svg", svg, "image/svg+xml"],
  ] as const)("detects %s from content rather than its name", async (_kind, bytes, mime) => {
    useMockImage();
    const file = new File([bytes], "picture.unknown", { type: "text/plain" });
    const picture = await readPicture(file);
    expect(picture.data.startsWith(`data:${mime};base64,`)).toBe(true);
    expect(picture.name).toBe("picture.unknown");
  });

  it("refuses wrong content with a plain sentence", async () => {
    useMockImage();
    const file = new File(["not a picture"], "fake.png", { type: "image/png" });
    await expect(readPicture(file)).rejects.toThrow("Choose a PNG, JPEG, WebP or SVG picture.");
  });

  it("reduces pictures larger than 2048 pixels with a canvas", async () => {
    useMockImage();
    MockImage.width = 4096;
    MockImage.height = 2048;
    const { canvas, context } = useMockCanvas();
    const picture = await readPicture(new File([png], "large.png"));
    expect(canvas.width).toBe(2048);
    expect(canvas.height).toBe(1024);
    expect(context.drawImage).toHaveBeenCalled();
    expect(picture.data.startsWith("data:image/webp;base64,")).toBe(true);
    expect(picture.name).toBe("large.webp");
  });

  it("reduces pictures larger than 1 MB", async () => {
    useMockImage();
    const { canvas } = useMockCanvas();
    const bytes = new TextEncoder().encode(`<svg>${"x".repeat(1024 * 1024)}</svg>`);
    const picture = await readPicture(new File([bytes], "large.svg"));
    expect(canvas.width).toBe(100);
    expect(picture.name).toBe("large.png");
  });
});

function pictureProject(): Project {
  const project = createDefaultProject();
  const card = project.componentDefinitions.find((definition) => definition.type === "card");
  if (card?.appearance?.kind !== "card") throw new Error("Missing card fixture");
  card.appearance.front.image = "asset:used";
  return addAsset(project, {
    id: "used",
    name: "Used picture",
    data: "data:image/png;base64,iVBORw0KGgo=",
  });
}

describe("picture project data", () => {
  it("resolves sources and removes only unused assets", () => {
    const project = pictureProject();
    project.assets!.push({
      id: "unused",
      name: "Unused picture",
      data: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    });
    expect(assetSource(project, "asset:used")).toBe(project.assets![0]!.data);
    expect(assetSource(project, "https://example.test/picture.png")).toBe("");
    expect(assetSource(project, "data:image/png;base64,iVBORw0KGgo=")).toBe(
      "data:image/png;base64,iVBORw0KGgo=",
    );
    const cleaned = removeUnusedAssets(project);
    expect(cleaned.assets?.map((asset) => asset.id)).toEqual(["used"]);
    expect(project.assets).toHaveLength(2);
  });

  it("counts symbol uses and keeps those pictures during cleanup", () => {
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((definition) => definition.type === "card");
    if (card === undefined) throw new Error("Missing card fixture");
    const withAsset = addAsset(project, {
      id: "symbol-picture",
      name: "Symbol picture",
      data: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    });
    const definition = withAsset.componentDefinitions.find(
      (candidate) => candidate.id === card.id,
    )!;
    definition.icons = [{
      id: "symbol",
      name: "Symbol picture",
      picture: "asset:symbol-picture",
      effectTemplateId: null,
      actionId: null,
      parameters: {},
    }];
    const layout = withAsset.cardLayouts![0]!;
    layout.valueStyles = { rank: { seven: { symbol: "asset:symbol-picture" } } };
    withAsset.derivedValues = [{
      id: "derived",
      name: "Derived",
      formula: { kind: "literal", value: 1 },
      sourceId: "source",
      pins: [{
        target: { kind: "component", componentDefinitionId: card.id },
        label: "Derived",
        icon: "asset:symbol-picture",
      }],
    }];
    withAsset.assets!.push({
      id: "unused-picture",
      name: "Unused picture",
      data: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    });
    expect(assetUseCount(withAsset, "symbol-picture")).toBe(3);
    expect(removeUnusedAssets(withAsset).assets?.map((asset) => asset.id)).toEqual([
      "symbol-picture",
    ]);
  });

  it("renames, duplicates, colours, and refuses to delete a used picture", () => {
    const project = addAsset(createDefaultProject(), {
      id: "picture",
      name: "Picture",
      data: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    });
    const renamed = renameAsset(project, "picture", "Renamed");
    expect(renamed.assets?.[0]?.name).toBe("Renamed");
    const coloured = setAssetOneColour(renamed, "picture", true);
    expect(coloured.assets?.[0]?.oneColour).toBe(true);
    const duplicated = duplicatePicture(coloured, "picture");
    expect(duplicated.assets).toHaveLength(2);
    expect(duplicated.assets?.[0]?.id).toBe("picture");
    expect(() => deleteAsset(coloured, "picture")).not.toThrow();
    const used = duplicatePicture(coloured, "picture");
    used.componentDefinitions[0]!.icons.push({
      id: "symbol",
      name: "Picture",
      picture: "asset:picture",
      effectTemplateId: null,
      actionId: null,
      parameters: {},
    });
    expect(() => deleteAsset(used, "picture")).toThrow(/used by 1 location/);
  });

  it("clears a missing symbol picture without refusing the project", async () => {
    useMockImage();
    const project = createDefaultProject();
    project.effectTemplates.push({
      id: "effect",
      name: "Effect",
      textPattern: "",
      parameters: {},
      workspace: {},
      compiled: {
        kind: "setAttribute",
        holder: { kind: "seat", seatId: { kind: "eventActor" } },
        attributeId: "rank",
        value: { kind: "literal", value: 1 },
      },
      sourceId: project.rulebook.sources[0]!.id,
    });
    const card = project.componentDefinitions.find((definition) => definition.type === "card");
    if (card?.appearance?.kind !== "card") throw new Error("Missing card fixture");
    card.icons.push({
      id: "bad-symbol",
      name: "Missing picture",
      picture: "asset:missing-symbol",
      effectTemplateId: "effect",
      actionId: null,
      parameters: { amount: 2 },
    });
    card.appearance.front.icons.push("bad-symbol");
    const die = project.componentDefinitions.find((definition) => definition.type === "die");
    if (die?.appearance?.kind !== "die") throw new Error("Missing die fixture");
    die.icons.push({
      id: "die-bad-symbol",
      name: "Missing picture",
      picture: "asset:missing-symbol",
      effectTemplateId: "effect",
      actionId: null,
      parameters: { amount: 2 },
    });
    die.appearance.faces[0]!.icon = "die-bad-symbol";
    const result = await importProject(JSON.stringify(project));
    if ("error" in result) throw new Error(result.error);
    const updated = result.project.componentDefinitions.find(
      (definition) => definition.id === card.id,
    );
    const symbol = updated?.icons.find((icon) => icon.id === "bad-symbol");
    expect(symbol?.picture).toBeUndefined();
    expect(symbol?.effectTemplateId).toBe("effect");
    expect(symbol?.parameters).toEqual({ amount: 2 });
    expect(
      updated?.appearance?.kind === "card" && updated.appearance.front.icons.includes("bad-symbol"),
    ).toBe(true);
    const updatedDie = result.project.componentDefinitions.find(
      (definition) => definition.id === die.id,
    );
    const dieSymbol = updatedDie?.icons.find((icon) => icon.id === "die-bad-symbol");
    expect(dieSymbol?.picture).toBeUndefined();
    expect(dieSymbol?.effectTemplateId).toBe("effect");
    expect(
      updatedDie?.appearance?.kind === "die" &&
        updatedDie.appearance.faces[0]?.icon === "die-bad-symbol",
    ).toBe(true);
    expect(result.notices.some((notice) => notice.includes("symbol picture"))).toBe(true);
  });

  it("keeps link text in data and reports links without loading them", async () => {
    const project = createDefaultProject();
    const before = JSON.stringify(project);
    const prepared = await prepareProject(project);
    expect(JSON.stringify(prepared.project)).toBe(before);
    expect(pictureLinkNotice(prepared.project)).toBe(
      "2 pictures are links and are not loaded. Import them as files.",
    );
    expect(prepared.notices).toContain(pictureLinkNotice(prepared.project));
  });

  it("renames duplicate picture names when adding and opening", async () => {
    useMockImage();
    const project = createDefaultProject();
    project.assets = [
      { id: "one", name: "board.png", data: "data:image/png;base64,iVBORw0KGgo=" },
      { id: "two", name: "board.png", data: "data:image/png;base64,iVBORw0KGgo=" },
    ];
    const opened = await importProject(JSON.stringify(project));
    if ("error" in opened) throw new Error(opened.error);
    expect(opened.project.assets?.map((asset) => asset.name)).toEqual(["board.png", "board 2.png"]);
    const added = addAsset(opened.project, {
      id: "three",
      name: "board.png",
      data: "data:image/png;base64,iVBORw0KGgo=",
    });
    expect(added.assets?.at(-1)?.name).toBe("board 3.png");
  });

  it("leaves a bad imported picture out with a notice naming it", async () => {
    useMockImage();
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((definition) => definition.type === "card");
    if (card?.appearance?.kind !== "card") throw new Error("Missing card fixture");
    card.appearance.front.image = "asset:bad";
    project.assets = [{ id: "bad", name: "bad.png", data: "data:image/png;base64,aGVsbG8=" }];
    const result = await importProject(JSON.stringify(project));
    if ("error" in result) throw new Error(result.error);
    expect(result.project.assets).toBeUndefined();
    const updatedCard = result.project.componentDefinitions.find(
      (definition) => definition.id === card.id,
    );
    expect(
      updatedCard?.appearance?.kind === "card" ? updatedCard.appearance.front.image : "missing",
    ).toBeNull();
    expect(result.notices.some((notice) => notice.includes("bad.png"))).toBe(true);
  });

  it("clears bad direct data URLs and missing references without refusing the project", async () => {
    useMockImage();
    const project = createDefaultProject();
    const card = project.componentDefinitions.find((definition) => definition.type === "card");
    const board = project.componentDefinitions.find((definition) => definition.type === "board");
    if (card?.appearance?.kind !== "card" || board?.appearance?.kind !== "board") {
      throw new Error("Missing picture fixtures");
    }
    card.appearance.front.image = "data:image/png;base64,aGVsbG8=";
    board.appearance.image = "asset:missing";
    const result = await importProject(JSON.stringify(project));
    if ("error" in result) throw new Error(result.error);
    const updatedCard = result.project.componentDefinitions.find(
      (definition) => definition.id === card.id,
    );
    const updatedBoard = result.project.componentDefinitions.find(
      (definition) => definition.id === board.id,
    );
    expect(
      updatedCard?.appearance?.kind === "card" ? updatedCard.appearance.front.image : "missing",
    ).toBeNull();
    expect(
      updatedBoard?.appearance?.kind === "board" ? updatedBoard.appearance.image : "missing",
    ).toBe("");
    expect(result.notices.some((notice) => notice.includes("Card front picture"))).toBe(true);
    expect(result.notices.some((notice) => notice.includes("Board picture"))).toBe(true);
  });

  it("rejects oversized project pictures but keeps the project usable", async () => {
    useMockImage();
    const project = createDefaultProject();
    const largeSvg = `<svg>${"x".repeat(MAX_PICTURE_BYTES)}</svg>`;
    project.assets = [
      {
        id: "large",
        name: "large.svg",
        data: `data:image/svg+xml;base64,${btoa(largeSvg)}`,
      },
    ];
    const prepared = await prepareProject(project);
    expect(prepared.project.assets).toBeUndefined();
    expect(prepared.notices.some((notice) => notice.includes("large.svg"))).toBe(true);

    MockImage.width = 4096;
    project.assets = [{ id: "wide", name: "wide.png", data: "data:image/png;base64,iVBORw0KGgo=" }];
    const wide = await prepareProject(project);
    expect(wide.project.assets).toBeUndefined();
    expect(wide.notices.some((notice) => notice.includes("wide.png"))).toBe(true);
    const opened = await importProject(JSON.stringify(project));
    if ("error" in opened) throw new Error(opened.error);
    expect(opened.project.assets).toBeUndefined();
  });

  it("refuses a file larger than 30 MB before reading it", async () => {
    const arrayBuffer = vi.fn();
    const file = { size: MAX_FILE_BYTES + 1, arrayBuffer } as unknown as File;
    await expect(readPicture(file)).rejects.toThrow("This picture is larger than 30 MB.");
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it("keeps assets out of presentation-only game states", () => {
    const initial = createDefaultWorkspaceState();
    const changed = changeProject(initial, pictureProject());
    const result = applyEdit(changed, (project) => ({
      ...project,
      description: "Presentation only",
    }));
    expect(result.error).toBeNull();
    expect(result.state.canvasState.project.assets).toBeUndefined();
    expect(result.state.session?.project.assets).toBeUndefined();
    expect(result.state.session?.state.project.assets).toBeUndefined();
  });

  it("keeps assets through export, import, and undo but not in game states", async () => {
    useMockImage();
    const initial = createDefaultWorkspaceState();
    const edited = pictureProject();
    edited.assets!.push({
      id: "unused",
      name: "Unused picture",
      data: "data:image/png;base64,iVBORw0KGgo=",
    });
    const changed = changeProject(initial, edited);
    expect(changed.project.assets).toHaveLength(2);
    expect(changed.canvasState.project.assets).toBeUndefined();
    expect(changed.session?.project.assets).toBeUndefined();
    expect(changed.session?.state.project.assets).toBeUndefined();

    const exported = exportProject(changed.project);
    expect(JSON.parse(exported).assets.map((asset: { id: string }) => asset.id)).toEqual(["used"]);
    const imported = await importProject(exported);
    expect("project" in imported && imported.project.assets?.map((asset) => asset.id)).toEqual([
      "used",
    ]);
    expect(undoDesign(changed).project.assets).toBeUndefined();
  });
});
