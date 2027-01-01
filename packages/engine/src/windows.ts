import { evaluateExpression } from "./derived.js";
import { DerivedMemo } from "./derived-memo.js";
import { expressionContext, runEffect } from "./effects.js";
import type { EffectScope } from "./effects.js";
import { rethrowFrozenWrite } from "./immutability.js";
import { modifierValue } from "./modifier-values.js";
import { projectFirstById, projectIsStable } from "./project-definitions.js";
import { askPrompt } from "./prompts.js";
import {
  audienceFor,
  combineAudiences,
  CollectedReads,
  isVisible,
  readsPublic,
} from "./read-tracker.js";
import { EMITTED_EVENT_TYPES } from "./rules-schema.js";
import { countIteration, emit } from "./runtime.js";
import type { Run } from "./runtime.js";
import type {
  ComponentDefinition,
  EventAudience,
  EventCause,
  EffectTemplateDefinition,
  Expression,
  GameEvent,
  JsonObject,
  JsonValue,
  Move,
  OpenWindow,
  Project,
  QueuedEffect,
  SeatId,
  Visibility,
} from "./types.js";

export interface WindowTrigger {
  type: string;
  isPhase: boolean;
  isEmitted?: boolean;
  event: GameEvent;
  cause: EventCause;
  /** A hidden order on an event emitted by an earlier effect. */
  audience?: EventAudience;
}

interface EventVisibility {
  visibility: Visibility;
  viewers: SeatId[];
}

interface CollectedEffect {
  template: EffectTemplateDefinition;
  clauseId: string | null;
  parameters: JsonObject;
  optional: boolean;
  order: number;
  equalOrder: "ask" | "any";
  orderAudience?: EventAudience;
  orderReadZoneIds?: string[];
  orderReadAudiences?: EventAudience[];
  sourceComponentId?: string;
  componentIndex?: number;
  visibility: EventVisibility;
}

interface ReadyEffect extends CollectedEffect {
  queued: QueuedEffect;
  event: GameEvent;
}

function publicVisibility(): EventVisibility {
  return { visibility: "public", viewers: [] };
}

function componentVisibility(run: Run, componentId: string): EventVisibility {
  const component = run.state.components.find((candidate) => candidate.id === componentId);
  if (component === undefined) return publicVisibility();
  const zone = run.state.zones.find((candidate) => candidate.id === component.zoneId);
  const definition = zone === undefined ? undefined : projectFirstById(
    run.state.project,
    "zoneDefinitions",
    run.state.project.zoneDefinitions,
    zone.definitionId,
  );
  if (definition === undefined || definition.visibility === "public") return publicVisibility();
  const owner = zone?.seatId ?? definition.owner;
  return { visibility: "owner-only", viewers: owner === null ? [] : [owner] };
}

function effectCause(
  trigger: WindowTrigger,
  template: EffectTemplateDefinition,
  clauseId: string | null,
  componentId: string | null,
  parentSequence: number,
): EventCause {
  return {
    ...trigger.cause,
    clauseId,
    effectId: template.id,
    parentSequence,
    rule: { kind: "effectTemplate", id: template.id },
    componentId,
  };
}

function activeSeat(run: Run, trigger: WindowTrigger): SeatId | null {
  const value = evaluateExpression({ kind: "activeSeat" }, {
    state: run.state,
    event: trigger.event,
    sourceComponentId: null,
    derivedMemo: new DerivedMemo(),
    parameters: {},
    ...(run.reads === undefined ? {} : { reads: run.reads }),
  });
  const active = Array.isArray(value) ? value : [value];
  return run.state.seats.find((seat) => active.includes(seat.id))?.id ?? null;
}

function firstSeat(run: Run): SeatId {
  const seat = run.state.seats[0];
  if (seat === undefined) throw new Error("A window prompt requires at least one seat.");
  return seat.id;
}

function orderingSeat(run: Run, trigger: WindowTrigger): SeatId {
  return activeSeat(run, trigger) ?? trigger.event.actor ?? firstSeat(run);
}

function controllerOrNull(
  run: Run,
  trigger: WindowTrigger,
  sourceComponentId?: string,
): SeatId | null {
  const owner = sourceComponentId === undefined
    ? null
    : run.state.components.find((component) => component.id === sourceComponentId)?.owner ?? null;
  return owner ?? trigger.event.actor ?? activeSeat(run, trigger) ?? run.state.seats[0]?.id ?? null;
}

