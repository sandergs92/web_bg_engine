import { describe, expect, it } from "vitest";
import type {
  CoreActionMove,
  EffectModifierScope,
  EffectNode,
  EffectTemplateDefinition,
  Expression,
  GeneratedMoves,
  GameEvent,
  GameState,
  ModifierDuration,
  ModifierInstance,
  ModifierTemplate,
  Move,
  MoveContinuation,
  PendingDecision,
  PhaseDefinition,
  PlayerView,
  Project,
  QueuedEffect,
  RuleConfig,
  ScoringDefinition,
  StandingRuleDefinition,
  TriggerDefinition,
} from "../src/types.js";
const literal: Expression = { kind: "literal", value: "Café 東京" };
const dynamic: Expression = { kind: "sourceComponent" };
const generated: GeneratedMoves = {
  of: { kind: "components", zoneId: literal },
  move: { type: "component.move", payload: { componentId: { kind: "item" }, toZoneId: literal } },
};
const promptOptions: CoreActionMove[] = [generated.move];
const move: Move = { id: "move", type: "component.move", actor: "s1", payload: { componentId: "card" } };
const event: GameEvent = {
  sequence: 1, actor: null, type: "turn.changed",
  cause: { moveId: null, clauseId: null, effectId: null, parentSequence: null },
  payload: {}, visibility: "public", viewers: [],
};
const scopes: EffectModifierScope[] = [
  { kind: "all" }, { kind: "seat", seatId: dynamic },
  { kind: "component", componentId: dynamic }, { kind: "zone", zoneId: dynamic },
];
const durations: ModifierDuration[] = [
  { kind: "source" }, { kind: "event", eventType: "component.moved" },
  { kind: "sequence", endSequence: 4 }, { kind: "events", count: 2 },
];
const modifierTemplates: ModifierTemplate[] = scopes.map((scope, index): ModifierTemplate => ({
  id: `modifier-${index}`, sourceId: dynamic, ruleId: "rule", ruleSourceId: "source-rulebook",
  scope, duration: durations[index]!, value: literal,
  ...(index === 0 ? { sourceZoneId: literal } : {}),
}));
const ifWithoutElse: EffectNode = { kind: "if", condition: dynamic, then: { kind: "noop" } };
const promptEffect: EffectNode = {
  kind: "prompt", seatId: dynamic, prompt: "Choose Café 東京", required: false,
  options: promptOptions, generatedOptions: generated,
};
const legacyPrompt: EffectNode = { kind: "prompt", seatId: dynamic, prompt: "Legacy", required: true, options: promptOptions };
const effects: EffectNode[] = [
  { kind: "noop" },
  { kind: "sequence", nodes: [{ kind: "noop" }, { kind: "endGame", reason: "Café 東京" }] },
  { kind: "if", condition: literal, then: { kind: "noop" }, else: { kind: "replaceEvent", effect: null } },
  ifWithoutElse,
  { kind: "moveComponent", componentId: dynamic, toZoneId: { kind: "perSeatZone", zoneId: literal, seatId: dynamic }, position: null, cell: { row: 1, column: 2 } },
  { kind: "moveComponent", componentId: literal, toZoneId: literal, position: 3, cell: null },
  { kind: "setAttribute", holder: { kind: "seat", seatId: dynamic }, attributeId: "score", value: literal },
  { kind: "transferAttribute", fromHolder: { kind: "component", componentId: dynamic }, fromAttributeId: "score", toHolder: { kind: "seat", seatId: dynamic }, toAttributeId: "bank", amount: literal },
  { kind: "shuffle", zoneId: dynamic },
  { kind: "setState", componentId: dynamic, state: literal },
  { kind: "roll", componentId: dynamic },
  promptEffect, legacyPrompt,
  { kind: "startModifier", modifier: modifierTemplates[0]! },
  { kind: "endModifier", modifierId: dynamic },
  { kind: "endGame", reason: "Done" },
  { kind: "replaceEvent", effect: null },
  { kind: "replaceEvent", effect: { kind: "noop" } },
];
const triggers: TriggerDefinition[] = [
  { eventType: "component.move", timing: "when", optional: false, order: 2, condition: literal },
  { eventType: "any", timing: "after", optional: true, order: 1 },
];
const standingRules: StandingRuleDefinition[] = [
  { id: "standing", name: "Standing", condition: literal, effectTemplateId: "template", sourceId: "source-rulebook" },
];
const phaseKinds = ["setup", "round", "phase", "turn", "step", "end"] as const;
const phases: PhaseDefinition[] = phaseKinds.map((kind, index): PhaseDefinition => ({
  id: kind, name: kind, parentId: index ? phaseKinds[index - 1]! : null, active: kind === "end" ? null : literal, legalMoveIds: [],
  endCondition: kind === "end" ? null : literal, sourceId: "source-rulebook", kind,
  nextPhaseId: phaseKinds[index + 1] ?? null, ...(kind === "turn" ? { actionBudget: 3 } : {}),
}));
const scoring: ScoringDefinition = { sourceId: "source-rulebook", score: literal, endReason: "Café 東京" };
const ruleConfig: RuleConfig = { maxAutomaticIterations: 100 };
const effectTemplates: EffectTemplateDefinition[] = [
  { id: "template", name: "Template", textPattern: "Café 東京", parameters: {}, workspace: {}, compiled: { kind: "noop" }, sourceId: "source-rulebook", trigger: triggers[0]! },
  { id: "legacy-template", name: "Legacy", textPattern: "Legacy", parameters: {}, workspace: {}, compiled: { kind: "noop" }, sourceId: "source-rulebook" },
];
const project: Project = {
  id: "project", name: "Project", description: "Café 東京",
  table: { width: 1, height: 1, snapGrid: null },
  rulebook: { markdown: "Café 東京", version: "1", sources: [{ id: "source-rulebook", title: "Rulebook", version: "1", kind: "rulebook" }] },
  componentDefinitions: [], zoneDefinitions: [], layouts: [], attributes: [], derivedValues: [], coreActions: [],
  standingRules, phases, effectTemplates, vocabulary: [], scoring, ruleConfig,
};
const legacyProject: Project = { ...project };
delete legacyProject.scoring;
delete legacyProject.ruleConfig;
const legacyModifier: ModifierInstance = {
  id: "legacy-modifier", sourceId: "source", ruleId: "rule", scope: { kind: "all" }, duration: { kind: "source" }, value: true,
};
const modifier: ModifierInstance = { ...legacyModifier, id: "modifier", ruleSourceId: "source-rulebook", duration: { kind: "events", count: 2 } };
const originalState: GameState = {
  project, layoutId: "layout", seats: [], phasePointer: "turn", zones: [], components: [], attributes: [],
  modifiers: [legacyModifier, modifier], pendingDecision: null, openWindows: [],
  generator: { algorithm: "mulberry32", seed: 1, state: 1 }, sequence: { nextEventSequence: 2, nextMoveSequence: 1 },
  turn: 2, turnEvents: [event], status: "ended", scores: { s1: 3 }, ranking: ["s1"], endReason: "Café 東京",
};
const legacyState: GameState = { ...originalState, project: legacyProject };
delete legacyState.turn;
delete legacyState.turnEvents;
delete legacyState.status;
delete legacyState.scores;
delete legacyState.ranking;
delete legacyState.endReason;
const queuedEffects: QueuedEffect[] = [
  { id: "queued-new", clauseId: "clause", effectTemplateId: "template", optional: false, parameters: {}, order: 2, sourceComponentId: "card" },
  { id: "queued-legacy", clauseId: null, effectTemplateId: "template", optional: true, parameters: {} },
];
const continuations: MoveContinuation[] = (["setup", "move", "settle"] as const).map((stage): MoveContinuation => ({
  originalState, move: stage === "move" ? move : null, stage,
  entries: [{ kind: "answer", move }, { kind: "rejected", events: [event] }], emittedCount: 2,
}));
const pending: PendingDecision = {
  id: "decision", kind: "prompt", seatId: "s1", moveId: "move", cause: event.cause,
  options: [move], prompt: "Choose Café 東京", required: false, continuation: continuations[0]!,
};
const legacyPending: PendingDecision = {
  id: "legacy-decision", kind: "choice", seatId: "s1", moveId: null, cause: event.cause, options: [], prompt: null,
};
const stateWithPending: GameState = { ...originalState, pendingDecision: pending, status: "playing", endReason: null };
const viewBase: PlayerView = {
  seats: [], phasePointer: null, zones: [], components: [], attributes: [], modifiers: [], pendingDecision: null,
  openWindows: [], sequence: { nextEventSequence: 2, nextMoveSequence: 1 }, activeSeats: [],
};
const projectedView: PlayerView = {
  ...viewBase, derivedValues: { score: 3, text: "Café 東京" }, ranking: ["s1"], legalMoves: [move],
};
const legacyView: PlayerView = { ...viewBase };
function roundTrip<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }

