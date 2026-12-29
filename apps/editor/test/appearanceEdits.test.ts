import { initializeGame } from "@web-bg/engine";
import type { ComponentAppearance, Project } from "@web-bg/engine";
import { describe, expect, it } from "vitest";
import { nextDieFaceId, updateComponentAppearance } from "../src/appearanceEdits.js";
import { createDefaultProject, createDefaultSeats } from "./fixtures/defaultProject.js";

type DieAppearance = Extract<ComponentAppearance, { kind: "die" }>;
type TokenAppearance = Extract<ComponentAppearance, { kind: "token" }>;

function definition(project: Project, id: string) {
  const item = project.componentDefinitions.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`Missing ${id}`);
  return item;
}

function appearance(project: Project, id: string): ComponentAppearance {
  const value = definition(project, id).appearance;
  if (value === undefined) throw new Error(`Missing appearance for ${id}`);
  return value;
}

function dieAppearance(project: Project): DieAppearance {
  const value = appearance(project, "die");
  if (value.kind !== "die") throw new Error("Die appearance is missing");
  return value;
}

function clone(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

function initialize(project: Project): void {
  initializeGame(project, "layout-default", createDefaultSeats(), 42);
}

describe("component appearance edits", () => {
  it("updates a board image with exact Unicode and initializes", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const input: ComponentAppearance = { kind: "board", image: "maps/東京 café.png" };
    const updated = updateComponentAppearance(project, "board", input);

    expect(appearance(updated, "board")).toEqual(input);
    expect(project).toEqual(before);
    expect(updated).not.toBe(project);
    expect(updated.layouts).not.toBe(project.layouts);
    expect(() => initialize(updated)).not.toThrow();
    input.image = "changed.png";
    expect(appearance(updated, "board")).toEqual({ kind: "board", image: "maps/東京 café.png" });
  });

  it("updates token shape, color, and custom points without retaining mutable data", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const input: TokenAppearance = {
      kind: "token",
      shape: "custom",
      color: "#12abEF",
      customShape: [{ x: -1.5, y: 0 }, { x: 20, y: 2.5 }],
    };
    const expected = structuredClone(input);
    const updated = updateComponentAppearance(project, "token", input);

    expect(appearance(updated, "token")).toEqual(expected);
    expect(project).toEqual(before);
    expect(() => initialize(updated)).not.toThrow();
    input.customShape![0]!.x = 99;
    expect(appearance(updated, "token")).toEqual(expected);
    const result = appearance(updated, "token");
    if (result.kind !== "token") throw new Error("Token appearance is missing");
    result.customShape![0]!.x = 500;
    expect(input.customShape![0]!.x).toBe(99);
    expect(project).toEqual(before);
  });

  it("updates die sides and faces with exact text and detached nested data", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const input: DieAppearance = {
      kind: "die",
      sideCount: 2,
      faces: [
        { id: "face-a", text: "一 ❄ 東京", icon: "icon-snow", value: 1.5 },
        { id: "face-b", text: " Dos ", icon: null, value: null },
      ],
    };
    const updated = updateComponentAppearance(project, "die", input);

    expect(appearance(updated, "die")).toEqual(input);
    expect(project).toEqual(before);
    expect(() => initialize(updated)).not.toThrow();
    input.faces[0]!.text = "changed";
    expect(dieAppearance(updated).faces[0]!.text).toBe("一 ❄ 東京");
    dieAppearance(updated).faces[0]!.text = "result";
    expect(input.faces[0]!.text).toBe("changed");
    expect(project).toEqual(before);
  });

  it("requires exactly one target and a matching appearance kind", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const board: ComponentAppearance = { kind: "board", image: "new.png" };
    expect(() => updateComponentAppearance(project, "missing", board)).toThrow(/exactly one/);

    const ambiguous = clone(project);
    ambiguous.componentDefinitions.push({ ...definition(ambiguous, "board") });
    const ambiguousBefore = clone(ambiguous);
    expect(() => updateComponentAppearance(ambiguous, "board", board)).toThrow(/exactly one/);
    expect(ambiguous).toEqual(ambiguousBefore);

    expect(() => updateComponentAppearance(project, "board", {
      kind: "token", shape: "pawn", color: "red", customShape: null,
    })).toThrow(/kind.*match/);
    expect(() => updateComponentAppearance(project, "die", board)).toThrow(/kind.*match/);
    expect(project).toEqual(before);
  });

  it("rejects invalid die counts, duplicate IDs, icons, and non-finite values", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const base = dieAppearance(project);
    const baseBefore = structuredClone(base);
    const invalid: ComponentAppearance[] = [
      { ...base, sideCount: 1 },
      { ...base, sideCount: 7 },
      { ...base, faces: [...base.faces.slice(0, -1), { ...base.faces[0]! }] },
      { ...base, faces: base.faces.map((face, index) => index === 0 ? { ...face, icon: "missing" } : face) },
    ];
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      invalid.push({ ...base, faces: base.faces.map((face, index) => index === 0 ? { ...face, value } : face) });
    }
    for (const candidate of invalid) {
      expect(() => updateComponentAppearance(project, "die", candidate)).toThrow();
    }
    expect(project).toEqual(before);
    expect(base).toEqual(baseBefore);
  });

  it("rejects invalid token points without mutation", () => {
    const project = createDefaultProject();
    const before = clone(project);
    const base: TokenAppearance = {
      kind: "token", shape: "custom", color: "green", customShape: [{ x: 0, y: 0 }],
    };
    const invalid: ComponentAppearance[] = [
      { ...base, customShape: null },
      { ...base, customShape: [{ x: Number.NaN, y: 0 }] },
      { ...base, customShape: [{ x: 0, y: Number.POSITIVE_INFINITY }] },
      { ...base, shape: "pawn", customShape: [{ x: 0, y: 0 }] },
    ];
    for (const candidate of invalid) {
      expect(() => updateComponentAppearance(project, "token", candidate)).toThrow();
    }
    expect(project).toEqual(before);
  });

  it("chooses the smallest noncolliding deterministic die face ID", () => {
    const withIds = (ids: string[]): DieAppearance => ({
      kind: "die",
      sideCount: ids.length,
      faces: ids.map((id) => ({ id, text: id, icon: null, value: null })),
    });
    expect(nextDieFaceId(withIds([]))).toBe("face-1");
    expect(nextDieFaceId(withIds(["face-1", "face-3", "other"]))).toBe("face-2");
    expect(nextDieFaceId(withIds(["face-2"]))).toBe("face-1");
    expect(nextDieFaceId(dieAppearance(createDefaultProject()))).toBe("face-7");
  });
});