function controller(run: Run, trigger: WindowTrigger, sourceComponentId?: string): SeatId {
  return controllerOrNull(run, trigger, sourceComponentId) ?? firstSeat(run);
}

function templateAllowed(
  run: Run,
  trigger: WindowTrigger,
  template: EffectTemplateDefinition,
  componentId: string | null,
): boolean {
  const relevant = run.state.modifiers.filter((modifier) => modifier.ruleId === template.id);
  if (relevant.length === 0) return true;
  const needsSeat = relevant.some((modifier) => modifier.scope.kind === "seat");
  const value = modifierValue(run.state, template.id, {
    componentId,
    ...(needsSeat
      ? { seatId: controllerOrNull(run, trigger, componentId ?? undefined) }
      : {}),
  }, run.reads);
  if (value === undefined || value === true) return true;
  if (value === false) return false;
  throw new TypeError(`Effect template "${template.id}" modifier must be boolean.`);
}

function references(
  definition: ComponentDefinition,
  template: EffectTemplateDefinition,
): Array<{ clauseId: string | null; parameters: JsonObject }> {
  const result: Array<{ clauseId: string | null; parameters: JsonObject }> = [];
  for (const clause of definition.clauses) {
    if (clause.status === "mapped" && clause.effectTemplateId === template.id) {
      result.push({ clauseId: clause.id, parameters: clause.parameters });
    }
  }
  for (const icon of definition.icons) {
    if (icon.effectTemplateId === template.id) {
      result.push({ clauseId: null, parameters: icon.parameters });
    }
  }
  if (definition.keywords.includes(template.id)) {
    result.push({ clauseId: null, parameters: {} });
  }
  return result;
}

type Reference = ReturnType<typeof references>[number];

interface ReferenceCache {
  definitions: readonly ComponentDefinition[];
  byTemplate: Map<string, Map<string, Reference[]>>;
}

const referencesByProject = new WeakMap<Project, ReferenceCache>();

function buildReferences(
  project: Project,
  template: EffectTemplateDefinition,
): Map<string, Reference[]> {
  const result = new Map<string, Reference[]>();
  for (const definition of project.componentDefinitions) {
    if (result.has(definition.id)) continue;
    const found = references(definition, template);
    if (found.length > 0) result.set(definition.id, found);
  }
  return result;
}

/** The kinds of pieces that use a template: a few of many, and the same all game. */
function referencesTo(
  project: Project,
  template: EffectTemplateDefinition,
): Map<string, Reference[]> {
  if (!projectIsStable(project)) return buildReferences(project, template);
  const definitions = project.componentDefinitions;
  let cache = referencesByProject.get(project);
  const unchanged = cache !== undefined &&
    cache.definitions.length === definitions.length &&
    cache.definitions.every((definition, index) => definition === definitions[index]);
  if (cache === undefined || !unchanged) {
    cache = { definitions: [...definitions], byTemplate: new Map() };
    referencesByProject.set(project, cache);
  }
  let found = cache.byTemplate.get(template.id);
  if (found === undefined) {
    found = buildReferences(project, template);
    cache.byTemplate.set(template.id, found);
  }
  return found;
}

const sourceKinds = new Set(["sourceComponent", "parameter"]);

function asksAboutSource(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(asksAboutSource);
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (record.kind === "literal") return false;
  if (typeof record.kind === "string" && sourceKinds.has(record.kind)) return true;
  return Object.values(record).some(asksAboutSource);
}

const sharedConditions = new WeakMap<Expression, readonly Expression[]>();

/**
 * The first parts of a condition that are the same for every piece, such as
 * "is this the income step?". Only the leading ones: `and` stops at the first
 * part that is false, so later parts may not be asked before earlier ones.
 */
function leadingShared(condition: Expression): readonly Expression[] {
  const cached = sharedConditions.get(condition);
  if (cached !== undefined) return cached;
  let result: Expression[] = [];
  if (!asksAboutSource(condition)) {
    result = [condition];
  } else if (condition.kind === "and") {
    for (const part of condition.args) {
      result.push(...leadingShared(part));
      if (asksAboutSource(part)) break;
    }
  }
  sharedConditions.set(condition, result);
  return result;
}

