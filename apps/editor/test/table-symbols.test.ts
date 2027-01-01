import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardFaceLayoutDefinition, ComponentDefinition, Project } from "@web-bg/engine";

import { createDefaultProject } from "./fixtures/defaultProject.js";
import { fakeContext } from "./fakeContext.js";
import type { FakeContext } from "./fakeContext.js";
import { setAssetSource } from "../src/table/draw/images.js";
import { drawSymbol } from "../src/table/draw/symbols.js";
import { drawCard } from "../src/table/draw/card.js";
import { drawDie } from "../src/table/draw/die.js";
import { drawLabel } from "../src/table/draw/label.js";
import { tablePalette } from "../src/theme/palette.js";
import type { ScenePinItem } from "../src/table/types.js";

class MockImage {
  static instances: MockImage[] = [];
  naturalWidth = 200;
  naturalHeight = 100;
  width = 200;
  height = 100;
  complete = false;
  src = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    MockImage.instances.push(this);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  MockImage.instances = [];
  setAssetSource(null);
});

function projectWithPicture(id: string, oneColour = false) {
  const project = createDefaultProject();
  project.assets = [
    {
      id,
      name: "Picture",
      data: `data:image/png;base64,${id}`,
      oneColour,
    },
  ];
  setAssetSource(project);
  return project;
}

function loadLastImage(): void {
  const image = MockImage.instances.at(-1);
  if (image === undefined) throw new Error("No image was requested");
  image.onload?.();
}

function useOffscreenCanvases(): FakeContext[] {
  const offscreens: FakeContext[] = [];
  vi.stubGlobal("document", {
    createElement: () => {
      const offscreen = fakeContext();
      offscreens.push(offscreen);
      return {
        width: 0,
        height: 0,
        getContext: () => offscreen.context,
      };
    },
  });
  return offscreens;
}

