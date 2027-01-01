import { requireById as uniqueById } from "./lookup.js";
import { evaluateExpression, evaluateItems } from "./derived.js";
import type { ExpressionContext, ExpressionItem } from "./derived.js";
import { DerivedMemo } from "./derived-memo.js";
import { generateMoves } from "./generated-moves.js";
import { endModifier, startModifier } from "./modifiers.js";
import { NoChangeError } from "./no-change.js";
import { projectById, projectFirstById } from "./project-definitions.js";
import { readsUseTopVisible, reportComponentReads } from "./read-tracker.js";
import { isPrimitiveMove } from "./primitives.js";
import { roll as rollState, setState as setComponentState } from "./states.js";
import type { StateResolution } from "./states.js";
import { askPrompt } from "./prompts.js";
import { countIteration, emit, performMove } from "./runtime.js";
import { finishGame } from "./scoring.js";
import { componentReferences } from "./template-references.js";
import type { Run } from "./runtime.js";
import { zoneDefinitionFor } from "./zones.js";
import type {
  Attribute,
  AttributeHolder,
  EffectHolder,
  EffectNode,
  EntityId,
  EventCause,
  Expression,
  GameEvent,
  JsonValue,
  Move,
  SeatId,
} from "./types.js";

export interface EffectScope {
  item?: ExpressionItem;
  outerItems?: readonly ExpressionItem[];
  sourceComponentId: EntityId | null;
  event: GameEvent | null;
  parameters: Record<string, JsonValue>;
  cause: EventCause;
}

export function expressionContext(run: Run, scope: EffectScope): ExpressionContext {
  const context: ExpressionContext = {
    state: run.state,
    answer: run.answer,
    parameters: scope.parameters,
    sourceComponentId: scope.sourceComponentId,
    event: scope.event,
    derivedMemo: new DerivedMemo(),
  };
  if (scope.item !== undefined) context.item = scope.item;
  if (scope.outerItems !== undefined) context.outerItems = scope.outerItems;
  if (run.derivedStack !== undefined) context.derivedStack = run.derivedStack;
  if (run.reads !== undefined) context.reads = run.reads;
  return context;
}