/** Whether any piece can react at all, asked once for a template. */
function anyoneReacts(
  run: Run,
  trigger: WindowTrigger,
  template: EffectTemplateDefinition,
  derivedMemo: DerivedMemo,
): boolean {
  const condition = template.trigger?.condition;
  if (condition === undefined) return true;
  const shared = leadingShared(condition);
  if (shared.length === 0) return true;
  // A modifier is asked before the condition, for each piece.
  if (run.state.modifiers.some((modifier) => modifier.ruleId === template.id)) return true;
  const scope = triggerScope(trigger, template, null, null, template.parameters);
  const context = { ...expressionContext(run, scope), derivedMemo };
  // Anything but false is judged with the whole condition, errors included.
  try {
    for (const part of shared) {
      const value = evaluateExpression(part, context);
      if (value !== true) return value !== false;
    }
    return true;
  } catch (error) {
    rethrowFrozenWrite(error);
    return true;
  }
}

/** Pieces in zones that nobody may look into do not react. */
function zoneReacts(run: Run, zoneId: string): boolean {
  const zone = run.state.zones.find((candidate) => candidate.id === zoneId);
  const definition = zone === undefined ? undefined : projectFirstById(
    run.state.project,
    "zoneDefinitions",
    run.state.project.zoneDefinitions,
    zone.definitionId,
  );
  return definition?.visibility !== "hidden-from-all";
}

function triggerScope(
  trigger: WindowTrigger,
  template: EffectTemplateDefinition,
  clauseId: string | null,
  componentId: string | null,
  parameters: JsonObject,
): EffectScope {
  return {
    sourceComponentId: componentId,
    event: trigger.event,
    parameters,
    cause: effectCause(trigger, template, clauseId, componentId, trigger.event.sequence),
  };
}

function conditionMatches(
  run: Run,
  trigger: WindowTrigger,
  template: EffectTemplateDefinition,
  clauseId: string | null,
  componentId: string | null,
  parameters: JsonObject,
  derivedMemo: DerivedMemo,
): boolean {
  const condition = template.trigger?.condition;
  if (condition === undefined) return true;
  const scope = triggerScope(trigger, template, clauseId, componentId, parameters);
  const result = evaluateExpression(condition, { ...expressionContext(run, scope), derivedMemo });
  if (typeof result !== "boolean") throw new TypeError("Trigger condition must be boolean.");
  return result;
}

function expressionOrder(
  run: Run,
  trigger: WindowTrigger,
  template: EffectTemplateDefinition,
  clauseId: string | null,
  componentId: string | null,
  parameters: JsonObject,
  derivedMemo: DerivedMemo,
): { order: number; reads?: CollectedReads } {
  const authored = template.trigger!.order;
  if (typeof authored === "number") {
    if (!Number.isSafeInteger(authored)) {
      throw new RangeError("Trigger order must be a safe integer.");
    }
    return { order: authored === 0 ? 0 : authored };
  }
  const reads = new CollectedReads(run.reads);
  const scope = triggerScope(trigger, template, clauseId, componentId, parameters);
  const context = expressionContext(run, scope);
  context.reads = reads;
  context.derivedMemo = derivedMemo;
  const value = evaluateExpression(authored, context);
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new RangeError("Trigger order expression must evaluate to a safe integer.");
  }
  return { order: value === 0 ? 0 : value, reads };
}

function orderReadFields(reads: CollectedReads | undefined): Partial<CollectedEffect> {
  if (reads === undefined) return {};
  return {
    ...(reads.zones.size === 0 ? {} : { orderReadZoneIds: [...reads.zones] }),
    ...(reads.events.length === 0 ? {} : {
      orderReadAudiences: reads.events.map((event) => ({
        visibility: event.visibility,
        viewers: [...event.viewers],
      })),
    }),
  };
}

