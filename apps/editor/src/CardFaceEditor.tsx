import { useState } from "react";
import { assertValidAttributeValue } from "@web-bg/engine";
import type { AttributeDefinition, CardFace, EntityId, JsonValue, Project } from "@web-bg/engine";

import { updateCardFace } from "./cardEdits.js";
import { parseAttributeDefault } from "./ComponentAttributesEditor.js";

export interface CardFaceEditorProps {
  project: Project;
  componentId: EntityId;
  side: "front" | "back";
  onChange: (project: Project) => void;
}

/** Split icon IDs without discarding duplicates for the model to reject. */
export function parseIconIds(text: string): string[] {
  return text.split(",").map((id) => id.trim()).filter((id) => id.length > 0);
}

function fieldText(value: JsonValue, type: AttributeDefinition["type"]): string {
  return type === "json" ? JSON.stringify(value, null, 2) ?? "null" : String(value);
}

export function CardFaceEditor({ project, componentId, side, onChange }: CardFaceEditorProps) {
  const [error, setError] = useState<string | null>(null);
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  const target = matches.length === 1 ? matches[0] : undefined;
  const appearance = target?.appearance;
  if (target === undefined || target.type !== "card" || appearance?.kind !== "card") {
    return <p role="alert">Component "{componentId}" must match exactly one definition with card appearance.</p>;
  }
  const face = side === "front" ? appearance.front : appearance.back;
  const fieldsValid = typeof face.fields === "object" && face.fields !== null && !Array.isArray(face.fields);
  const hasField = (id: string): boolean => fieldsValid && Object.prototype.hasOwnProperty.call(face.fields, id);
  const fail = (cause: unknown): void => {
    setError(cause instanceof Error ? cause.message : "Invalid card face.");
  };
  const edit = (next: CardFace): void => {
    try {
      const updated = updateCardFace(project, componentId, side, next);
      setError(null);
      onChange(updated);
    } catch (cause) {
      fail(cause);
    }
  };
  const changeField = (attribute: AttributeDefinition, text: string): void => {
    const present = hasField(attribute.id);
    if (!present && text === "") return;
    if (present && attribute.type !== "string" && text.trim() === "") {
      fail(new Error(`Card face field "${attribute.id}" requires a value.`));
      return;
    }
    let value: JsonValue;
    try {
      value = parseAttributeDefault(attribute.type, text);
    } catch (cause) {
      fail(cause);
      return;
    }
    edit({ ...face, fields: { ...(fieldsValid ? face.fields : {}), [attribute.id]: value } });
  };

  const layouts = project.cardLayouts ?? [];
  const layoutMatches = layouts.filter((layout) => layout.id === face.layoutId);
  const layout = layoutMatches.length === 1 ? layoutMatches[0] : undefined;
  let referenceError: string | null = layoutMatches.length === 1 ? null : `Card face layout "${face.layoutId}" must match exactly one layout.`;
  if (!fieldsValid) referenceError = "Card face fields must be a JSON object.";
  const fieldRegions = layout?.regions.filter((region) => region.kind === "field") ?? [];
  const declared = new Set(fieldRegions.map((region) => region.fieldAttributeId));
  if (fieldsValid) {
    for (const key of Object.keys(face.fields)) {
      if (!declared.has(key)) referenceError = `Card face field "${key}" is not declared by the selected layout.`;
    }
  }
  const fieldRows = fieldRegions.map((region) => {
    const attributeMatches = target.attributes.filter((attribute) => attribute.id === region.fieldAttributeId);
    const attribute = attributeMatches.length === 1 ? attributeMatches[0] : undefined;
    if (attribute === undefined) referenceError = `Field region "${region.id}" must reference exactly one component attribute.`;
    const present = attribute === undefined ? false : hasField(attribute.id);
    if (attribute !== undefined && present) {
      try {
        assertValidAttributeValue(face.fields[attribute.id], attribute.type, `Card face field "${attribute.id}"`);
      } catch (cause) {
        referenceError = cause instanceof Error ? cause.message : "Invalid card face field type.";
      }
    }
    return { region, attribute, present };
  });
  const alert = error ?? referenceError;

  return (
    <form key={`${componentId}-${side}`} onSubmit={(event) => event.preventDefault()}>
      <div>
        <label htmlFor={`card-layout-${side}`}>Layout</label>
        <select
          key={face.layoutId}
          id={`card-layout-${side}`}
          name="layoutId"
          defaultValue={face.layoutId}
          onBlur={(event) => edit({ ...face, layoutId: event.currentTarget.value })}
        >
          {layouts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`card-title-${side}`}>Title</label>
        <input id={`card-title-${side}`} name="title" type="text" defaultValue={face.title}
          onBlur={(event) => edit({ ...face, title: event.currentTarget.value })} />
      </div>
      <div>
        <label htmlFor={`card-text-${side}`}>Text</label>
        <textarea id={`card-text-${side}`} name="text" defaultValue={face.text}
          onBlur={(event) => edit({ ...face, text: event.currentTarget.value })} />
      </div>
      <div>
        <label htmlFor={`card-image-${side}`}>Image</label>
        <input id={`card-image-${side}`} name="image" type="text" defaultValue={face.image ?? ""}
          onBlur={(event) => edit({ ...face, image: event.currentTarget.value === "" ? null : event.currentTarget.value })} />
      </div>
      <div>
        <label htmlFor={`card-icons-${side}`}>Icon IDs</label>
        <input id={`card-icons-${side}`} name="icons" type="text" defaultValue={face.icons.join(", ")}
          onBlur={(event) => edit({ ...face, icons: parseIconIds(event.currentTarget.value) })} />
      </div>
      {fieldRows.map(({ region, attribute, present }) => {
        if (attribute === undefined) return null;
        const id = `card-field-${side}-${region.id}`;
        const value = present ? face.fields[attribute.id] : undefined;
        const text = present ? fieldText(value as JsonValue, attribute.type) : "";
        const change = (next: string): void => changeField(attribute, next);
        return <div key={region.id}>
          <label htmlFor={id}>Field {attribute.id} ({attribute.name})</label>
          {attribute.type === "boolean" ? (
            <select id={id} name={`fields.${attribute.id}`} key={`${attribute.id}-${present}`}
              data-presence={present ? "present" : "missing"} defaultValue={present ? String(value) : ""}
              onBlur={(event) => change(event.currentTarget.value)}>
              {!present ? <option value="">blank</option> : null}
              <option value="true">true</option><option value="false">false</option>
            </select>
          ) : attribute.type === "json" ? (
            <textarea id={id} name={`fields.${attribute.id}`} key={`${attribute.id}-${present}`}
              data-presence={present ? "present" : "missing"} defaultValue={text}
              onBlur={(event) => change(event.currentTarget.value)} />
          ) : (
            <input id={id} name={`fields.${attribute.id}`} key={`${attribute.id}-${present}`}
              data-presence={present ? "present" : "missing"} type="text"
              inputMode={attribute.type === "number" ? "decimal" : undefined} defaultValue={text}
              onBlur={(event) => change(event.currentTarget.value)} />
          )}
        </div>;
      })}
      <button type="button" onClick={() => edit({ ...face, fields: {} })}>Clear fields</button>
      {alert === null ? null : <p role="alert">{alert}</p>}
    </form>
  );
}
