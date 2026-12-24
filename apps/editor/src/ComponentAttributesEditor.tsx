import { useState } from "react";
import { assertValidAttributeValue } from "@web-bg/engine";
import type { AttributeDefinition, AttributeType, EntityId, JsonValue, Project } from "@web-bg/engine";

import { nextAttributeId, updateComponentAttributes } from "./attributeEdits.js";

export interface ComponentAttributesEditorProps {
  project: Project;
  componentId: EntityId;
  onChange: (project: Project) => void;
}

const attributeTypes: readonly AttributeType[] = ["string", "number", "boolean", "json"];

export function defaultForAttributeType(type: AttributeType): JsonValue {
  switch (type) {
    case "string": return "";
    case "number": return 0;
    case "boolean": return false;
    case "json": return null;
    default: throw new Error(`Unknown attribute type "${String(type)}".`);
  }
}

export function parseAttributeDefault(type: AttributeType, text: string): JsonValue {
  let value: unknown;
  switch (type) {
    case "string":
      value = text;
      break;
    case "number":
      if (text !== "" && text.trim() === "") {
        throw new RangeError("Numeric attribute default cannot be whitespace-only.");
      }
      value = Number(text);
      break;
    case "boolean":
      if (text !== "true" && text !== "false") {
        throw new Error('Boolean attribute default must be "true" or "false".');
      }
      value = text === "true";
      break;
    case "json":
      try {
        value = JSON.parse(text) as unknown;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`Invalid JSON attribute default: ${message}`);
      }
      break;
    default:
      throw new Error(`Unknown attribute type "${String(type)}".`);
  }
  assertValidAttributeValue(value, type, "Attribute default");
  return value;
}

function defaultText(attribute: AttributeDefinition): string {
  if (attribute.type === "json") return JSON.stringify(attribute.defaultValue, null, 2) ?? "null";
  return String(attribute.defaultValue);
}

export function ComponentAttributesEditor({ project, componentId, onChange }: ComponentAttributesEditorProps) {
  const [error, setError] = useState<string | null>(null);
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  const target = matches.length === 1 ? matches[0] : undefined;
  if (target === undefined) {
    return <p role="alert">Component "{componentId}" must match exactly one definition.</p>;
  }

  const edit = (attributes: AttributeDefinition[]): void => {
    let updated: Project;
    try {
      updated = updateComponentAttributes(project, componentId, attributes);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invalid component attributes.");
      return;
    }
    setError(null);
    onChange(updated);
  };

  const changeDefault = (index: number, type: AttributeType, text: string): void => {
    let value: JsonValue;
    try {
      value = parseAttributeDefault(type, text);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invalid attribute default.");
      return;
    }
    edit(target.attributes.map((item, itemIndex) =>
      itemIndex === index ? { ...item, defaultValue: value } : item
    ));
  };

  const changeType = (index: number, type: AttributeType): void => {
    edit(target.attributes.map((item, itemIndex) => itemIndex === index ? {
      ...item,
      type,
      defaultValue: defaultForAttributeType(type),
    } : item));
  };

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <p>Changing type applies a new empty default.</p>
      {target.attributes.map((attribute, index) => (
        <div key={attribute.id}>
          <label htmlFor={`attribute-id-${index}`}>Attribute ID {attribute.id}</label>
          <input id={`attribute-id-${index}`} name={`attributes.${index}.id`} value={attribute.id} readOnly />
          <label htmlFor={`attribute-name-${index}`}>Attribute name {attribute.id}</label>
          <input
            id={`attribute-name-${index}`}
            name={`attributes.${index}.name`}
            value={attribute.name}
            onChange={(event) => edit(target.attributes.map((item, itemIndex) =>
              itemIndex === index ? { ...item, name: event.currentTarget.value } : item
            ))}
          />
          <label htmlFor={`attribute-type-${index}`}>Type {attribute.id}</label>
          <select
            id={`attribute-type-${index}`}
            name={`attributes.${index}.type`}
            value={attribute.type}
            onChange={(event) => changeType(index, event.currentTarget.value as AttributeType)}
          >
            {attributeTypes.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
          <label htmlFor={`attribute-default-${index}`}>Default {attribute.id}</label>
          {attribute.type === "boolean" ? (
            <select
              key={`${attribute.id}-${attribute.type}`}
              id={`attribute-default-${index}`}
              name={`attributes.${index}.defaultValue`}
              value={String(attribute.defaultValue)}
              onChange={(event) => changeDefault(index, attribute.type, event.currentTarget.value)}
            >
              <option value="true">true</option>
              <option value="false">false</option>
            </select>
          ) : attribute.type === "json" ? (
            <textarea
              key={`${attribute.id}-${attribute.type}`}
              id={`attribute-default-${index}`}
              name={`attributes.${index}.defaultValue`}
              defaultValue={defaultText(attribute)}
              onBlur={(event) => changeDefault(index, attribute.type, event.currentTarget.value)}
            />
          ) : (
            <input
              key={`${attribute.id}-${attribute.type}`}
              id={`attribute-default-${index}`}
              name={`attributes.${index}.defaultValue`}
              type={attribute.type === "number" ? "number" : "text"}
              defaultValue={defaultText(attribute)}
              onBlur={(event) => changeDefault(index, attribute.type, event.currentTarget.value)}
            />
          )}
          <button type="button" onClick={() => edit(target.attributes.filter((_, itemIndex) => itemIndex !== index))}>
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => edit([
          ...target.attributes,
          {
            id: nextAttributeId(componentId, target.attributes),
            name: "New attribute",
            type: "string",
            defaultValue: "",
          },
        ])}
      >
        Add attribute
      </button>
      {error === null ? null : <p role="alert">{error}</p>}
    </form>
  );
}
