import { describe, expect, it } from "vitest";

import type {
  CardFace,
  CardFaceLayoutDefinition,
  CardRegionDefinition,
  ComponentAppearance,
  ComponentDefinition,
  DieFace,
  Project,
} from "../src/index.js";

const front: CardFace = {
  layoutId: "layout-standard",
  title: "Café 東京",
  text: "保持 é\nSecond line",
  image: null,
  icons: ["icon-sword"],
  fields: { rank: 7, active: true, note: null },
};

const back: CardFace = {
  layoutId: "layout-standard",
  title: "Verso",
  text: " Dos ",
  image: "card-back.png",
  icons: [],
  fields: {},
};

const regions: CardRegionDefinition[] = [
  {
    id: "region-title",
    kind: "title",
    x: 2,
    y: 2,
    width: 59,
    height: 8,
    fieldAttributeId: null,
  },
  {
    id: "region-text",
    kind: "text",
    x: 2,
    y: 12,
    width: 59,
    height: 30,
    fieldAttributeId: null,
  },
  {
    id: "region-icon",
    kind: "icon",
    x: 2,
    y: 44,
    width: 8,
    height: 8,
    fieldAttributeId: null,
  },
  {
    id: "region-image",
    kind: "image",
    x: 12,
    y: 44,
    width: 49,
    height: 40,
    fieldAttributeId: null,
  },
  {
    id: "region-field",
    kind: "field",
    x: 2,
    y: 86,
    width: 20,
    height: 8,
    fieldAttributeId: "attr-rank",
  },
];

const cardLayout: CardFaceLayoutDefinition = {
  id: "layout-standard",
  name: "Standard card",
  regions,
};

const dieFaces: DieFace[] = [
  { id: "face-one", text: "1", icon: null, value: 1 },
  { id: "face-snow", text: "Snow ❄", icon: "icon-snow", value: null },
];

const cardAppearance: ComponentAppearance = {
  kind: "card",
  front,
  back,
};

const appearances: ComponentAppearance[] = [
  { kind: "board", image: "board.png" },
  cardAppearance,
  { kind: "token", shape: "pawn", color: "red", customShape: null },
  { kind: "token", shape: "meeple", color: "blue", customShape: null },
  {
    kind: "token",
    shape: "custom",
    color: "green",
    customShape: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 5, y: 8.5 },
    ],
  },
  { kind: "die", sideCount: 2, faces: dieFaces },
];

const visualFixture: {
  appearances: ComponentAppearance[];
  component: Pick<ComponentDefinition, "appearance">;
  project: Pick<Project, "cardLayouts">;
} = {
  appearances,
  component: { appearance: cardAppearance },
  project: { cardLayouts: [cardLayout] },
};

describe("visual JSON contracts", () => {
  it("strictly assigns every visual shape and preserves it through JSON", () => {
    const restored = JSON.parse(
      JSON.stringify(visualFixture),
    ) as typeof visualFixture;

    expect(restored).toEqual(visualFixture);
    expect(restored.appearances).toHaveLength(6);
    expect(restored.appearances[1]).toMatchObject({
      front: { title: "Café 東京", text: "保持 é\nSecond line" },
      back: { title: "Verso", text: " Dos " },
    });
    expect(
      restored.project.cardLayouts?.[0]?.regions.map((region) => region.kind),
    ).toEqual(["title", "text", "icon", "image", "field"]);
  });

  it("emits nothing for absent optional visual properties", () => {
    const legacy: Pick<ComponentDefinition, "appearance"> &
      Pick<Project, "cardLayouts"> = {};

    expect(JSON.stringify(legacy)).toBe("{}");
  });
});
