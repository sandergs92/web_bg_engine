import { evaluateExpression } from "./derived.js";
import type { ExpressionContext } from "./derived.js";
import { DerivedMemo } from "./derived-memo.js";
import { runEffect } from "./effects.js";
import { projectFirstById } from "./project-definitions.js";
import { modifierValue } from "./modifier-values.js";
import { countIteration, emit } from "./runtime.js";
import type { Run } from "./runtime.js";
import type {
  EntityId,
  EventCause,
  StandingRuleDefinition,
} from "./types.js";

function conditionApplies(run: Run, rule: StandingRuleDefinition): boolean {
  const context: ExpressionContext = {
    state: run.state,
    derivedMemo: new DerivedMemo(),
    ...(run.derivedStack === undefined ? {} : { derivedStack: run.derivedStack }),
    ...(run.reads === undefined ? {} : { reads: run.reads }),
  };
  const authored = evaluateExpression(rule.condition, context);
  if (typeof authored !== "boolean") {
    throw new TypeError(`Standing rule "${rule.id}" condition must be boolean.`);
  }
  const modified = modifierValue(run.state, rule.id, {}, run.reads);
  if (modified === undefined) return authored;
  if (typeof modified !== "boolean") {
    throw new TypeError(`Standing rule "${rule.id}" modifier must be boolean.`);
  }
  return modified;
}

function standingRuleCause(
  ruleId: EntityId, effectId: EntityId | null, parentSequence: number | null,
): EventCause {
  return {
    moveId: null,
    clauseId: null,
    effectId,
    parentSequence,
    rule: { kind: "standingRule", id: ruleId },
  };
}

/** Run the first matching rule, then restart the authored list. */
export function checkStandingRules(run: Run): boolean {
  let ran = false;
  while (true) {
    const rule = run.state.project.standingRules.find((candidate) => conditionApplies(run, candidate));
    if (rule === undefined) return ran;
    const template = projectFirstById(
      run.state.project,
      "effectTemplates",
      run.state.project.effectTemplates,
      rule.effectTemplateId,
    );
    if (template === undefined) throw new Error(`Unknown effect template "${rule.effectTemplateId}".`);

    countIteration(run);
    const checked = emit(run, {
      type: "standingRule.checked",
      actor: null,
      cause: standingRuleCause(rule.id, null, null),
      payload: { ruleId: rule.id, matched: true, iteration: run.iterations },
    });
    runEffect(run, template.compiled, {
      sourceComponentId: null,
      event: null,
      parameters: template.parameters,
      cause: standingRuleCause(rule.id, template.id, checked.sequence),
    });
    ran = true;
  }
}
