import { describe, expect, it } from "vitest";
import { placePins, placePinsDetailed } from "../src/table/pins.js";
import type { PinDraft, PinObstacle } from "../src/table/pins.js";
import type { ScreenZone } from "../src/table/types.js";

function zone(width: number): ScreenZone {
  const pieceBox = { x: 10, y: 10, width: 20, height: 20 };
  return {
    layout: {
      zoneId: "zone",
      definition: {
        id: "zone",
        name: "Zone",
        type: "stack",
        shape: { kind: "rectangle", x: 0, y: 0, width, height: 100 },
        host: { kind: "table" },
        perSeat: false,
        roleGranted: null,
        visibility: "public",
        owner: null,
        adjacency: [],
      },
      box: { x: 0, y: 0, width, height: 100 },
      polygon: [],
      cells: [],
      pieces: [],
      count: 1,
      hidden: false,
      tray: false,
    },
    box: { x: 0, y: 0, width, height: 100 },
    polygon: [],
    cells: [],
    pieces: [
      {
        layout: {
          key: "piece",
          componentId: "piece",
          zoneId: "zone",
          box: pieceBox,
          face: "front",
          cell: null,
          back: null,
        },
        box: pieceBox,
        tray: false,
      },
    ],
    tray: false,
  };
}

function draft(zone: ScreenZone, id: string, text = id): PinDraft {
  return {
    id,
    valueId: "value",
    label: "",
    text,
    icon: null,
    part: null,
    zone,
    piece: null,
  };
}

const measure = (text: string): number => text.length * 10;

describe("zone pin columns", () => {
  it("continues overflow pins in a second column to the right", () => {
    const target = zone(300);
    const drafts = Array.from({ length: 5 }, (_, index) => draft(target, `p${index}`));
    const pins = placePins(drafts, measure);
    expect(pins.slice(0, 3).map((pin) => pin.box.x)).toEqual([38, 38, 38]);
    expect(pins.slice(3).map((pin) => pin.box.x)).toEqual([78, 78]);
    expect(pins.slice(3).map((pin) => pin.box.y)).toEqual([10, 40]);
  });

  it("uses the area below the zone only when the second column does not fit", () => {
    const target = zone(80);
    const drafts = Array.from({ length: 5 }, (_, index) => draft(target, `p${index}`));
    const pins = placePins(drafts, measure);
    expect(pins.slice(0, 3).map((pin) => pin.box.x)).toEqual([38, 38, 38]);
    expect(pins.slice(3).map((pin) => pin.box.x)).toEqual([0, 0]);
    expect(pins.slice(3).map((pin) => pin.box.y)).toEqual([108, 136]);
  });

  it("measures the real pin widths when choosing the second column", () => {
    const target = zone(110);
    const drafts = [
      draft(target, "a", "a"),
      draft(target, "b", "b"),
      draft(target, "c", "c"),
      draft(target, "wide", "ww"),
    ];
    const pins = placePins(drafts, measure);
    expect(pins[3]?.box.x).toBe(68);
    expect(pins[3]?.box.y).toBe(10);
  });

  it("omits a pin that would cover another zone and retains it as omitted text", () => {
    const target = zone(80);
    const drafts = Array.from({ length: 5 }, (_, index) => draft(target, `p${index}`));
    const obstacles: PinObstacle[] = [
      { box: { x: 0, y: 108, width: 100, height: 60 }, zoneId: "next-zone" },
    ];
    const result = placePinsDetailed(drafts, measure, obstacles);
    expect(result.items.map((pin) => pin.id)).toEqual(["p0", "p1", "p2"]);
    expect(result.omitted.get("zone")?.map((draft) => draft.id)).toEqual(["p3", "p4"]);
  });

  it("omits a pin that would cover a label", () => {
    const target = zone(80);
    const drafts = Array.from({ length: 5 }, (_, index) => draft(target, `p${index}`));
    const obstacles: PinObstacle[] = [
      { box: { x: 0, y: 108, width: 100, height: 60 }, zoneId: null },
    ];
    const result = placePinsDetailed(drafts, measure, obstacles);
    expect(result.items.map((pin) => pin.id)).toEqual(["p0", "p1", "p2"]);
    expect(result.omitted.get("zone")?.map((draft) => draft.id)).toEqual(["p3", "p4"]);
  });
});