function collect(run: Run, timing: "when" | "after", trigger: WindowTrigger): CollectedEffect[] {
  const collected: CollectedEffect[] = [];
  // Collecting changes nothing, so named values hold for all pieces that are asked.
  const derivedMemo = new DerivedMemo();
  for (const template of run.state.project.effectTemplates) {
    const definition = template.trigger;
    if (definition === undefined || definition.timing !== timing) continue;
    if (definition.eventType !== trigger.type &&
      (definition.eventType !== "any" || trigger.isEmitted === true)) continue;
    const source = run.state.project.rulebook.sources.find((candidate) => candidate.id === template.sourceId);
    if (source === undefined) throw new Error(`Unknown rule source "${template.sourceId}".`);
    const candidates: Array<{ clauseId: string | null; parameters: JsonObject; componentId: string | null }> = [];
    if (source.kind !== "component") {
      candidates.push({ clauseId: null, parameters: template.parameters, componentId: null });
    } else {
      const users = referencesTo(run.state.project, template);
      const reacting = new Map<string, boolean>();
      for (const component of users.size === 0 ? [] : run.state.components) {
        const found = users.get(component.definitionId);
        if (found === undefined) continue;
        let reacts = reacting.get(component.zoneId);
        if (reacts === undefined) {
          reacts = zoneReacts(run, component.zoneId);
          reacting.set(component.zoneId, reacts);
        }
        if (!reacts) continue;
        for (const reference of found) candidates.push({ ...reference, componentId: component.id });
      }
    }
    if (candidates.length > 1 && !anyoneReacts(run, trigger, template, derivedMemo)) continue;
    for (const candidate of candidates) {
      const parameters = { ...template.parameters, ...candidate.parameters };
      if (!templateAllowed(run, trigger, template, candidate.componentId)) continue;
      if (!conditionMatches(run, trigger, template, candidate.clauseId, candidate.componentId, parameters, derivedMemo)) continue;
      const evaluated = expressionOrder(
        run, trigger, template, candidate.clauseId, candidate.componentId, parameters, derivedMemo,
      );
      const reads = evaluated.reads;
      const componentIndex = definition.equalOrder === "any" && candidate.componentId !== null
        ? run.state.components.findIndex(
          (component) => component.id === candidate.componentId,
        )
        : undefined;
      const orderAudience = reads === undefined || readsPublic(run.state, reads)
        ? undefined
        : audienceFor(run.state, reads);
      collected.push({
        template,
        clauseId: candidate.clauseId,
        parameters,
        optional: definition.optional,
        order: evaluated.order,
        equalOrder: definition.equalOrder ?? "ask",
        ...(orderAudience === undefined ? {} : { orderAudience }),
        ...(reads === undefined ? {} : orderReadFields(reads)),
        ...(candidate.componentId === null ? {} : { sourceComponentId: candidate.componentId }),
        ...(componentIndex === undefined ? {} : { componentIndex }),
        visibility: candidate.componentId === null
          ? publicVisibility()
          : componentVisibility(run, candidate.componentId),
      });
    }
  }
  return collected;
}

function currentWindow(run: Run, windowId: string): OpenWindow {
  const window = run.state.openWindows.find((candidate) => candidate.id === windowId);
  if (window === undefined) throw new Error(`Open window "${windowId}" is missing.`);
  return window;
}

function updateQueuedEffects(
  run: Run,
  windowId: string,
  update: (effects: QueuedEffect[]) => QueuedEffect[],
): void {
  const window = currentWindow(run, windowId);
  const queuedEffects = update(window.queuedEffects);
  run.state.openWindows = run.state.openWindows.map((candidate) =>
    candidate.id === windowId ? { ...candidate, queuedEffects } : candidate);
}

function removeQueued(run: Run, windowId: string, effectId: string): void {
  updateQueuedEffects(run, windowId, (effects) =>
    effects.filter((effect) => effect.id !== effectId));
}

function resolvedPayload(effect: ReadyEffect, answer: JsonValue): JsonObject {
  return {
    effectId: effect.queued.id,
    clauseId: effect.clauseId,
    templateId: effect.template.id,
    optional: effect.optional,
    order: effect.order,
    answer,
  };
}

/** The engine's own question never names a card the asked seat cannot see. */
function componentShownTo(run: Run, componentId: string | undefined, seatId: SeatId): string | null {
  const component = run.state.components.find((candidate) => candidate.id === componentId);
  const zone = run.state.zones.find((candidate) => candidate.id === component?.zoneId);
  return component !== undefined && zone !== undefined && isVisible(run.state, zone, seatId)
    ? component.id
    : null;
}

function automaticEffect(candidates: ReadyEffect[]): ReadyEffect | undefined {
  if (!candidates.some((effect) => effect.equalOrder === "any")) return undefined;
  const automatic = candidates.filter((effect) => effect.equalOrder === "any");
  if (automatic.length === 0) return undefined;
  return [...automatic].sort((first, second) => {
    if (first.componentIndex === undefined) return second.componentIndex === undefined ? 0 : -1;
    if (second.componentIndex === undefined) return 1;
    return first.componentIndex - second.componentIndex;
  })[0];
}

