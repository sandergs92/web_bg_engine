import { evaluateExpression } from "./derived.js";
import type { ExpressionContext } from "./derived.js";
import { DerivedMemo } from "./derived-memo.js";
import { projectHasTopVisible } from "./project-definitions.js";
import type { EffectScope } from "./effects.js";
import { emit } from "./runtime.js";
import type { Run } from "./runtime.js";
import {
  audienceFor,
  CollectedReads,
  reportComponentReads,
  reportModifierReads,
  reportZoneRead,
} from "./read-tracker.js";
import type { ReadTracker } from "./read-tracker.js";
import type {
  EntityId,
  EventAudience,
  EventCause,
  Expression,
  ModifierInstance,
  ModifierScope,
  ModifierTemplate,
} from "./types.js";

export { modifierValue } from "./modifier-values.js";
export type { ModifierSubject } from "./modifier-values.js";

/* Keep expression evaluation independent of effects.ts, which calls this module. */
function contextFor(
  run: Run,
  scope: EffectScope,
  reads: ReadTracker | undefined = run.reads,
): ExpressionContext {
  return {
    state: run.state,
    ...(scope.item === undefined ? {} : { item: scope.item }),
    ...(scope.outerItems === undefined ? {} : { outerItems: scope.outerItems }),
    answer: run.answer,
    parameters: scope.parameters,
    sourceComponentId: scope.sourceComponentId,
    event: scope.event,
    derivedMemo: new DerivedMemo(),
    ...(run.derivedStack === undefined ? {} : { derivedStack: run.derivedStack }),
    ...(reads === undefined ? {} : { reads }),
  };
}

