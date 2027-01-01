import type {
  ComponentDefinition,
  EffectTemplateDefinition,
  JsonObject,
} from "./types.js";

export interface TemplateReference {
  clauseId: string | null;
  parameters: JsonObject;
}

export interface ComponentTemplateReference extends TemplateReference {
  template: EffectTemplateDefinition;
}

/** References of one template on a component, in contract order. */
export function references(
  definition: ComponentDefinition,
  template: EffectTemplateDefinition,
): TemplateReference[] {
  const result: TemplateReference[] = [];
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

/**
 * All untriggered templates referenced by a component. Clauses come first,
 * then icons, then keywords, each in their authored order.
 */
export function componentReferences(
  definition: ComponentDefinition,
  templates: readonly EffectTemplateDefinition[],
): ComponentTemplateReference[] {
  const byId = new Map(templates.map((template) => [template.id, template]));
  const result: ComponentTemplateReference[] = [];
  const add = (
    templateId: string | null,
    clauseId: string | null,
    parameters: JsonObject,
  ): void => {
    if (templateId === null) return;
    const template = byId.get(templateId);
    if (template === undefined || template.trigger !== undefined) return;
    result.push({ template, clauseId, parameters });
  };
  for (const clause of definition.clauses) {
    if (clause.status === "mapped") {
      add(clause.effectTemplateId, clause.id, clause.parameters);
    }
  }
  for (const icon of definition.icons) {
    add(icon.effectTemplateId, null, icon.parameters);
  }
  for (const keyword of definition.keywords) {
    add(keyword, null, {});
  }
  return result;
}