function chooseNext(run: Run, trigger: WindowTrigger, window: OpenWindow, candidates: ReadyEffect[]): ReadyEffect {
  if (candidates.length === 1) return candidates[0]!;
  const seatId = orderingSeat(run, trigger);
  const options: Move[] = candidates.map((effect) => ({
    id: `effect.choose:${effect.queued.id}`,
    type: "effect.choose",
    label: effect.template.name.trim().length > 0 ? effect.template.name : "Unnamed effect",
    actor: seatId,
    payload: {
      effectId: effect.queued.id,
      templateId: effect.template.id,
      componentId: componentShownTo(run, effect.sourceComponentId, seatId),
    },
  }));
  const selected = askPrompt(run, {
    seatId,
    prompt: "Choose the next effect",
    required: true,
    options,
    cause: { ...trigger.cause, parentSequence: window.eventSequence },
  });
  if (selected === null) throw new Error("A required effect ordering choice was declined.");
  const effect = candidates.find((candidate) => candidate.queued.id === selected.payload.effectId);
  if (effect === undefined) throw new Error("The chosen effect is not in the timing window.");
  return effect;
}

function acceptOptional(run: Run, trigger: WindowTrigger, effect: ReadyEffect): boolean {
  const seatId = controller(run, trigger, effect.sourceComponentId);
  const option: Move = {
    id: `effect.accept:${effect.queued.id}`,
    type: "effect.accept",
    label: "Use this effect",
    actor: seatId,
    payload: { effectId: effect.queued.id },
  };
  const selected = askPrompt(run, {
    seatId,
    prompt: effect.template.name,
    required: false,
    options: [option],
    cause: effectCause(trigger, effect.template, effect.clauseId, effect.sourceComponentId ?? null, effect.event.sequence),
  });
  return selected !== null;
}

function resolveEffect(run: Run, trigger: WindowTrigger, effect: ReadyEffect, accepted: boolean): void {
  const answer = effect.optional ? (accepted ? "accepted" : "declined") : "forced";
  const sourceExists = effect.sourceComponentId === undefined ||
    run.state.components.some((component) => component.id === effect.sourceComponentId);
  if (accepted && sourceExists) {
    runEffect(run, effect.template.compiled, {
      sourceComponentId: effect.sourceComponentId ?? null,
      event: trigger.event,
      parameters: effect.parameters,
      cause: effectCause(
        trigger, effect.template, effect.clauseId, effect.sourceComponentId ?? null, effect.event.sequence,
      ),
    });
  }
  const resolvedSourceExists = effect.sourceComponentId === undefined ||
    run.state.components.some((component) => component.id === effect.sourceComponentId);
  const visibility = effect.sourceComponentId !== undefined && resolvedSourceExists
    ? componentVisibility(run, effect.sourceComponentId)
    : effect.visibility;
  emit(run, {
    type: "effect.resolved",
    actor: trigger.event.actor,
    cause: effectCause(
      trigger, effect.template, effect.clauseId, effect.sourceComponentId ?? null, effect.event.sequence,
    ),
    payload: resolvedPayload(effect, answer),
    visibility: visibility.visibility,
    viewers: visibility.viewers,
  });
}

