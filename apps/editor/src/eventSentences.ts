import type {
  EntityId,
  GameEvent,
  GameState,
  JsonValue,
  PlayerView,
  SeatId,
} from "@web-bg/engine";
import { cellNameForState } from "./cellNames.js";
import {
  componentName,
  moveTypeWords,
  seatName,
  shownName,
  zoneName,
} from "./playMoves.js";

export interface EventSentenceOptions {
  /** A redacted view used to prevent names leaking through a log label. */
  visible?: PlayerView;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function legacyValue(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value) ?? String(value);
}

/** Keep the old standalone formatter useful to callers that only have an event. */
function legacyEventSentence(event: GameEvent): string {
  const actor = event.actor ?? "System";
  const payload = event.payload;
  const moveId = event.cause.moveId ?? "system";
  switch (event.type) {
    case "game.initialized":
      return `${actor} initialized layout ${legacyValue(payload.layoutId)}.`;
    case "move.applied":
      return `${actor} applied ${legacyValue(payload.moveType)} (${moveId}).`;
    case "move.rejected":
      return `${actor} rejected ${legacyValue(payload.moveType)}: ${legacyValue(payload.reason)}.`;
    case "component.moved":
      return `${actor} moved ${legacyValue(payload.componentId)} from ${legacyValue(payload.fromZoneId)} to ${legacyValue(payload.toZoneId)}.`;
    case "attribute.changed":
      return `${actor} changed ${legacyValue(payload.attributeId)} to ${legacyValue(payload.value)}.`;
    case "attribute.transferred":
      return `${actor} transferred ${legacyValue(payload.amount)} ${legacyValue(payload.definitionId)}.`;
    case "zone.shuffled":
      return `${actor} shuffled ${legacyValue(payload.zoneId)}.`;
    case "move.cancelled":
      return `${actor} cancelled move ${moveId}.`;
    case "move.replaced":
      return `${actor} replaced move ${moveId}.`;
    default:
      return `${actor} triggered ${event.type} (${moveId})`;
  }
}

function componentNameFor(
  state: GameState,
  id: EntityId,
  options: EventSentenceOptions,
): string | undefined {
  if (options.visible !== undefined &&
    !options.visible.components.some((component) => component.id === id)) return undefined;
  return options.visible === undefined ? componentName(state, id) : shownName(state, id);
}

function seatLabel(state: GameState, id: SeatId): string {
  return seatName(state, id) ?? "Unknown player";
}

function zoneLabel(state: GameState, id: unknown): string {
  if (typeof id !== "string") return "unknown zone";
  const name = zoneName(state, id);
  if (name === undefined) return "unknown zone";
  const instance = state.zones.find((zone) => zone.id === id);
  if (instance?.seatId == null) return name;
  return `${seatLabel(state, instance.seatId)}'s ${name}`;
}

function layoutName(state: GameState, id: unknown): string {
  if (typeof id !== "string") return "layout";
  return state.project.layouts.find((layout) => layout.id === id)?.name ??
    (state.layoutId === id
      ? state.project.layouts.find((layout) => layout.id === state.layoutId)?.name
      : undefined) ?? "layout";
}

function phaseName(state: GameState, id: unknown): string {
  if (typeof id !== "string") return "phase";
  return state.project.phases.find((phase) => phase.id === id)?.name ?? "phase";
}

function derivedName(state: GameState, id: unknown): string {
  if (typeof id !== "string") return "derived value";
  return state.project.derivedValues.find((derived) => derived.id === id)?.name ?? "derived value";
}

function attributeName(state: GameState, id: unknown): string | undefined {
  if (typeof id !== "string") return undefined;
  const attributes = [
    ...state.attributes,
    ...state.seats.flatMap((seat) => seat.attributes),
    ...state.components.flatMap((component) => component.attributes),
  ];
  return attributes.find((attribute) => attribute.id === id || attribute.definitionId === id)?.name ??
    state.project.attributes.find((attribute) => attribute.id === id)?.name ??
    (state.project.seatAttributes ?? []).find((attribute) => attribute.id === id)?.name ??
    state.project.componentDefinitions.flatMap((definition) => definition.attributes)
      .find((attribute) => attribute.id === id)?.name;
}

