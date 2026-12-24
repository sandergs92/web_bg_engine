import { useState } from "react";
import type { ComponentType, EntityId, Project } from "@web-bg/engine";

import { updateComponentBasics } from "./componentEdits.js";
import type { ComponentBasicsPatch } from "./componentEdits.js";

export interface ComponentEditorProps {
  project: Project;
  componentId: EntityId;
  onChange: (project: Project) => void;
}

const componentTypes: readonly ComponentType[] = ["board", "card", "token", "die"];

export function ComponentEditor({ project, componentId, onChange }: ComponentEditorProps) {
  const [error, setError] = useState<string | null>(null);
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  const target = matches.length === 1 ? matches[0] : undefined;
  if (target === undefined) {
    return <p role="alert">Component "{componentId}" must match exactly one definition.</p>;
  }

  const edit = (patch: ComponentBasicsPatch): void => {
    let updated: Project;
    try {
      updated = updateComponentBasics(project, componentId, patch);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invalid component basics.");
      return;
    }
    setError(null);
    onChange(updated);
  };

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <div>
        <label htmlFor="component-type">Type</label>
        <select
          id="component-type"
          name="type"
          value={target.type}
          onChange={(event) => edit({ type: event.currentTarget.value as ComponentType })}
        >
          {componentTypes.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="component-width">Width (mm)</label>
        <input
          id="component-width"
          name="width"
          type="number"
          step="any"
          value={target.size.width}
          onChange={(event) => edit({ width: event.currentTarget.valueAsNumber })}
        />
      </div>
      <div>
        <label htmlFor="component-height">Height (mm)</label>
        <input
          id="component-height"
          name="height"
          type="number"
          step="any"
          value={target.size.height}
          onChange={(event) => edit({ height: event.currentTarget.valueAsNumber })}
        />
      </div>
      <div>
        <label htmlFor="component-quantity">Quantity</label>
        <input
          id="component-quantity"
          name="quantity"
          type="text"
          value={target.quantity === null ? "unlimited" : String(target.quantity)}
          onChange={(event) => {
            const value = event.currentTarget.value;
            edit({ quantity: value === "unlimited" ? null : /^\d+$/.test(value) ? Number(value) : Number.NaN });
          }}
        />
      </div>
      {error === null ? null : <p role="alert">{error}</p>}
    </form>
  );
}