export function openWindow(run: Run, timing: "when" | "after", trigger: WindowTrigger): void {
  const windowId = `window:${run.state.sequence.nextEventSequence}`;
  const payload: JsonObject = {
    windowId,
    windowName: trigger.type,
    timing,
    moveType: trigger.type,
  };
  let opened = emit(run, {
    type: "window.opened",
    actor: trigger.event.actor,
    cause: trigger.cause,
    payload,
  });
  const window: OpenWindow = {
    id: windowId,
    name: trigger.type,
    timing,
    eventSequence: trigger.event.sequence === 0 ? opened.sequence : trigger.event.sequence,
    cause: trigger.cause,
    queuedEffects: [],
  };
  run.state.openWindows = [...run.state.openWindows, window];

  const collected = collect(run, timing, trigger);
  let windowAudience = trigger.audience;
  for (const effect of collected) {
    if (effect.orderAudience !== undefined) {
      windowAudience = combineAudiences(windowAudience, effect.orderAudience);
    }
  }
  if (windowAudience !== undefined && windowAudience.visibility !== "public") {
    const audience = combineAudiences({
      visibility: opened.visibility,
      viewers: opened.viewers,
    }, windowAudience)!;
    const restricted = {
      ...opened,
      visibility: audience.visibility,
      viewers: [...audience.viewers],
    };
    run.events = run.events.map((event) => event.sequence === opened.sequence ? restricted : event);
    run.state.turnEvents = (run.state.turnEvents ?? []).map(
      (event) => event.sequence === opened.sequence ? restricted : event,
    );
    if (run.orderAudiences?.has(opened.sequence) === true) {
      run.orderAudiences.set(opened.sequence, {
        visibility: restricted.visibility,
        viewers: [...restricted.viewers],
      });
    }
    opened = restricted;
    run.state.openWindows = run.state.openWindows.map((candidate) =>
      candidate.id === windowId ? { ...candidate, orderAudience: windowAudience } : candidate);
  }

  const ready: ReadyEffect[] = collected.map((effect) => {
    const queued: QueuedEffect = {
      id: `effect:${run.state.sequence.nextEventSequence}`,
      clauseId: effect.clauseId,
      effectTemplateId: effect.template.id,
      optional: effect.optional,
      parameters: effect.parameters,
      order: effect.order,
      ...(effect.sourceComponentId === undefined ? {} : { sourceComponentId: effect.sourceComponentId }),
      ...(effect.orderReadZoneIds === undefined ? {} : {
        orderReadZoneIds: [...effect.orderReadZoneIds],
      }),
      ...(effect.orderReadAudiences === undefined ? {} : {
        orderReadAudiences: effect.orderReadAudiences.map((audience) => ({
          visibility: audience.visibility,
          viewers: [...audience.viewers],
        })),
      }),
    };
    const audience = windowAudience === undefined
      ? effect.visibility
      : combineAudiences(effect.visibility, windowAudience)!;
    const event = emit(run, {
      type: "effect.queued",
      actor: trigger.event.actor,
      cause: effectCause(
        trigger, effect.template, effect.clauseId, effect.sourceComponentId ?? null, opened.sequence,
      ),
      payload: {
        effectId: queued.id,
        clauseId: effect.clauseId,
        templateId: effect.template.id,
        optional: effect.optional,
        order: effect.order,
        answer: null,
      },
      visibility: audience.visibility,
      viewers: audience.viewers,
    });
    updateQueuedEffects(run, windowId, (effects) => [...effects, queued]);
    return { ...effect, queued, event };
  });

  while (currentWindow(run, windowId).queuedEffects.length > 0) {
    const queued = currentWindow(run, windowId).queuedEffects;
    const lowest = Math.min(...queued.map((effect) => effect.order ?? 0));
    const candidates = ready.filter((effect) =>
      queued.some((candidate) => candidate.id === effect.queued.id) && effect.order === lowest);
    const automatic = automaticEffect(candidates);
    const selected = automatic ?? chooseNext(
      run,
      trigger,
      currentWindow(run, windowId),
      candidates,
    );
    const accepted = selected.optional ? acceptOptional(run, trigger, selected) : true;
    const previousAudience = run.eventAudience;
    const nextAudience = previousAudience === undefined || windowAudience === undefined
      ? previousAudience ?? windowAudience
      : combineAudiences(previousAudience, windowAudience);
    if (nextAudience === undefined) delete run.eventAudience;
    else run.eventAudience = nextAudience;
    try {
      resolveEffect(run, trigger, selected, accepted);
      removeQueued(run, windowId, selected.queued.id);
    } finally {
      if (previousAudience === undefined) delete run.eventAudience;
      else run.eventAudience = previousAudience;
    }
  }

  emit(run, {
    type: "window.closed",
    actor: trigger.event.actor,
    cause: { ...trigger.cause, parentSequence: opened.sequence },
    payload,
    ...(windowAudience === undefined ? {} : {
      visibility: windowAudience.visibility,
      viewers: windowAudience.viewers,
    }),
  });
  run.state.openWindows = run.state.openWindows.filter((candidate) => candidate.id !== windowId);
}

export function resolveEventTriggers(run: Run, fromIndex = 0): boolean {
  const afterTypes = new Set(
    run.state.project.effectTemplates
      .filter((template) => template.trigger?.timing === "after")
      .map((template) => template.trigger!.eventType),
  );
  let opened = false;
  for (let index = fromIndex; index < run.events.length; index += 1) {
    const event = run.events[index]!;
    if (!EMITTED_EVENT_TYPES.includes(event.type) || !afterTypes.has(event.type)) continue;
    countIteration(run);
    const cause: EventCause = {
      moveId: event.cause.moveId,
      clauseId: null,
      effectId: null,
      parentSequence: event.sequence,
    };
    openWindow(run, "after", {
      type: event.type,
      isPhase: false,
      isEmitted: true,
      event,
      cause,
      ...(run.orderAudiences?.get(event.sequence) === undefined ? {} : {
        audience: run.orderAudiences.get(event.sequence)!,
      }),
    });
    opened = true;
  }
  return opened;
}
