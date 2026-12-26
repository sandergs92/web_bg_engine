import { describe, expect, it } from "vitest";
import { automaticIterationCap, initializeGame } from "../src/index.js";
import type { PhaseDefinition, Project, Seat } from "../src/types.js";

const phase = (
  id: string,
  kind: PhaseDefinition["kind"],
  parentId: string | null,
  nextPhaseId: string | null,
): PhaseDefinition => ({
  id, name: id, parentId, active: null, legalMoveIds: [], endCondition: null,
  sourceId: "source", kind, nextPhaseId,
});
const project = (): Project => ({
  id: "project", name: "Project", description: "",
  table: { width: 1, height: 1, snapGrid: null },
  rulebook: { markdown: "", version: "1", sources: [{ id: "source", title: "Source", version: "1", kind: "rulebook" }] },
  componentDefinitions: [], zoneDefinitions: [],
  layouts: [{ id: "layout", name: "Layout", zones: [], components: [], setupScript: [] }],
  attributes: [], derivedValues: [], coreActions: [], standingRules: [],
  phases: [
    phase("root", "round", null, "child"),
    phase("child", "round", "root", "root"),
    phase("end", "end", "child", null),
  ],
  effectTemplates: [], vocabulary: [],
  scoring: { sourceId: "source", score: { kind: "literal", value: 1 }, endReason: "done" },
});
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const edit = (change: (p: Project) => void): Project => { const p = project(); change(p); return p; };
const seats = (): Seat[] => [{ id: "s1", kind: "human", displayName: "One", attributes: [] }];
const initialize = (p: Project) => initializeGame(p, "layout", seats(), 1);
const expectDefaults = (result: ReturnType<typeof initializeGame>, root: string | null): void => {
  expect(result.state).toMatchObject({
    phasePointer: root, turn: 1, status: "playing", scores: {}, ranking: [], endReason: null,
  });
  expect(result.events).toHaveLength(1);
  expect(result.state.turnEvents).toEqual(result.events);
  expect(result.state).not.toHaveProperty("eventHistory");
};
const rejects = (p: Project, message: RegExp): void => {
  const s = seats(), before = copy({ p, seats: s });
  expect(() => initializeGame(p, "layout", s, 1)).toThrow(message);
  expect({ p, seats: s }).toEqual(before);
};

describe("phase schema and initialization defaults", () => {
  it("initializes nested phases and finishes at the first end phase", () => {
    const result = initialize(project());
    expect(result.state).toMatchObject({
      phasePointer: "end", turn: 1, status: "ended", endReason: "done",
      scores: { s1: 1 }, ranking: ["s1"], ranks: { s1: 1 }, results: { s1: "win" },
    });
    expect(result.events[0]?.type).toBe("game.initialized");
    expect(result.events.filter((event) => event.type === "phase.entered").map((event) => event.payload.phaseId))
      .toEqual(["root", "child", "end"]);
    expect(result.state.turnEvents).toEqual(result.events);
    expect(result.state.turnEvents?.[0]).not.toBe(result.events[0]);
    expect(result.state.turnEvents?.[0]?.cause).not.toBe(result.events[0]!.cause);
    expect(result.state).not.toHaveProperty("eventHistory");
  });

  it("keeps legacy empty phases valid with a null pointer and defaults", () => {
    const p = project();
    p.phases = [];
    delete p.scoring;
    expectDefaults(initialize(p), null);
  });

  it("uses the default and overridden automatic iteration cap", () => {
    expect(automaticIterationCap(project())).toBe(100);
    const p = project();
    p.ruleConfig = { maxAutomaticIterations: 7 };
    expect(automaticIterationCap(p)).toBe(7);
  });

  it.each([
    ["zero roots", (p: Project) => { p.phases[0]!.parentId = "child"; }, /exactly one root/],
    ["multiple roots", (p: Project) => { p.phases[1]!.parentId = null; }, /exactly one root/],
    ["unknown parent", (p: Project) => { p.phases[2]!.parentId = "missing"; }, /unknown parent/],
    ["parent cycle", (p: Project) => { p.phases[1]!.parentId = "end"; p.phases[2]!.parentId = "child"; }, /parent graph.*cycle/],
    ["missing non-end next", (p: Project) => { p.phases[0]!.nextPhaseId = null; }, /existing nextPhaseId/],
    ["unknown non-end next", (p: Project) => { p.phases[0]!.nextPhaseId = "missing"; }, /existing nextPhaseId/],
    ["non-null end next", (p: Project) => { p.phases[2]!.nextPhaseId = "root"; }, /nextPhaseId:null/],
    ["no end", (p: Project) => { p.phases[2]!.kind = "phase"; p.phases[2]!.nextPhaseId = "root"; }, /at least one end phase/],
    ["missing scoring", (p: Project) => { delete p.scoring; }, /require project.scoring/],
    ["negative action budget", (p: Project) => { p.phases[0]!.actionBudget = -1; }, /actionBudget.*non-negative safe integer/],
    ["unsafe action budget", (p: Project) => { p.phases[0]!.actionBudget = Number.MAX_SAFE_INTEGER + 1; }, /actionBudget.*non-negative safe integer/],
    ["zero cap", (p: Project) => { p.ruleConfig = { maxAutomaticIterations: 0 }; }, /maxAutomaticIterations.*positive safe integer/],
    ["negative cap", (p: Project) => { p.ruleConfig = { maxAutomaticIterations: -1 }; }, /maxAutomaticIterations.*positive safe integer/],
    ["unsafe cap", (p: Project) => { p.ruleConfig = { maxAutomaticIterations: Number.MAX_SAFE_INTEGER + 1 }; }, /maxAutomaticIterations.*positive safe integer/],
  ] as Array<[string, (p: Project) => void, RegExp]>)("%s", (_name, change, message) => {
    rejects(edit(change), message);
  });
});
