import { useState } from "react";
import type { ComponentAppearance, DieFace, EntityId, Project } from "@web-bg/engine";

import { nextDieFaceId, updateComponentAppearance } from "./appearanceEdits.js";

type DieAppearance = Extract<ComponentAppearance, { kind: "die" }>;

export interface DieAppearanceEditorProps {
  project: Project;
  componentId: EntityId;
  onChange: (project: Project) => void;
}

/** Resize a die without changing any existing face data. */
export function withSideCount(appearance: DieAppearance, count: number): DieAppearance {
  if (!Number.isInteger(count) || count < 2 || count > 20) {
    throw new RangeError("Die side count must be an integer from 2 to 20.");
  }
  const faces = appearance.faces.map((face) => ({ ...face }));
  if (count <= faces.length) {
    return { ...appearance, sideCount: count, faces: faces.slice(0, count) };
  }
  while (faces.length < count) {
    const faceNumber = faces.length + 1;
    const id = nextDieFaceId({ ...appearance, sideCount: faces.length, faces });
    faces.push({ id, text: String(faceNumber), icon: null, value: faceNumber });
  }
  return { ...appearance, sideCount: count, faces };
}

/** Parse a nullable finite die value without applying attribute integer rules. */
export function parseNullableNumber(text: string): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value)) throw new RangeError("Die face value must be a finite number.");
  return value;
}

export function DieAppearanceEditor({ project, componentId, onChange }: DieAppearanceEditorProps) {
  const [error, setError] = useState<string | null>(null);
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  const target = matches.length === 1 ? matches[0] : undefined;
  if (target === undefined) {
    return <p role="alert">Component "{componentId}" must match exactly one definition.</p>;
  }
  const appearance = target.appearance;
  if (target.type !== "die" || appearance?.kind !== "die") {
    return <p role="alert">Component "{componentId}" must have a die type and appearance.</p>;
  }

  const fail = (cause: unknown): void => {
    setError(cause instanceof Error ? cause.message : "Invalid die appearance.");
  };
  const edit = (next: DieAppearance): void => {
    let updated: Project;
    try {
      updated = updateComponentAppearance(project, componentId, next);
    } catch (cause) {
      fail(cause);
      return;
    }
    setError(null);
    onChange(updated);
  };
  const changeCount = (count: number): void => {
    let next: DieAppearance;
    try {
      next = withSideCount(appearance, count);
    } catch (cause) {
      fail(cause);
      return;
    }
    edit(next);
  };
  const changeFace = (index: number, patch: Partial<Omit<DieFace, "id">>): void => {
    edit({
      ...appearance,
      faces: appearance.faces.map((face, itemIndex) =>
        itemIndex === index ? { ...face, ...patch } : face
      ),
    });
  };
  const changeValue = (index: number, text: string): void => {
    let value: number | null;
    try {
      value = parseNullableNumber(text);
    } catch (cause) {
      fail(cause);
      return;
    }
    changeFace(index, { value });
  };
  const removeFace = (index: number): void => {
    edit({
      ...appearance,
      sideCount: appearance.sideCount - 1,
      faces: appearance.faces.filter((_, itemIndex) => itemIndex !== index),
    });
  };

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <div>
        <label htmlFor="die-side-count">Side count</label>
        <input
          key={appearance.sideCount}
          id="die-side-count"
          name="sideCount"
          type="number"
          data-side-count={appearance.sideCount}
          defaultValue={appearance.sideCount}
          onBlur={(event) => changeCount(Number(event.currentTarget.value))}
        />
      </div>
      <button
        type="button"
        disabled={appearance.sideCount >= 20}
        onClick={() => changeCount(appearance.sideCount + 1)}
      >
        Add face
      </button>
      {appearance.faces.map((face, index) => (
        <div key={face.id}>
          <label htmlFor={`die-face-${index}-id`}>Face ID {face.id}</label>
          <input
            id={`die-face-${index}-id`}
            name={`faces.${index}.id`}
            type="text"
            value={face.id}
            readOnly
          />
          <label htmlFor={`die-face-${index}-text`}>Face text {face.id}</label>
          <input
            id={`die-face-${index}-text`}
            name={`faces.${index}.text`}
            type="text"
            defaultValue={face.text}
            onBlur={(event) => changeFace(index, { text: event.currentTarget.value })}
          />
          <label htmlFor={`die-face-${index}-icon`}>Face icon {face.id}</label>
          <input
            id={`die-face-${index}-icon`}
            name={`faces.${index}.icon`}
            type="text"
            defaultValue={face.icon ?? ""}
            onBlur={(event) => changeFace(index, {
              icon: event.currentTarget.value === "" ? null : event.currentTarget.value,
            })}
          />
          <label htmlFor={`die-face-${index}-value`}>Face value {face.id}</label>
          <input
            id={`die-face-${index}-value`}
            name={`faces.${index}.value`}
            type="text"
            inputMode="decimal"
            defaultValue={face.value === null ? "" : face.value}
            onBlur={(event) => changeValue(index, event.currentTarget.value)}
          />
          <button type="button" disabled={appearance.sideCount <= 2} onClick={() => removeFace(index)}>
            Remove
          </button>
        </div>
      ))}
      {error === null ? null : <p role="alert">{error}</p>}
    </form>
  );
}