function cardWithSymbol(
  project: Project,
  kind: "field" | "icon",
  reference: string,
): ComponentDefinition {
  const region = {
    id: "symbol",
    kind,
    x: 0,
    y: 0,
    width: 50,
    height: 30,
    fieldAttributeId: kind === "field" ? "rank" : null,
    style: { fill: true, color: "#000000" },
  } as const;
  const layout: CardFaceLayoutDefinition = {
    id: "layout",
    name: "Layout",
    regions: [region],
    ...(kind === "field"
      ? { valueStyles: { rank: { x: { symbol: reference as `asset:${string}` } } } }
      : {}),
  };
  project.cardLayouts = [layout];
  const face = {
    layoutId: "layout",
    title: "",
    text: "",
    image: null,
    icons: kind === "icon" ? ["icon"] : [],
    fields: kind === "field" ? { rank: "x" } : {},
  };
  return {
    id: "card",
    type: "card",
    size: { width: 100, height: 140 },
    appearance: { kind: "card", front: face, back: { ...face, title: "Back" } },
    quantity: null,
    states: [],
    attributes: [{ id: "rank", name: "Rank", type: "string", defaultValue: "x" }],
    icons:
      kind === "icon"
        ? [
            {
              id: "icon",
              name: "Picture",
              picture: reference as `asset:${string}`,
              effectTemplateId: null,
              actionId: null,
              parameters: {},
            },
          ]
        : [],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function drawPictureCard(
  project: Project,
  definition: ComponentDefinition,
  width = 100,
  look?: "faded",
): { fake: ReturnType<typeof fakeContext>; offscreens: FakeContext[] } {
  const offscreens = useOffscreenCanvases();
  const fake = fakeContext();
  fake.context.globalAlpha = 1;
  const input = {
    definition,
    attributes: {},
    project,
    side: "front" as const,
    box: { x: 0, y: 0, width, height: width * 1.4 },
    palette: tablePalette("light"),
    ...(look === undefined ? {} : { look }),
  };
  drawCard(fake.context, input);
  loadLastImage();
  drawCard(fake.context, input);
  return { fake, offscreens };
}

describe("picture symbols", () => {
  it("draws the whole picture centred in its own proportions", () => {
    vi.stubGlobal("Image", MockImage);
    projectWithPicture("proportions");
    const fake = fakeContext();
    const box = { x: 0, y: 0, width: 20, height: 20 };
    drawSymbol(fake.context, "asset:proportions", box, "red");
    expect(fake.calls.some((call) => call.name === "drawImage")).toBe(false);
    loadLastImage();
    drawSymbol(fake.context, "asset:proportions", box, "red");
    const call = fake.calls.find((candidate) => candidate.name === "drawImage");
    expect(call?.args.slice(1)).toEqual([0, 5, 20, 10]);
  });

  it("tints through a cached offscreen canvas", () => {
    vi.stubGlobal("Image", MockImage);
    projectWithPicture("tinted", true);
    const offscreens: FakeContext[] = [];
    vi.stubGlobal("document", {
      createElement: () => {
        const offscreen = fakeContext();
        offscreens.push(offscreen);
        return {
          width: 0,
          height: 0,
          getContext: () => offscreen.context,
        };
      },
    });
    const fake = fakeContext();
    const box = { x: 0, y: 0, width: 20, height: 20 };
    drawSymbol(fake.context, "asset:tinted", box, "blue");
    loadLastImage();
    drawSymbol(fake.context, "asset:tinted", box, "blue");
    drawSymbol(fake.context, "asset:tinted", box, "blue");
    expect(offscreens).toHaveLength(1);
    expect(offscreens[0]!.calls.filter((call) => call.name === "drawImage")).toHaveLength(1);
    expect(offscreens[0]!.writes).toContainEqual({
      name: "globalCompositeOperation",
      value: "source-in",
    });
    expect(offscreens[0]!.writes).toContainEqual({ name: "fillStyle", value: "blue" });
    expect(fake.calls.filter((call) => call.name === "drawImage")).toHaveLength(2);
  });

  it("leaves a missing picture box empty without text", () => {
    vi.stubGlobal("Image", MockImage);
    const project = createDefaultProject();
    project.assets = [];
    setAssetSource(project);
    const fake = fakeContext();
    drawSymbol(fake.context, "asset:missing", { x: 0, y: 0, width: 20, height: 20 }, "red");
    expect(MockImage.instances).toHaveLength(0);
    expect(fake.calls.some((call) => call.name === "drawImage")).toBe(false);
    expect(fake.texts).toHaveLength(0);
  });
});

describe("picture symbols in the table", () => {
  it("uses the contrast colour on a filled card band", () => {
    vi.stubGlobal("Image", MockImage);
    const project = projectWithPicture("band", true);
    const definition = cardWithSymbol(project, "field", "asset:band");
    const { offscreens } = drawPictureCard(project, definition);
    expect(offscreens[0]!.writes).toContainEqual({ name: "fillStyle", value: "#FFFFFF" });
  });

  it("uses the contrast colour on a small card band", () => {
    vi.stubGlobal("Image", MockImage);
    const project = projectWithPicture("small", true);
    const definition = cardWithSymbol(project, "field", "asset:small");
    const { offscreens } = drawPictureCard(project, definition, 40);
    expect(offscreens[0]!.writes).toContainEqual({ name: "fillStyle", value: "#FFFFFF" });
  });

  it("draws a picture icon region instead of its fallback name", () => {
    vi.stubGlobal("Image", MockImage);
    const project = projectWithPicture("icon", true);
    const definition = cardWithSymbol(project, "icon", "asset:icon");
    const { fake } = drawPictureCard(project, definition);
    expect(fake.calls.some((call) => call.name === "drawImage")).toBe(true);
    expect(fake.texts.some((text) => text.text === "Picture")).toBe(false);
  });

  it("keeps faded picture symbols in the faded drawing path", () => {
    vi.stubGlobal("Image", MockImage);
    const project = projectWithPicture("faded", true);
    const definition = cardWithSymbol(project, "field", "asset:faded");
    const { fake } = drawPictureCard(project, definition, 100, "faded");
    expect(fake.calls.some((call) => call.name === "drawImage")).toBe(true);
    expect(
      fake.writes.some(
        (write) =>
          write.name === "globalAlpha" && typeof write.value === "number" && write.value < 1,
      ),
    ).toBe(true);
  });

  it("uses the automatic heart colour for a one-colour picture", () => {
    vi.stubGlobal("Image", MockImage);
    const project = projectWithPicture("heart-picture", true);
    const definition = cardWithSymbol(project, "field", "asset:heart-picture");
    definition.attributes[0]!.defaultValue = "heart";
    if (definition.appearance?.kind !== "card") throw new Error("Missing card");
    definition.appearance.front.fields.rank = "heart";
    definition.appearance.back.fields.rank = "heart";
    const layout = project.cardLayouts![0]!;
    delete layout.regions[0]!.style;
    layout.valueStyles = { rank: { heart: { symbol: "asset:heart-picture" } } };
    const { offscreens } = drawPictureCard(project, definition);
    expect(offscreens[0]!.writes).toContainEqual({ name: "fillStyle", value: "#C2272D" });
  });

  it("draws a picture on a die face without falling back to text", () => {
    vi.stubGlobal("Image", MockImage);
    projectWithPicture("die", true);
    useOffscreenCanvases();
    const definition: ComponentDefinition = {
      id: "die",
      type: "die",
      size: { width: 40, height: 40 },
      appearance: {
        kind: "die",
        sideCount: 2,
        faces: [
          { id: "face", text: "fallback", icon: "icon", value: null },
          { id: "other", text: "Other", icon: null, value: null },
        ],
      },
      quantity: null,
      states: [],
      attributes: [],
      icons: [
        {
          id: "icon",
          name: "Picture",
          picture: "asset:die",
          effectTemplateId: null,
          actionId: null,
          parameters: {},
        },
      ],
      traits: [],
      keywords: [],
      clauses: [],
    };
    const fake = fakeContext();
    const input = {
      definition,
      state: "face",
      box: { x: 0, y: 0, width: 40, height: 40 },
      palette: tablePalette("light"),
    };
    drawDie(fake.context, input);
    loadLastImage();
    drawDie(fake.context, input);
    expect(fake.calls.some((call) => call.name === "drawImage")).toBe(true);
    expect(fake.texts.some((text) => text.text === "fallback")).toBe(false);
  });

  it("draws a picture pin icon without printing its asset reference", () => {
    vi.stubGlobal("Image", MockImage);
    projectWithPicture("pin", true);
    useOffscreenCanvases();
    const item: ScenePinItem = {
      kind: "pin",
      id: "pin",
      valueId: "value",
      label: "Score",
      text: "1",
      icon: "asset:pin",
      part: null,
      box: { x: 0, y: 0, width: 120, height: 26 },
    };
    const fake = fakeContext();
    const input = { item, palette: tablePalette("light") };
    drawLabel(fake.context, input);
    loadLastImage();
    drawLabel(fake.context, input);
    expect(fake.calls.some((call) => call.name === "drawImage")).toBe(true);
    expect(fake.texts.some((text) => text.text === "asset:pin")).toBe(false);
  });
});

describe("tinted picture cache", () => {
  it("rounds sizes to a step instead of caching every zoom position", () => {
    vi.stubGlobal("Image", MockImage);
    projectWithPicture("steps", true);
    const offscreens = useOffscreenCanvases();
    const fake = fakeContext();
    drawSymbol(fake.context, "asset:steps", { x: 0, y: 0, width: 20, height: 20 }, "red");
    loadLastImage();
    drawSymbol(fake.context, "asset:steps", { x: 0, y: 0, width: 20, height: 20 }, "red");
    drawSymbol(fake.context, "asset:steps", { x: 0, y: 0, width: 21, height: 21 }, "red");
    expect(offscreens).toHaveLength(1);
  });

  it("reuses a normal scene's twelve colour and size combinations", () => {
    vi.stubGlobal("Image", MockImage);
    projectWithPicture("scene-cache", true);
    const offscreens = useOffscreenCanvases();
    const fake = fakeContext();
    const combinations = Array.from({ length: 12 }, (_, index) => ({
      width: 16 + (index % 3) * 16,
      color: ["red", "blue", "green", "purple"][index % 4]!,
    }));
    const draw = (): void => {
      for (const { width, color } of combinations) {
        drawSymbol(fake.context, "asset:scene-cache", { x: 0, y: 0, width, height: width }, color);
      }
    };
    draw();
    loadLastImage();
    draw();
    expect(offscreens).toHaveLength(12);
    draw();
    expect(offscreens).toHaveLength(12);
  });
});
