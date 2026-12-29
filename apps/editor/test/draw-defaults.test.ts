import { describe, expect, it } from "vitest";
import type { CardFace, ComponentDefinition, Project } from "@web-bg/engine";
import { createDefaultProject } from "./fixtures/defaultProject.js";
import {
  automaticRegionLabel,
  cardDrawing,
  defaultBackFace,
  defaultTokenAppearance,
  regionStyle,
  symbolForValue,
} from "../src/table/draw/defaults.js";
import { drawCard, drawHiddenCard } from "../src/table/draw/card.js";
import { tablePalette } from "../src/theme/palette.js";
import { tokens } from "../src/theme/tokens.js";
import { fakeContext } from "./fakeContext.js";

const palette = tablePalette("light");
const box = { x: 0, y: 0, width: 127, height: 176 };

function cardDefinition(): ComponentDefinition {
  const project = createDefaultProject();
  const definition = project.componentDefinitions.find((candidate) => candidate.type === "card")!;
  const base: ComponentDefinition = { ...definition };
  delete base.appearance;
  return {
    ...base,
    name: "Plain card",
    attributes: [
      { id: "rank", name: "Rank", type: "number", defaultValue: 7 },
      { id: "suit", name: "Suit", type: "string", defaultValue: "hearts" },
      { id: "note", name: "Note", type: "string", defaultValue: "A short note" },
    ],
  };
}

function projectWith(definition: ComponentDefinition): Project {
  const project = createDefaultProject();
  return {
    ...project,
    componentDefinitions: [
      definition,
      ...project.componentDefinitions.filter((item) => item.id !== definition.id),
    ],
    cardLayouts: [],
  };
}

