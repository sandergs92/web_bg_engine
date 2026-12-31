import { describe, expect, it } from "vitest";
import { SYMBOL_NAMES } from "@web-bg/engine";
import type {
  CardFace,
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  ComponentDefinition,
  SymbolName,
} from "@web-bg/engine";
import { createDefaultProject } from "./fixtures/defaultProject.js";
import { drawCard, cardName } from "../src/table/draw/card.js";
import { drawSymbol, isSymbol } from "../src/table/draw/symbols.js";
import { tablePalette } from "../src/theme/palette.js";
import { fakeContext } from "./fakeContext.js";

const palette = tablePalette("light");
const cardBox = { x: 10, y: 20, width: 100, height: 140 };

function region(
  id: string,
  kind: CardRegionDefinition["kind"],
  patch: Partial<CardRegionDefinition> = {},
): CardRegionDefinition {
  return {
    id,
    kind,
    x: 0,
    y: 0,
    width: 50,
    height: 30,
    fieldAttributeId: null,
    ...patch,
  };
}

function face(patch: Partial<CardFace> = {}): CardFace {
  return {
    layoutId: "layout",
    title: "Front title",
    text: "Front text",
    image: null,
    icons: [],
    fields: {},
    ...patch,
  };
}

function definition(
  front: CardFace = face(),
  back: CardFace = face({ title: "Back title", text: "Back text" }),
): ComponentDefinition {
  return {
    id: "card",
    type: "card",
    size: { width: 100, height: 140 },
    appearance: { kind: "card", front, back },
    quantity: null,
    states: [],
    attributes: [
      { id: "rank", name: "Rank", type: "string", defaultValue: "7" },
      { id: "suit", name: "Suit", type: "string", defaultValue: "heart" },
    ],
    icons: [
      { id: "icon-heart", name: "heart", effectTemplateId: null, actionId: null, parameters: {} },
    ],
    traits: [],
    keywords: [],
    clauses: [],
  };
}

function layout(regions: CardRegionDefinition[]): CardFaceLayoutDefinition {
  return { id: "layout", name: "Layout", regions };
}

function draw(
  target: ComponentDefinition,
  regions: CardRegionDefinition[],
  attributes: Record<string, string | number | boolean | null> = {},
  side: "front" | "back" = "front",
  valueStyles?: CardFaceLayoutDefinition["valueStyles"],
  box = cardBox,
) {
  const fake = fakeContext();
  const cardLayout = { ...layout(regions), ...(valueStyles === undefined ? {} : { valueStyles }) };
  drawCard(fake.context, {
    definition: target,
    attributes,
    project: { ...createDefaultProject(), cardLayouts: [cardLayout] },
    side,
    box,
    palette,
  });
  return fake;
}

describe("card symbols", () => {
  it("recognizes exactly the shared symbol names", () => {
    for (const name of SYMBOL_NAMES) expect(isSymbol(name)).toBe(true);
    expect(isSymbol("not-a-symbol")).toBe(false);
  });

  it("draws every symbol as a filled vector path", () => {
    for (const name of SYMBOL_NAMES) {
      const fake = fakeContext();
      drawSymbol(fake.context, name as SymbolName, { x: 0, y: 0, width: 20, height: 20 }, "red");
      expect(fake.calls.some((call) => call.name === "fill")).toBe(true);
      expect(fake.writes.some((write) => write.name === "fillStyle" && write.value === "red")).toBe(
        true,
      );
    }
  });

  it("uses curves and stems for the card suits", () => {
    for (const name of ["heart", "club", "spade"] as const) {
      const fake = fakeContext();
      drawSymbol(fake.context, name, { x: 0, y: 0, width: 20, height: 20 }, "black");
      expect(fake.calls.some((call) => call.name === "bezierCurveTo")).toBe(true);
      if (name !== "heart") expect(fake.calls.some((call) => call.name === "lineTo")).toBe(true);
    }
  });
});