function holderLabel(state: GameState, value: unknown, options: EventSentenceOptions): string {
  if (!isRecord(value)) return "unknown holder";
  if (value.kind === "game") return "the game";
  if (value.kind === "seat" && typeof value.seatId === "string") {
    return seatLabel(state, value.seatId);
  }
  if (value.kind === "component" && typeof value.componentId === "string") {
    return componentNameFor(state, value.componentId, options) ?? "a hidden component";
  }
  return "unknown holder";
}

function namedRuleById(state: GameState, id: string): string | undefined {
  return state.project.coreActions.find((rule) => rule.id === id)?.name ??
    state.project.standingRules.find((rule) => rule.id === id)?.name ??
    state.project.phases.find((rule) => rule.id === id)?.name ??
    state.project.effectTemplates.find((rule) => rule.id === id)?.name;
}

function ruleName(state: GameState, event: GameEvent): string | undefined {
  const reference = event.cause.rule;
  if (reference === undefined) return undefined;
  if (reference.kind === "setupStep") {
    for (const layout of state.project.layouts) {
      const step = layout.setupScript.find((candidate) => candidate.id === reference.id);
      if (step !== undefined) {
        return state.project.effectTemplates.find((template) => template.id === step.effectTemplateId)?.name;
      }
    }
  }
  if (reference.kind === "modifier" && typeof event.payload.ruleId === "string") {
    const modified = namedRuleById(state, event.payload.ruleId);
    if (modified !== undefined) return modified;
  }
  if (reference.kind === "scoring") {
    return state.project.rulebook.sources.find((source) => source.id === reference.id)?.title ?? "Scoring";
  }
  return namedRuleById(state, reference.id);
}

function withRule(state: GameState, event: GameEvent, sentence: string): string {
  const name = ruleName(state, event);
  if (name === undefined || sentence.includes(name)) return sentence;
  return sentence.endsWith(".")
    ? `${sentence.slice(0, -1)} (${name}).`
    : `${sentence} (${name})`;
}

function moveTypeLabel(event: GameEvent): string {
  const type = typeof event.payload.moveType === "string" ? event.payload.moveType : "move";
  return type === "component.move" ? "component move" : moveTypeWords(type);
}

/** Move IDs repeat from turn to turn, so a log line never looks up its move. */
function moveDescription(state: GameState, event: GameEvent): string {
  return ruleName(state, event) ?? moveTypeLabel(event);
}

function effectName(state: GameState, event: GameEvent): string {
  const id = event.payload.templateId ?? event.cause.effectId ?? event.cause.rule?.id;
  if (typeof id !== "string") return "an effect";
  return state.project.effectTemplates.find((template) => template.id === id)?.name ?? "an effect";
}

/** Format JSON for people, resolving only names available in the supplied view. */
export function formatValue(
  state: GameState,
  value: JsonValue,
  options: EventSentenceOptions = {},
  key = "",
): string {
  if (value === null || value === "") return "";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return "none";
    return value.map((item) => formatValue(state, item, options, key)).join(", ");
  }
  if (isRecord(value)) {
    if (typeof value.row === "number" && typeof value.column === "number") {
      const cell = { row: value.row, column: value.column };
      return typeof value.zoneId === "string"
        ? cellNameForState(state, value.zoneId, cell)
        : `row ${value.row + 1}, column ${value.column + 1}`;
    }
    if (
      typeof value.zoneId === "string" &&
      typeof value.cell === "object" &&
      value.cell !== null &&
      !Array.isArray(value.cell)
    ) {
      const cell = value.cell as { row?: unknown; column?: unknown };
      if (typeof cell.row === "number" && typeof cell.column === "number") {
        return cellNameForState(state, value.zoneId, { row: cell.row, column: cell.column });
      }
    }
    if (value.kind === "game") return "the game";
    if (value.kind === "seat" && typeof value.seatId === "string") {
      return seatLabel(state, value.seatId);
    }
    if (value.kind === "component" && typeof value.componentId === "string") {
      return componentNameFor(state, value.componentId, options) ?? "a hidden component";
    }
    return Object.entries(value).map(([nestedKey, item]) =>
      `${nestedKey}: ${formatValue(state, item as JsonValue, options, nestedKey)}`,
    ).join(", ");
  }
  const lowerKey = key.toLowerCase();
  if (lowerKey.includes("component") ||
    state.components.some((component) => component.id === value) ||
    state.project.componentDefinitions.some((definition) => definition.id === value)) {
    return componentNameFor(state, value, options) ?? "a hidden component";
  }
  if (lowerKey.includes("seat") || state.seats.some((seat) => seat.id === value)) {
    return state.seats.some((seat) => seat.id === value) ? seatLabel(state, value) : value;
  }
  if (lowerKey.includes("zone") ||
    state.zones.some((zone) => zone.id === value) ||
    state.project.zoneDefinitions.some((definition) => definition.id === value)) {
    return zoneLabel(state, value);
  }
  if (lowerKey.endsWith("id")) return "unknown";
  return value;
}