describe("automatic drawing defaults", () => {
  it("builds a named face with a large value and labelled secondary values", () => {
    const definition = cardDefinition();
    const project = projectWith(definition);
    const drawing = cardDrawing(definition, project, {}, "front");
    expect(drawing?.layout.regions.length).toBeGreaterThan(2);
    const fake = fakeContext();
    drawCard(fake.context, {
      definition,
      attributes: {},
      project,
      side: "front",
      box,
      palette,
    });
    const texts = fake.texts.map((entry) => entry.text);
    expect(texts).toContain("Plain card");
    expect(texts.some((text) => text.includes("7"))).toBe(true);
    expect(texts.some((text) => text.includes("Rank"))).toBe(false);
    expect(
      drawing?.layout.regions.some(
        (region) => automaticRegionLabel(drawing.layout, region) === "Note",
      ),
    ).toBe(true);
    expect(drawing?.layout.regions.some((region) => region.id === "automatic-symbol")).toBe(true);
  });

  it("keeps secondary lines small and draws their labels before their values", () => {
    const base = cardDefinition();
    const definition: ComponentDefinition = {
      ...base,
      attributes: [
        ...base.attributes,
        { id: "attack", name: "Attack", type: "number", defaultValue: 10 },
        { id: "health", name: "Health", type: "number", defaultValue: 20 },
      ],
    };
    const project = projectWith(definition);
    const drawing = cardDrawing(definition, project, {}, "front");
    const labelled = (drawing?.layout.regions ?? []).filter(
      (region) => automaticRegionLabel(drawing!.layout, region) !== null,
    );
    expect(labelled.length).toBeGreaterThan(1);
    for (const region of labelled) expect(region.height).toBeLessThanOrEqual(3.4);
    const regions = drawing?.layout.regions ?? [];
    for (const [index, first] of regions.entries()) {
      for (const second of regions.slice(index + 1)) {
        const overlaps =
          first.x < second.x + second.width &&
          first.x + first.width > second.x &&
          first.y < second.y + second.height &&
          first.y + first.height > second.y;
        expect(overlaps).toBe(false);
      }
    }
    const fake = fakeContext();
    drawCard(fake.context, {
      definition,
      attributes: {},
      project,
      side: "front",
      box,
      palette,
    });
    expect(fake.texts.map((entry) => entry.text)).toContain("Note");
    expect(fake.texts.map((entry) => entry.text)).toContain("A short note");
  });

  it("puts a secondary symbol under the large value and colours both by that symbol", () => {
    const definition = cardDefinition();
    const project = projectWith(definition);
    const drawing = cardDrawing(definition, project, {}, "front");
    const value = drawing?.layout.regions.find((region) => region.id === "automatic-value");
    const symbol = drawing?.layout.regions.find((region) => region.id === "automatic-symbol");
    expect(value?.style?.colorBy).toBe("suit");
    expect(symbol?.style?.colorBy).toBe("suit");
    expect(symbol!.y).toBeGreaterThan(value!.y);
    const fake = fakeContext();
    drawCard(fake.context, {
      definition,
      attributes: {},
      project,
      side: "front",
      box,
      palette,
    });
    expect(fake.texts.map((entry) => entry.text)).toContain("7");
    expect(
      fake.writes.some(
        (write) => write.name === "fillStyle" && write.value === tokens.card.symbolRed,
      ),
    ).toBe(true);
  });

  it("fills the free card space with a bold value and symbol pair", () => {
    const base = cardDefinition();
    const definition = { ...base, attributes: base.attributes.slice(0, 2) };
    const drawing = cardDrawing(definition, projectWith(definition), {}, "front");
    const value = drawing?.layout.regions.find((region) => region.id === "automatic-value");
    const symbol = drawing?.layout.regions.find((region) => region.id === "automatic-symbol");
    expect(value?.height).toBeCloseTo(88 * 0.32);
    expect(symbol?.height).toBeCloseTo(88 * 0.26);
    expect(value?.style?.weight).toBe("bold");
    const pairCentre = ((value?.y ?? 0) + (symbol?.y ?? 0) + (symbol?.height ?? 0)) / 2;
    expect(pairCentre).toBeCloseTo((18.56 + 84) / 2);
  });

  it("keeps a number-only value large and centred", () => {
    const base = cardDefinition();
    const definition = { ...base, attributes: base.attributes.slice(0, 1) };
    const drawing = cardDrawing(definition, projectWith(definition), {}, "front");
    const value = drawing?.layout.regions.find((region) => region.id === "automatic-value");
    expect(value?.height).toBeCloseTo(88 * 0.34);
    expect((value?.y ?? 0) + (value?.height ?? 0) / 2).toBeCloseTo((18.56 + 84) / 2);
  });

  it("uses the free space for long text without making it huge", () => {
    const base = cardDefinition();
    const face: CardFace = {
      layoutId: "empty",
      title: "Plain card",
      text: "A long explanation that should wrap rather than disappear",
      image: null,
      icons: [],
      fields: {},
    };
    const definition: ComponentDefinition = {
      ...base,
      attributes: [
        {
          id: "description",
          name: "Description",
          type: "string",
          defaultValue: "a very long description",
        },
      ],
      appearance: { kind: "card", front: face, back: face },
    };
    const project = {
      ...projectWith(definition),
      cardLayouts: [{ id: "empty", name: "Empty", regions: [] }],
    };
    const drawing = cardDrawing(definition, project, {}, "front");
    const text = drawing?.layout.regions.find((region) => region.id === "automatic-text");
    expect(text).toBeDefined();
    expect(text?.style?.size).toBeLessThanOrEqual(6);
    const regions = drawing?.layout.regions ?? [];
    for (const [index, first] of regions.entries()) {
      for (const second of regions.slice(index + 1)) {
        const overlaps =
          first.x < second.x + second.width &&
          first.x + first.width > second.x &&
          first.y < second.y + second.height &&
          first.y + first.height > second.y;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("keeps automatic regions separate on a short card", () => {
    const definition = { ...cardDefinition(), size: { width: 63.5, height: 20 } };
    const drawing = cardDrawing(definition, projectWith(definition), {}, "front");
    const regions = drawing?.layout.regions ?? [];
    for (const [index, first] of regions.entries()) {
      for (const second of regions.slice(index + 1)) {
        const overlaps =
          first.x < second.x + second.width &&
          first.x + first.width > second.x &&
          first.y < second.y + second.height &&
          first.y + first.height > second.y;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("retains a symbol when a short card has no middle room", () => {
    const definition = { ...cardDefinition(), size: { width: 63.5, height: 5 } };
    const drawing = cardDrawing(definition, projectWith(definition), {}, "front");
    expect(drawing?.layout.regions.some((region) => region.fieldAttributeId === "suit")).toBe(true);
  });

  it("keeps an automatic value whole and cuts its label when they do not fit", () => {
    const base = cardDefinition();
    const definition: ComponentDefinition = {
      ...base,
      size: { width: 20, height: 20 },
      attributes: [
        { id: "primary", name: "Primary", type: "number", defaultValue: 1 },
        { id: "defence", name: "Defence", type: "number", defaultValue: 12 },
      ],
    };
    const fake = fakeContext();
    drawCard(fake.context, {
      definition,
      attributes: {},
      project: projectWith(definition),
      side: "front",
      box: { x: 0, y: 0, width: 48, height: 48 },
      palette,
    });
    const texts = fake.texts.map((entry) => entry.text);
    expect(texts).toContain("12");
    expect(texts).not.toContain("Defence");
    expect(texts.some((text) => text.endsWith("…"))).toBe(true);
  });

  it("cuts an automatic value at its end when the value alone is too wide", () => {
    const base = cardDefinition();
    const definition: ComponentDefinition = {
      ...base,
      size: { width: 20, height: 20 },
      attributes: [
        { id: "primary", name: "Primary", type: "number", defaultValue: 1 },
        { id: "defence", name: "Defence", type: "string", defaultValue: "ZZZZZZZZZZZZ" },
      ],
    };
    const fake = fakeContext();
    drawCard(fake.context, {
      definition,
      attributes: {},
      project: projectWith(definition),
      side: "front",
      box: { x: 0, y: 0, width: 48, height: 48 },
      palette,
    });
    const texts = fake.texts.map((entry) => entry.text);
    expect(texts).not.toContain("ZZZZZZZZZZZZ");
    expect(texts.some((text) => text.startsWith("ZZZZ") && text.endsWith("…"))).toBe(true);
  });

  it("uses instance attributes before definition defaults", () => {
    const definition = cardDefinition();
    const project = projectWith(definition);
    const fake = fakeContext();
    drawCard(fake.context, {
      definition,
      attributes: { rank: 12, suit: "clubs", note: "Another card" },
      project,
      side: "front",
      box,
      palette,
    });
    expect(fake.texts.map((entry) => entry.text)).toContain("12");
    expect(fake.texts.map((entry) => entry.text)).not.toContain("7");
  });

  it("draws plural symbol values and keeps an authored value style in control", () => {
    expect(symbolForValue("hearts")).toBe("heart");
    expect(symbolForValue("SWORD")).toBe("sword");
    expect(symbolForValue("not a symbol")).toBeNull();
    const definition = cardDefinition();
    const project = projectWith(definition);
    const fake = fakeContext();
    drawCard(fake.context, {
      definition,
      attributes: {},
      project,
      side: "front",
      box,
      palette,
    });
    expect(
      fake.writes.some(
        (write) => write.name === "fillStyle" && write.value === tokens.card.symbolRed,
      ),
    ).toBe(true);
  });

  it("keeps the values shown as symbols or colours when a card face has no regions yet", () => {
    const definition = cardDefinition();
    const face: CardFace = {
      layoutId: "empty",
      title: "Plain card",
      text: "",
      image: null,
      icons: [],
      fields: {},
    };
    const card: ComponentDefinition = {
      ...definition,
      appearance: { kind: "card", front: face, back: face },
    };
    const valueStyles = { rank: { "7": { text: "VII" } } };
    const project: Project = {
      ...projectWith(card),
      cardLayouts: [{ id: "empty", name: "Empty", regions: [], valueStyles }],
    };
    const drawing = cardDrawing(card, project, {}, "front");
    expect(drawing?.layout.regions.length).toBeGreaterThan(1);
    expect(drawing?.layout.valueStyles).toEqual(valueStyles);
  });

  it("uses region height, bold titles and centred values unless styles say otherwise", () => {
    const region = {
      id: "value",
      kind: "field" as const,
      x: 0,
      y: 0,
      width: 20,
      height: 4,
      fieldAttributeId: "rank",
    };
    expect(regionStyle(region)).toMatchObject({ size: 4, align: "center", valign: "middle" });
    expect(regionStyle({ ...region, kind: "title" }).weight).toBe("bold");
    expect(regionStyle({ ...region, style: { size: 9, align: "right" } })).toMatchObject({
      size: 9,
      align: "right",
    });
  });

  it("selects lattice back colours by layout position and preserves a set style", () => {
    const project = createDefaultProject();
    const face: CardFace = {
      layoutId: "second",
      title: "",
      text: "",
      image: null,
      icons: [],
      fields: {},
    };
    project.cardLayouts = [
      { id: "first", name: "First", regions: [] },
      { id: "second", name: "Second", regions: [] },
    ];
    const back = defaultBackFace(face, project);
    expect(back.style).toEqual({
      background: tokens.card.backs[1]!.background,
      accent: tokens.card.backs[1]!.accent,
      pattern: "lattice",
    });
    const styled = {
      ...face,
      style: { background: "black", accent: "white", pattern: "dots" as const },
    };
    expect(defaultBackFace(styled, project)).toBe(styled);
    const fake = fakeContext();
    drawHiddenCard(fake.context, face, box, palette, project);
    expect(
      fake.writes.some(
        (write) => write.name === "strokeStyle" && write.value === tokens.card.backs[1]!.accent,
      ),
    ).toBe(true);
  });

  it("defaults a missing token to a disc and uses definition order for colour", () => {
    const project = createDefaultProject();
    const token = project.componentDefinitions.find((candidate) => candidate.type === "token")!;
    const missing: ComponentDefinition = { ...token };
    delete missing.appearance;
    const appearance = defaultTokenAppearance(missing, project, ["one", "two", "three"]);
    expect(appearance).toMatchObject({ shape: "disc", color: "three", customShape: null });
    const authored = {
      ...token,
      appearance: {
        kind: "token" as const,
        shape: "ring" as const,
        color: "red",
        customShape: null,
      },
    };
    expect(defaultTokenAppearance(authored, project)).toBe(authored.appearance);
  });
});
