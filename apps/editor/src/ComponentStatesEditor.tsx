import { useState } from "react";
import type { ComponentStateDefinition, EntityId, Project } from "@web-bg/engine";

import { nextStateId, updateComponentStates } from "./stateEdits.js";

export interface ComponentStatesEditorProps {
  project: Project;
  componentId: EntityId;
  onChange: (project: Project) => void;
}

export function ComponentStatesEditor({ project, componentId, onChange }: ComponentStatesEditorProps) {
  const [error, setError] = useState<string | null>(null);
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  const target = matches.length === 1 ? matches[0] : undefined;
  if (target === undefined) {
    return <p role="alert">Component "{componentId}" must match exactly one definition.</p>;
  }

  const edit = (states: ComponentStateDefinition[]): void => {
    let updated: Project;
    try {
      updated = updateComponentStates(project, componentId, states);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invalid component states.");
      return;
    }
    setError(null);
    onChange(updated);
  };

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      {target.states.map((state, index) => (
        <div key={`${state.id}-${index}`}>
          <label htmlFor={`state-id-${index}`}>State ID {state.id}</label>
          <input id={`state-id-${index}`} name={`states.${index}.id`} value={state.id} readOnly />
          <label htmlFor={`state-name-${index}`}>State name {state.id}</label>
          <input
            id={`state-name-${index}`}
            name={`states.${index}.name`}
            value={state.name}
            onChange={(event) => edit(target.states.map((item, itemIndex) =>
              itemIndex === index ? { ...item, name: event.currentTarget.value } : item
            ))}
          />
          <button type="button" onClick={() => edit(target.states.filter((_, itemIndex) => itemIndex !== index))}>
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => edit([
          ...target.states,
          { id: nextStateId(componentId, target.states), name: "New state" },
        ])}
      >
        Add state
      </button>
      {error === null ? null : <p role="alert">{error}</p>}
    </form>
  );
}