function namedEventSentence(
  state: GameState,
  event: GameEvent,
  options: EventSentenceOptions,
): string {
  const actor = event.actor === null ? "System" : seatLabel(state, event.actor);
  const payload = event.payload;
  const value = (field: string): JsonValue | undefined => payload[field];
  const text = (field: string): string | undefined =>
    typeof payload[field] === "string" ? payload[field] as string : undefined;
  const sentence = (body: string): string => withRule(state, event, `${actor} ${body}`);

  switch (event.type) {
    case "game.initialized":
      return sentence(`initialized ${layoutName(state, value("layoutId"))}.`);
    case "move.applied":
      return sentence(`made a move: ${moveDescription(state, event)}.`);
    case "move.rejected":
      return sentence(`could not make a move, ${moveDescription(state, event)}: ${formatValue(state, value("reason") ?? "refused", options)}.`);
    case "component.moved": {
      const id = text("componentId");
      const component = id === undefined ? undefined : componentNameFor(state, id, options);
      const subject = component ?? "A hidden component";
      const movement = component === undefined
        ? `${subject} moved`
        : `${event.actor === null ? "System" : actor} moved ${subject}`;
      return withRule(state, event,
        `${movement} from ${zoneLabel(state, value("fromZoneId"))} to ${zoneLabel(state, value("toZoneId"))}.`);
    }
    case "attribute.changed": {
      const name = attributeName(state, value("attributeId") ?? value("definitionId")) ?? "attribute";
      return sentence(`changed ${holderLabel(state, value("holder"), options)}'s ${name} to ${formatValue(state, value("value") ?? null, options)}.`);
    }
    case "attribute.transferred": {
      const name = attributeName(state, value("definitionId") ?? value("fromAttributeId")) ?? "attribute";
      const from = holderLabel(state, value("fromHolder"), options);
      const to = holderLabel(state, value("toHolder"), options);
      return sentence(`transferred ${formatValue(state, value("amount") ?? 0, options)} ${name} from ${from} to ${to}.`);
    }
    case "zone.shuffled": {
      const order = Array.isArray(value("order"))
        ? `: ${formatValue(state, value("order") as JsonValue, options, "componentId")}`
        : "";
      return sentence(`shuffled ${zoneLabel(state, value("zoneId"))}${order}.`);
    }
    case "move.cancelled":
      return sentence(`cancelled ${moveDescription(state, event)}.`);
    case "move.replaced":
      return sentence(`replaced ${moveDescription(state, event)}.`);
    case "window.opened":
    case "window.closed": {
      const timing = text("timing") ?? "timing";
      const name = text("windowName") ?? moveTypeLabel(event);
      return sentence(`${timing} window ${event.type === "window.opened" ? "opened" : "closed"}: ${name}.`);
    }
    case "effect.queued":
    case "effect.resolved": {
      const answer = value("answer") === null || value("answer") === undefined
        ? ""
        : ` (answer: ${formatValue(state, value("answer") as JsonValue, options)})`;
      return sentence(`effect ${event.type === "effect.queued" ? "queued" : "resolved"}: ${effectName(state, event)}${answer}.`);
    }
    case "decision.prompted": {
      const seat = typeof value("seatId") === "string" ? seatLabel(state, value("seatId") as SeatId) : actor;
      const prompt = text("prompt") ?? "Choose an option";
      const required = value("required") === true ? "required" : "optional";
      return withRule(state, event, `${seat} was asked a ${required} question: ${prompt}`);
    }
    case "decision.answered": {
      const seat = typeof value("seatId") === "string" ? seatLabel(state, value("seatId") as SeatId) : actor;
      const answer = value("declined") === true ? "declined" : moveTypeLabel(event);
      return withRule(state, event, `${seat} answered: ${answer}.`);
    }
    case "action.taken": {
      const id = text("actionId");
      const action = state.project.coreActions.find((candidate) => candidate.id === id)?.name ?? "an action";
      const budget = value("budgetExempt") === true ? " (budget exempt)" : "";
      return sentence(`took the action ${action}${budget}.`);
    }
    case "phase.requested":
      return sentence(`requested a phase change from ${phaseName(state, value("phaseId"))} to ${phaseName(state, value("nextPhaseId"))}.`);
    case "phase.exited":
      return sentence(`exited phase ${phaseName(state, value("phaseId"))}.`);
    case "phase.entered":
      return sentence(`entered phase ${phaseName(state, value("phaseId"))}.`);
    case "turn.changed":
      return sentence(`changed turn from ${formatValue(state, value("previous") ?? 0, options)} to ${formatValue(state, value("turn") ?? 0, options)}.`);
    case "standingRule.checked": {
      const id = text("ruleId") ?? event.cause.rule?.id;
      const name = (typeof id === "string" ? namedRuleById(state, id) : undefined) ?? "Standing rule";
      const matched = value("matched") === true ? "matched" : "did not match";
      return sentence(`checked ${name}: ${matched}, iteration ${formatValue(state, value("iteration") ?? 0, options)}.`);
    }
    case "modifier.started":
    case "modifier.ended": {
      const id = text("ruleId") ?? event.cause.rule?.id;
      const name = (typeof id === "string" ? namedRuleById(state, id) : undefined) ?? ruleName(state, event) ?? "a rule";
      const source = typeof value("sourceId") === "string"
        ? componentNameFor(state, value("sourceId") as string, options) ?? zoneLabel(state, value("sourceId"))
        : "a source";
      return sentence(`modifier ${event.type === "modifier.started" ? "started" : "ended"} for ${name} (${source}).`);
    }
    case "derived.changed": {
      const id = text("derivedValueId");
      const name = derivedName(state, id);
      const seat = typeof value("seatId") === "string" ? `${seatLabel(state, value("seatId") as SeatId)}'s ` : "";
      return sentence(`${seat}${name} changed to ${formatValue(state, value("value") ?? null, options)}.`);
    }
    case "score.changed": {
      const seat = typeof value("seatId") === "string" ? seatLabel(state, value("seatId") as SeatId) : actor;
      const previous = value("previous");
      const change = previous === null || previous === undefined
        ? `to ${formatValue(state, value("value") ?? 0, options)}`
        : `from ${formatValue(state, previous, options)} to ${formatValue(state, value("value") ?? 0, options)}`;
      return withRule(state, event, `${seat}'s score changed ${change}.`);
    }
    case "game.ended": {
      const reason = text("reason") ?? "Game over";
      const ranking = Array.isArray(value("ranking"))
        ? (value("ranking") as JsonValue[]).map((id) => typeof id === "string" ? seatLabel(state, id) : String(id)).join(", ")
        : "";
      const resultsValue = value("results");
      const results = isRecord(resultsValue)
        ? Object.entries(resultsValue).map(([id, result]) =>
          `${seatLabel(state, id)} ${String(result)}`,
        ).join(", ")
        : "";
      return withRule(state, event,
        `Game ended: ${reason}.${ranking ? ` Ranking: ${ranking}.` : ""}${results ? ` Results: ${results}.` : ""}`);
    }
    default:
      return sentence("triggered an event.");
  }
}

export function eventSentence(event: GameEvent): string;
export function eventSentence(
  state: GameState,
  event: GameEvent,
  options?: EventSentenceOptions,
): string;
export function eventSentence(
  stateOrEvent: GameState | GameEvent,
  maybeEvent?: GameEvent,
  options: EventSentenceOptions = {},
): string {
  if (maybeEvent === undefined) return legacyEventSentence(stateOrEvent as GameEvent);
  return namedEventSentence(stateOrEvent as GameState, maybeEvent, options);
}