function readId(value: JsonValue, label: string): EntityId {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${label} must evaluate to a non-empty string ID.`);
  }
  return value;
}

function actingSeat(scope: EffectScope): SeatId | null {
  return scope.event?.actor ?? null;
}

function itemAt(scope: EffectScope, depth: number | undefined): ExpressionItem {
  const level = depth === undefined ? 0 : depth;
  if (!Number.isSafeInteger(level) || level < 0) {
    throw new RangeError("Item depth must be a non-negative safe integer.");
  }
  const item = level === 0 ? scope.item : scope.outerItems?.[level - 1];
  if (item === undefined) throw new Error(`No item exists at depth ${level}.`);
  return item;
}

function concreteHolder(
  holder: EffectHolder, scope: EffectScope, context: ExpressionContext,
): AttributeHolder {
  if (holder.kind === "game") return { kind: "game" };
  if (holder.kind === "item") {
    const item = itemAt(scope, holder.depth);
    if (item.kind === "value") {
      throw new Error('Attribute holder "item" requires a component or seat item.');
    }
    if (item.kind === "seat") return { kind: "seat", seatId: item.id };
    return { kind: "component", componentId: item.id };
  }
  if (holder.kind === "seat") {
    return {
      kind: "seat",
      seatId: readId(evaluateExpression(holder.seatId, context), "Seat holder ID"),
    };
  }
  if (holder.kind === "component") {
    return {
      kind: "component",
      componentId: readId(
        evaluateExpression(holder.componentId, context), "Component holder ID",
      ),
    };
  }
  throw new Error(`Unknown attribute holder kind "${String((holder as { kind?: unknown }).kind)}".`);
}

function resolveAttribute(
  run: Run, holder: EffectHolder, definitionId: EntityId, scope: EffectScope,
): { holder: AttributeHolder; attribute: Attribute } {
  const context = expressionContext(run, scope);
  const concrete = concreteHolder(holder, scope, context);
  let attributes: readonly Attribute[];
  if (concrete.kind === "game") {
    attributes = run.state.attributes;
  } else if (concrete.kind === "seat") {
    attributes = uniqueById(run.state.seats, concrete.seatId, "seat").attributes;
  } else {
    const component = uniqueById(run.state.components, concrete.componentId, "component");
    if (context.reads !== undefined && !readsUseTopVisible(run.state, context.reads)) {
      context.reads.zone(component.zoneId);
    } else if (context.reads !== undefined) {
      reportComponentReads(run.state, component.id, context.reads);
    }
    attributes = component.attributes;
  }
  const matches = attributes.filter((attribute) => attribute.definitionId === definitionId);
  if (matches.length === 0) {
    throw new Error(`Unknown attribute definition "${definitionId}" for ${concrete.kind} holder.`);
  }
  if (matches.length > 1) {
    throw new Error(`Ambiguous attribute definition "${definitionId}" for ${concrete.kind} holder.`);
  }
  return { holder: concrete, attribute: matches[0] as Attribute };
}

function performPrimitive(
  run: Run, move: Move, scope: EffectScope, authority: "player" | "rules",
): void {
  performMove(run, { ...move, id: scope.cause.moveId ?? "rule" }, {
    authority,
    // A prompted seat acts for itself; otherwise the triggering seat does.
    actor: authority === "player" ? move.actor : actingSeat(scope),
    cause: scope.cause,
  });
}

/** Perform a rule's primitive change; a change with no effect is skipped. */
function performEffectPrimitive(
  run: Run, type: string, payload: Record<string, JsonValue>, scope: EffectScope,
): void {
  try {
    performPrimitive(run, {
      id: "rule", type, actor: actingSeat(scope) ?? "", payload,
    }, scope, "rules");
  } catch (error) {
    if (!(error instanceof NoChangeError)) throw error;
  }
}

function performStateResolution(run: Run, resolution: StateResolution): void {
  run.state = resolution.state;
  const event = resolution.event;
  if (event === null) return;
  emit(run, {
    type: event.type,
    actor: event.actor,
    cause: event.cause,
    payload: event.payload,
    visibility: event.visibility,
    viewers: event.viewers,
  });
}

function positionValue(value: JsonValue): number | null {
  if (value === null || value === "top") return null;
  if (value === "bottom") return 0;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value;
  throw new RangeError("Move position must be null, top, bottom, or a non-negative safe integer.");
}

function isExpression(value: unknown): value is Expression {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    typeof (value as { kind?: unknown }).kind === "string";
}

function moveComponent(run: Run, node: Extract<EffectNode, { kind: "moveComponent" }>, scope: EffectScope): void {
  const context = expressionContext(run, scope);
  const componentId = readId(evaluateExpression(node.componentId, context), "Component ID");
  const toZoneId = readId(evaluateExpression(node.toZoneId, context), "Zone ID");
  const rawPosition = isExpression(node.position)
    ? evaluateExpression(node.position, context)
    : node.position;
  let position = positionValue(rawPosition);
  let cell: JsonValue;
  if (isExpression(node.cell)) cell = evaluateExpression(node.cell, context);
  else if (node.cell === null) cell = null;
  else cell = { row: node.cell.row, column: node.cell.column };
  const definition = zoneDefinitionFor(run.state, toZoneId);
  if (definition.type === "pool") position = null;
  if (definition.type === "grid") {
    if (cell === null) throw new RangeError("Grid moves require a non-null cell address.");
    position = null;
  }
  performEffectPrimitive(run, "component.move", { componentId, toZoneId, position, cell }, scope);
}

function setAttribute(run: Run, node: Extract<EffectNode, { kind: "setAttribute" }>, scope: EffectScope): void {
  const { holder, attribute } = resolveAttribute(run, node.holder, node.attributeId, scope);
  const value = evaluateExpression(node.value, expressionContext(run, scope));
  performEffectPrimitive(run, "attribute.set", {
    holder, attributeId: attribute.id, value,
  }, scope);
}

function setStateEffect(
  run: Run,
  node: Extract<EffectNode, { kind: "setState" }>,
  scope: EffectScope,
): void {
  const context = expressionContext(run, scope);
  const componentId = readId(
    evaluateExpression(node.componentId, context),
    "Component ID",
  );
  const value = evaluateExpression(node.state, context);
  const nextState = value === null ? null : readId(value, "State ID");
  reportComponentReads(run.state, componentId, run.reads);
  performStateResolution(run, setComponentState(
    run.state,
    componentId,
    nextState,
    scope.event?.actor ?? null,
    scope.cause,
  ));
}

function rollEffect(
  run: Run,
  node: Extract<EffectNode, { kind: "roll" }>,
  scope: EffectScope,
): void {
  const componentId = readId(
    evaluateExpression(node.componentId, expressionContext(run, scope)),
    "Component ID",
  );
  reportComponentReads(run.state, componentId, run.reads);
  performStateResolution(run, rollState(
    run.state,
    componentId,
    scope.event?.actor ?? null,
    scope.cause,
  ));
}

function transferAttribute(
  run: Run, node: Extract<EffectNode, { kind: "transferAttribute" }>, scope: EffectScope,
): void {
  const from = resolveAttribute(run, node.fromHolder, node.fromAttributeId, scope);
  const to = resolveAttribute(run, node.toHolder, node.toAttributeId, scope);
  const amount = evaluateExpression(node.amount, expressionContext(run, scope));
  performEffectPrimitive(run, "attribute.transfer", {
    fromHolder: from.holder,
    fromAttributeId: from.attribute.id,
    toHolder: to.holder,
    toAttributeId: to.attribute.id,
    amount,
  }, scope);
}

function runTemplate(run: Run, node: Extract<EffectNode, { kind: "template" }>, scope: EffectScope): void {
  const template = projectById(
    run.state.project,
    "effectTemplates",
    run.state.project.effectTemplates,
    node.effectTemplateId,
    "effect template",
  );
  const context = expressionContext(run, scope);
  const supplied = Object.fromEntries(Object.entries(node.parameters ?? {}).map(([name, expression]) => [
    name, evaluateExpression(expression, context),
  ]));
  const parameters = { ...template.parameters, ...supplied };
  runEffect(run, template.compiled, {
    sourceComponentId: scope.sourceComponentId,
    event: scope.event,
    parameters,
    cause: { ...scope.cause, effectId: template.id },
  });
}

function componentEffect(
  run: Run,
  node: Extract<EffectNode, { kind: "componentEffect" }>,
  scope: EffectScope,
): void {
  const context = expressionContext(run, scope);
  const componentId = readId(
    evaluateExpression(node.componentId, context),
    "Component ID",
  );
  const component = uniqueById(run.state.components, componentId, "component");
  reportComponentReads(run.state, componentId, run.reads);
  const definition = projectById(
    run.state.project,
    "componentDefinitions",
    run.state.project.componentDefinitions,
    component.definitionId,
    "component definition",
  );
  const references = componentReferences(
    definition,
    run.state.project.effectTemplates,
  );
  for (const reference of references) {
    countIteration(run);
    runEffect(run, reference.template.compiled, {
      sourceComponentId: componentId,
      event: scope.event,
      parameters: { ...reference.template.parameters, ...reference.parameters },
      cause: {
        ...scope.cause,
        clauseId: reference.clauseId,
        effectId: reference.template.id,
        rule: { kind: "effectTemplate", id: reference.template.id },
        componentId,
      },
    });
  }
}

function prompt(run: Run, node: Extract<EffectNode, { kind: "prompt" }>, scope: EffectScope): void {
  const context = expressionContext(run, scope);
  const seatId = readId(evaluateExpression(node.seatId, context), "Prompt seat ID");
  const options = generateMoves({
    id: "prompt",
    moves: node.options,
    ...(node.generatedOptions === undefined ? {} : { generatedMoves: node.generatedOptions }),
  }, seatId, context);
  const selected = askPrompt(run, {
    seatId, prompt: node.prompt, required: node.required, options, cause: scope.cause,
  });
  if (selected === null) return;
  if (isPrimitiveMove(selected.type)) {
    performPrimitive(run, selected, scope, "player");
  }
  if (node.then !== undefined) runEffect(run, node.then, scope);
}

function pushItem(scope: EffectScope, item: ExpressionItem): EffectScope {
  return {
    ...scope,
    item,
    outerItems: scope.item === undefined
      ? [...(scope.outerItems ?? [])]
      : [scope.item, ...(scope.outerItems ?? [])],
  };
}

function endPhase(
  run: Run,
  node: Extract<EffectNode, { kind: "endPhase" }>,
  scope: EffectScope,
): void {
  const phaseId = run.state.phasePointer;
  if (phaseId === null || phaseId === undefined) {
    throw new Error("endPhase requires a current phase.");
  }
  const current = projectFirstById(
    run.state.project,
    "phases",
    run.state.project.phases,
    phaseId,
  );
  if (current === undefined) throw new Error(`Unknown current phase "${phaseId}".`);
  const nextPhaseId = node.nextPhaseId === undefined ? current.nextPhaseId : node.nextPhaseId;
  if (nextPhaseId === null || nextPhaseId === undefined) {
    throw new Error("endPhase requires a nextPhaseId.");
  }
  if (!run.state.project.phases.some((phase) => phase.id === nextPhaseId)) {
    throw new Error(`Unknown phase "${nextPhaseId}".`);
  }
  run.state.phaseRequest = { nextPhaseId };
  emit(run, {
    type: "phase.requested",
    actor: scope.event?.actor ?? null,
    cause: scope.cause,
    payload: { phaseId: current.id, nextPhaseId },
  });
}

export function runEffect(run: Run, node: EffectNode, scope: EffectScope): void {
  switch (node.kind) {
    case "noop":
      return;
    case "sequence":
      for (const child of node.nodes) runEffect(run, child, scope);
      return;
    case "if": {
      const condition = evaluateExpression(node.condition, expressionContext(run, scope));
      if (typeof condition !== "boolean") throw new TypeError("if condition must be boolean.");
      const branch = condition ? node.then : node.else;
      if (branch !== undefined) runEffect(run, branch, scope);
      return;
    }
    case "template":
      runTemplate(run, node, scope);
      return;
    case "moveComponent":
      moveComponent(run, node, scope);
      return;
    case "setAttribute":
      setAttribute(run, node, scope);
      return;
    case "transferAttribute":
      transferAttribute(run, node, scope);
      return;
    case "shuffle": {
      const zoneId = readId(
        evaluateExpression(node.zoneId, expressionContext(run, scope)), "Zone ID",
      );
      performEffectPrimitive(run, "zone.shuffle", { zoneId }, scope);
      return;
    }
    case "setState":
      setStateEffect(run, node, scope);
      return;
    case "roll":
      rollEffect(run, node, scope);
      return;
    case "prompt":
      prompt(run, node, scope);
      return;
    case "componentEffect":
      componentEffect(run, node, scope);
      return;
    case "endPhase":
      endPhase(run, node, scope);
      return;
    case "endGame":
      finishGame(run, node.reason, scope.cause);
      return;
    case "repeat": {
      const times = evaluateExpression(node.times, expressionContext(run, scope));
      if (typeof times !== "number" || !Number.isSafeInteger(times) || times < 0) {
        throw new RangeError("repeat times must be a non-negative safe integer.");
      }
      for (let index = 0; index < times; index += 1) {
        countIteration(run);
        runEffect(run, node.do, pushItem(scope, { kind: "value", value: index }));
      }
      return;
    }
    case "forEach": {
      const items = evaluateItems(node.of, expressionContext(run, scope));
      for (const item of items) {
        countIteration(run);
        runEffect(run, node.do, pushItem(scope, item));
      }
      return;
    }
    case "while": {
      while (true) {
        const condition = evaluateExpression(node.condition, expressionContext(run, scope));
        if (typeof condition !== "boolean") throw new TypeError("while condition must be boolean.");
        if (!condition) return;
        countIteration(run);
        runEffect(run, node.do, scope);
      }
    }
    case "replaceEvent": {
      if (!run.replaceable) {
        throw new Error("replaceEvent is only available while a player's move when window resolves.");
      }
      const templateId = scope.cause.effectId ?? scope.cause.rule?.id;
      if (templateId === undefined || templateId === null) {
        throw new Error("replaceEvent requires an effect template cause.");
      }
      run.replacement = {
        effect: node.effect,
        scope,
        templateId,
      };
      return;
    }
    case "startModifier":
      startModifier(run, node.modifier, scope);
      return;
    case "endModifier": {
      const modifierId = readId(
        evaluateExpression(node.modifierId, expressionContext(run, scope)), "Modifier ID",
      );
      endModifier(run, modifierId, scope);
      return;
    }
    default: {
      const kind = (node as { kind?: unknown }).kind;
      throw new Error(`Unknown effect kind "${String(kind)}".`);
    }
  }
}