describe("drawCard", () => {
  it("uses colorBy and draws a styled symbol instead of field text", () => {
    const target = definition(face({ fields: { rank: "7", suit: "heart" } }));
    const fake = draw(
      target,
      [
        region("suit", "field", {
          fieldAttributeId: "suit",
          style: { colorBy: "suit", color: "#123456" },
        }),
      ],
      {},
      "front",
      { suit: { heart: { symbol: "heart", color: "#C2272D" } } },
    );
    expect(fake.texts).toHaveLength(0);
    expect(fake.calls.some((call) => call.name === "fill")).toBe(true);
    expect(fake.writes.some((write) => write.value === "#C2272D")).toBe(true);
    expect(fake.writes.some((write) => write.value === "#123456")).toBe(false);
  });

  it("uses a fixed region colour, with value colours taking precedence", () => {
    const fixed = draw(definition(), [region("title", "title", { style: { color: "#123456" } })]);
    expect(fixed.writes.some((write) => write.value === "#123456")).toBe(true);

    const target = definition(face({ fields: { rank: "7" } }));
    const valued = draw(
      target,
      [region("rank", "field", { fieldAttributeId: "rank", style: { color: "#123456" } })],
      {},
      "front",
      { rank: { 7: { color: "#654321" } } },
    );
    expect(valued.writes.some((write) => write.value === "#654321")).toBe(true);
    expect(valued.writes.some((write) => write.value === "#123456")).toBe(false);
  });

  it("rotates a region around its centre", () => {
    const fake = draw(definition(), [region("title", "title", { style: { rotate: 180 } })]);
    expect(fake.calls.some((call) => call.name === "rotate" && call.args[0] === Math.PI)).toBe(
      true,
    );
    expect(fake.calls.filter((call) => call.name === "translate")).toHaveLength(2);
  });

  it("uses the back face and its style on the back side", () => {
    const target = definition(
      face(),
      face({
        title: "Back title",
        style: { background: "#123456", accent: "#654321", pattern: "plain" },
      }),
    );
    const fake = draw(target, [region("title", "title")], {}, "back");
    expect(fake.texts.some((entry) => entry.text === "Back title")).toBe(true);
    expect(fake.writes.some((write) => write.value === "#123456")).toBe(true);
  });

  it("falls back to plain text for an unknown value", () => {
    const target = definition(face({ fields: { rank: 8 } }));
    const fake = draw(
      target,
      [region("rank", "field", { fieldAttributeId: "rank" })],
      {},
      "front",
      { rank: { 7: { text: "seven", symbol: "heart" } } },
    );
    expect(fake.texts.map((entry) => entry.text)).toContain("8");
    expect(fake.texts.map((entry) => entry.text)).not.toContain("seven");
  });

  it("wraps only at word boundaries", () => {
    const fake = draw(definition(), [
      region("text", "text", { width: 30, height: 100, style: { size: 8 } }),
    ]);
    const lines = fake.texts.map((entry) => entry.text);
    expect(lines).toEqual(["Front", "text"]);
    expect(lines.some((line) => line === "Fron" || line === "tex")).toBe(false);
  });

  it("ellipsizes a word that remains too wide at the minimum size", () => {
    const target = definition(face({ text: "extraordinary" }));
    const fake = draw(target, [
      region("text", "text", { width: 20, height: 100, style: { size: 12 } }),
    ]);
    expect(fake.texts.some((entry) => entry.text.endsWith("…"))).toBe(true);
  });

  it("shows the first text field and the first symbol on a small card, at least 12px", () => {
    const target = definition(face({ title: "T", fields: { rank: "R", suit: "heart" } }));
    const fake = fakeContext();
    const smallLayout = layout([
      region("title", "title", { width: 20, height: 20, style: { size: 5 } }),
      region("small", "field", {
        fieldAttributeId: "rank",
        width: 20,
        height: 20,
        style: { size: 3 },
      }),
      region("large", "field", {
        fieldAttributeId: "suit",
        width: 20,
        height: 20,
        style: { size: 12 },
      }),
    ]);
    drawCard(fake.context, {
      definition: target,
      attributes: {},
      project: {
        ...createDefaultProject(),
        cardLayouts: [
          {
            ...smallLayout,
            valueStyles: { suit: { heart: { symbol: "heart" } } },
          },
        ],
      },
      side: "front",
      box: { x: 0, y: 0, width: 40, height: 56 },
      palette,
    });
    expect(fake.texts.map((entry) => entry.text)).toEqual(["R"]);
    expect(fake.calls.some((call) => call.name === "fill")).toBe(true);
    const fonts = fake.writes
      .filter((write) => write.name === "font")
      .map((write) => String(write.value));
    expect(fonts.some((font) => / 1[2-9]px | [2-9][0-9]px /.test(font))).toBe(true);
  });

  it("keeps recorded text positions inside the card box", () => {
    const fake = draw(definition(), [
      region("title", "title", { x: 2, y: 2, width: 90, height: 20 }),
      region("text", "text", { x: 2, y: 30, width: 90, height: 100, style: { size: 8 } }),
    ]);
    for (const entry of fake.texts) {
      expect(entry.x).toBeGreaterThanOrEqual(cardBox.x);
      expect(entry.x).toBeLessThanOrEqual(cardBox.x + cardBox.width);
      expect(entry.y).toBeGreaterThanOrEqual(cardBox.y);
      expect(entry.y).toBeLessThanOrEqual(cardBox.y + cardBox.height);
    }
  });

  it("omits empty values and uses yes/no unless a value style overrides them", () => {
    const target = definition(face({ fields: { rank: null, active: true } }));
    target.attributes.push({ id: "active", name: "Active", type: "boolean", defaultValue: true });
    const empty = draw(target, [region("rank", "field", { fieldAttributeId: "rank" })]);
    expect(empty.texts.map((entry) => entry.text)).not.toContain("null");
    const boolean = draw(target, [region("active", "field", { fieldAttributeId: "active" })]);
    expect(boolean.texts.map((entry) => entry.text)).toContain("yes");
    expect(boolean.texts.map((entry) => entry.text)).not.toContain("true");
    const styled = draw(
      target,
      [region("active", "field", { fieldAttributeId: "active" })],
      {},
      "front",
      { active: { true: { text: "enabled" } } },
    );
    expect(styled.texts.map((entry) => entry.text)).toContain("enabled");
    expect(styled.texts.map((entry) => entry.text)).not.toContain("yes");
  });

  it("leaves empty automatic lines out", () => {
    const target = definition();
    delete target.appearance;
    target.attributes.push({ id: "empty", name: "Empty", type: "string", defaultValue: "" });
    const fake = fakeContext();
    drawCard(fake.context, {
      definition: target,
      attributes: { rank: null, empty: "" },
      project: { ...createDefaultProject(), cardLayouts: [] },
      side: "front",
      box: cardBox,
      palette,
    });
    const texts = fake.texts.map((entry) => entry.text);
    expect(texts).not.toContain("null");
    expect(texts.some((text) => text.includes("Empty"))).toBe(false);
    expect(texts.some((text) => text.includes("Rank"))).toBe(false);
  });

  it("uses the component name, then front title, then Card", () => {
    expect(cardName({ ...definition(), name: "Named" })).toBe("Named");
    expect(cardName(definition())).toBe("Front title");
    expect(cardName(definition(face({ title: "" })))).toBe("Card");
  });

  it("fills an empty region and chooses contrasting text", () => {
    const empty = draw(definition(face({ fields: { rank: null } })), [
      region("rank", "field", {
        fieldAttributeId: "rank",
        style: { fill: true, color: "#000000" },
      }),
    ]);
    expect(empty.calls.some((call) => call.name === "fillRect")).toBe(true);
    expect(empty.writes.some((write) => write.value === "#000000")).toBe(true);

    const dark = draw(definition(), [
      region("rank", "field", {
        fieldAttributeId: "rank",
        style: { fill: true, color: "#000000" },
      }),
    ]);
    expect(dark.writes.some((write) => write.value === "#FFFFFF")).toBe(true);
    const light = draw(definition(), [
      region("rank", "field", {
        fieldAttributeId: "rank",
        style: { fill: true, color: "#FFFFFF" },
      }),
    ]);
    expect(light.writes.some((write) => write.value === "#000000")).toBe(true);
  });

  it("keeps filled content on compact cards and fits roll ranges", () => {
    const target = definition(face({ fields: { rank: "11–12" } }));
    const filled = draw(
      target,
      [region("rank", "field", {
        fieldAttributeId: "rank",
        style: { fill: true, color: "#000000", size: 16 },
      })],
      {},
      "front",
      undefined,
      { x: 0, y: 0, width: 40, height: 56 },
    );
    expect(filled.texts.map((entry) => entry.text)).toContain("11–12");
    expect(filled.texts.map((entry) => entry.text)).not.toContain("11…");

    const plain = draw(
      target,
      [region("rank", "field", { fieldAttributeId: "rank", style: { size: 16 } })],
      {},
      "front",
      undefined,
      { x: 0, y: 0, width: 40, height: 56 },
    );
    expect(plain.texts.map((entry) => entry.text)).toContain("11–12");
    expect(plain.texts.map((entry) => entry.text)).not.toContain("11…");
  });

  it("grows a low band until its whole value fits, centred, on small cards", () => {
    const sizes = [
      { width: 40, height: 56 },
      { width: 28, height: 39 },
      { width: 26, height: 36 },
    ];
    for (const size of sizes) {
      for (const [value, separate] of ["1", "2–3", "11–12", "22"].flatMap(
        (text) => [[text, false], [text, true]] as const,
      )) {
        const label = `${value} at ${size.width} px${separate ? " on its own band" : ""}`;
        const target = definition(face({ fields: { rank: value } }));
        const band6 = { height: 6, style: { fill: true, color: "#000000", size: 16 } };
        const regions = separate
          ? [
              region("band", "field", { ...band6, fieldAttributeId: "colour" }),
              region("rank", "field", { height: 6, fieldAttributeId: "rank" }),
            ]
          : [region("rank", "field", { ...band6, fieldAttributeId: "rank" })];
        const fake = draw(
          target,
          regions,
          {},
          "front",
          undefined,
          { x: 0, y: 0, ...size },
        );
        const band = fake.calls.find((call) => call.name === "fillRect");
        const text = fake.texts.find((entry) => entry.text === value);
        if (band === undefined || text === undefined) throw new Error(`Missing ${label}`);
        const [x, y, width, height] = band.args as [number, number, number, number];
        expect(text.x, label).toBeCloseTo(x + width / 2);
        expect(text.y, label).toBeCloseTo(y + height / 2);
        const fonts = fake.writes.filter((write) => write.name === "font");
        const pixels = Number(/(\d+(?:\.\d+)?)px/.exec(String(fonts.at(-1)?.value))?.[1]);
        expect(height, label).toBeGreaterThanOrEqual(pixels * 1.15);
        expect(height, label).toBeLessThanOrEqual(size.height / 2 + 0.01);
        expect(y, label).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("fits clause text to its region and hides it below nine pixels", () => {
    const target = definition(face({ text: "" }));
    target.clauses = [{
      id: "clause",
      sourceText: "When anyone rolls 1, get 1 coin from the bank.",
      effectTemplateId: null,
      parameters: {},
      status: "mapped",
    }];
    const regions = [
      region("title", "title", { width: 100, height: 20, style: { size: 10 } }),
      region("rules", "text", {
        y: 25,
        width: 100,
        height: 50,
        style: { size: 3 },
      }),
    ];
    const large = draw(target, regions, {}, "front", undefined, {
      x: 0,
      y: 0,
      width: 100,
      height: 140,
    });
    expect(large.texts.some((entry) => entry.text.includes("When anyone"))).toBe(true);
    const small = draw(target, regions, {}, "front", undefined, {
      x: 0,
      y: 0,
      width: 50,
      height: 70,
    });
    expect(small.texts.some((entry) => entry.text.includes("When anyone"))).toBe(false);
  });

  it("keeps faded band numbers contrasting in both themes", () => {
    const target = definition(face({ fields: { rank: "7" } }));
    for (const scheme of ["light", "dark"] as const) {
      const fake = fakeContext();
      drawCard(fake.context, {
        definition: target,
        attributes: {},
        project: {
          ...createDefaultProject(),
          cardLayouts: [layout([region("rank", "field", {
            fieldAttributeId: "rank",
            style: { fill: true, color: "#1B1E27", size: 16 },
          })])],
        },
        side: "front",
        box: cardBox,
        palette: tablePalette(scheme),
        look: "faded",
      });
      expect(fake.writes.some((write) => write.name === "fillStyle" && write.value === "#000000")).toBe(
        true,
      );
    }
  });
});