function readId(expression: Expression, context: ExpressionContext, label: string): EntityId {
  const value = evaluateExpression(expression, context);
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${label} must evaluate to a non-empty string ID.`);
  }
  return value;
}

function concreteScope(template: ModifierTemplate, context: ExpressionContext): ModifierScope {
  const scope = template.scope;
  switch (scope.kind) {
    case "all":
      return { kind: "all" };
    case "seat":
      return { kind: "seat", seatId: readId(scope.seatId, context, "Modifier seat ID") };
    case "component": {
      const componentId = readId(scope.componentId, context, "Modifier component ID");
      reportComponentReads(context.state, componentId, context.reads);
      return { kind: "component", componentId };
    }
    case "zone":
      return { kind: "zone", zoneId: readId(scope.zoneId, context, "Modifier zone ID") };
  }
}

function sourceInZone(run: Run, sourceId: EntityId, zoneId: EntityId): boolean {
  return run.state.components.some(
    (component) => component.id === sourceId && component.zoneId === zoneId,
  );
}

/** Capture a modifier's expressions and record its start in the event stream. */
export function startModifier(run: Run, template: ModifierTemplate, scope: EffectScope): void {
  const reads = new CollectedReads(run.reads);
  const context = contextFor(run, scope, reads);
  const sourceId = readId(template.sourceId, context, "Modifier source ID");
  reportComponentReads(run.state, sourceId, reads);
  const concrete = concreteScope(template, context);
  const value = evaluateExpression(template.value, context);
  const sourceZoneId = template.sourceZoneId === undefined
    ? undefined
    : readId(template.sourceZoneId, context, "Modifier source zone ID");

  if (template.duration.kind === "source") {
    if (sourceZoneId === undefined) {
      throw new Error("Source duration requires sourceZoneId.");
    }
    if (!sourceInZone(run, sourceId, sourceZoneId)) {
      throw new Error(`Modifier source "${sourceId}" is not in source zone "${sourceZoneId}".`);
    }
  }

  const sequence = run.state.sequence.nextEventSequence;
  const modifierId = `${template.id}:${sequence}`;
  const instance: ModifierInstance = {
    id: modifierId,
    sourceId,
    ruleId: template.ruleId,
    ...(template.ruleSourceId === undefined ? {} : { ruleSourceId: template.ruleSourceId }),
    scope: concrete,
    duration: template.duration,
    value,
    ...(sourceZoneId === undefined ? {} : { sourceZoneId }),
    readZoneIds: [...reads.zones],
    ...(projectHasTopVisible(run.state.project)
      ? {
          readDirectZoneIds: [...(reads.directZones ?? reads.zones)],
          readComponents: reads.componentReadList().map((read) => ({
            componentId: read.componentId,
            zoneId: read.zoneId,
            audience: {
              visibility: read.audience.visibility,
              viewers: [...read.audience.viewers],
            },
          })),
        }
      : {}),
    ...(reads.events.length === 0 ? {} : {
      readAudiences: reads.events.map(({ visibility, viewers }) => ({
        visibility, viewers: [...viewers],
      })),
    }),
    startSequence: sequence,
    templateId: template.id,
  };
  run.state.modifiers = [...run.state.modifiers, instance];
  emit(run, {
    ...modifierAudience(run, instance),
    type: "modifier.started",
    actor: scope.event?.actor ?? null,
    cause: scope.cause,
    payload: { modifierId, ruleId: template.ruleId, sourceId },
  });
}

/** A modifier's events are as restricted as its source, scope and what it was read from. */
function modifierAudience(run: Run, modifier: ModifierInstance): EventAudience {
  const reads = new CollectedReads();
  reportModifierReads(run.state, modifier, reads);
  reportComponentReads(run.state, modifier.sourceId, reads);
  if (modifier.scope.kind === "zone") reportZoneRead(run.state, modifier.scope.zoneId, reads);
  if (modifier.scope.kind === "component") {
    reportComponentReads(run.state, modifier.scope.componentId, reads);
  }
  return audienceFor(run.state, reads);
}

function endOne(
  run: Run,
  modifier: ModifierInstance,
  cause: EventCause,
  actor: string | null,
): void {
  emit(run, {
    ...modifierAudience(run, modifier),
    type: "modifier.ended",
    actor,
    cause,
    payload: { modifierId: modifier.id, ruleId: modifier.ruleId, sourceId: modifier.sourceId },
  });
  const index = run.state.modifiers.indexOf(modifier);
  if (index >= 0) {
    run.state.modifiers = [
      ...run.state.modifiers.slice(0, index),
      ...run.state.modifiers.slice(index + 1),
    ];
  }
}

/** End one instance ID, or every instance of a template ID. */
export function endModifier(run: Run, id: EntityId, scope: EffectScope): void {
  const byInstance = run.state.modifiers.filter((modifier) => modifier.id === id);
  const ending = byInstance.length > 0
    ? byInstance
    : run.state.modifiers.filter((modifier) => modifier.templateId === id);
  for (const modifier of ending) {
    endOne(run, modifier, scope.cause, scope.event?.actor ?? null);
  }
}

function expiryCause(modifier: ModifierInstance): EventCause {
  return {
    moveId: null,
    clauseId: null,
    effectId: null,
    parentSequence: null,
    rule: { kind: "modifier", id: modifier.templateId ?? modifier.id },
  };
}

function isExpired(run: Run, modifier: ModifierInstance): boolean {
  const duration = modifier.duration;
  switch (duration.kind) {
    case "source":
      return modifier.sourceZoneId === undefined ||
        !sourceInZone(run, modifier.sourceId, modifier.sourceZoneId);
    case "event": {
      const startSequence = modifier.startSequence ?? 0;
      return [...run.events, ...(run.state.turnEvents ?? [])].some(
        (event) => event.type === duration.eventType && event.sequence > startSequence,
      );
    }
    case "events":
      return run.state.sequence.nextEventSequence - 1 - (modifier.startSequence ?? 0) >= duration.count;
    case "sequence":
      return run.state.sequence.nextEventSequence > duration.endSequence;
  }
}

/** End expired instances in state order and report whether anything ended. */
export function expireModifiers(run: Run): boolean {
  const ending = run.state.modifiers.filter((modifier) => isExpired(run, modifier));
  let ended = false;
  for (const modifier of ending) {
    if (!run.state.modifiers.includes(modifier)) continue;
    endOne(run, modifier, expiryCause(modifier), null);
    ended = true;
  }
  return ended;
}