function expectOmitted(value: unknown, keys: string[]): void {
  const record = value as Record<string, unknown>, json = JSON.stringify(record);
  for (const key of keys) {
    expect(Object.keys(record)).not.toContain(key); expect(json).not.toContain(`"${key}":`);
  }
}
describe("effect and authored-rule JSON contracts", () => {
  it("round-trips every effect, trigger, modifier, rule, and runtime record", () => {
    const records: unknown[] = [
      ...effects, ...triggers, ...scopes, ...durations, ...modifierTemplates,
      ...standingRules, ...phases, scoring, ruleConfig, ...effectTemplates,
      legacyModifier, modifier, ...queuedEffects, ...continuations, pending, legacyPending,
      originalState, legacyState, stateWithPending, project, legacyProject, projectedView, legacyView,
      literal, generated, move, event, promptEffect,
    ];
    for (const record of records) expect(roundTrip(record)).toEqual(record);
    expect(triggers.map((trigger) => trigger.timing)).toEqual(["when", "after"]);
    expect(phases.map((phase) => phase.kind)).toEqual(phaseKinds);
    expect([originalState.status, stateWithPending.status]).toEqual(["ended", "playing"]);
    expect(effects.filter((node) => node.kind === "replaceEvent")).toHaveLength(2);
    expect(roundTrip(promptEffect)).toMatchObject({ prompt: "Choose Café 東京", generatedOptions: generated });
    expect(roundTrip(literal).value).toBe("Café 東京");
    expect(roundTrip(project).rulebook.markdown).toBe("Café 東京");
  });

  it("omits absent optionals and never emits history-only keys", () => {
    expectOmitted(ifWithoutElse, ["else"]);
    expectOmitted(legacyPrompt, ["generatedOptions"]);
    expectOmitted(triggers[1]!, ["condition"]);
    expectOmitted(modifierTemplates[1]!, ["sourceZoneId"]);
    expectOmitted(phases[1]!, ["actionBudget"]);
    expectOmitted(effectTemplates[1]!, ["trigger"]);
    expectOmitted(legacyModifier, ["ruleSourceId"]);
    expectOmitted(legacyPending, ["required", "continuation"]);
    expectOmitted(queuedEffects[1]!, ["order", "sourceComponentId"]);
    expectOmitted(legacyState, ["turn", "turnEvents", "status", "scores", "ranking", "endReason"]);
    expectOmitted(legacyProject, ["scoring", "ruleConfig"]);
    expectOmitted(legacyView, ["derivedValues", "ranking", "legalMoves"]);
    const serialized = JSON.stringify({ effects, triggers, modifierTemplates, phases, scoring, ruleConfig, project, originalState, legacyState, stateWithPending, projectedView, legacyView });
    expect(serialized).not.toContain('"eventHistory"');
    expect(serialized).not.toContain('"turnOnly"');
  });
});
