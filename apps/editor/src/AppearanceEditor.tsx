import { useState } from "react";
import type { ComponentAppearance, EntityId, Point, Project } from "@web-bg/engine";

import { updateComponentAppearance } from "./appearanceEdits.js";

export interface AppearanceEditorProps {
  project: Project;
  componentId: EntityId;
  onChange: (project: Project) => void;
}

type TokenAppearance = Extract<ComponentAppearance, { kind: "token" }>;
type TokenShape = TokenAppearance["shape"];

/** Parse JSON point records without changing their millimetre coordinates. */
export function parseCustomPoints(text: string): Point[] {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`Invalid custom points JSON: ${message}`);
  }
  if (!Array.isArray(value)) throw new Error("Custom points must be a JSON array.");
  return value.map((point, index) => {
    if (typeof point !== "object" || point === null || Array.isArray(point)) {
      throw new Error(`Custom point ${index} must be an object.`);
    }
    const { x, y } = point as { x?: unknown; y?: unknown };
    if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) {
      throw new RangeError(`Custom point ${index} must have finite numeric x and y coordinates.`);
    }
    return { x, y };
  });
}

export function AppearanceEditor({ project, componentId, onChange }: AppearanceEditorProps) {
  const [error, setError] = useState<string | null>(null);
  const matches = project.componentDefinitions.filter((item) => item.id === componentId);
  const target = matches.length === 1 ? matches[0] : undefined;
  if (target === undefined) {
    return <p role="alert">Component "{componentId}" must match exactly one definition.</p>;
  }
  if (target.type === "card" || target.type === "die") {
    return <p role="alert">Use the dedicated {target.type} appearance editor for this component.</p>;
  }
  const appearance = target.appearance;
  if (appearance?.kind !== target.type) {
    return <p role="alert">Component "{componentId}" must have a {target.type} appearance.</p>;
  }

  const fail = (cause: unknown): void => {
    setError(cause instanceof Error ? cause.message : "Invalid component appearance.");
  };
  const edit = (next: ComponentAppearance): void => {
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
  const errorMessage = error === null ? null : <p role="alert">{error}</p>;

  if (appearance.kind === "board") {
    return (
      <form onSubmit={(event) => event.preventDefault()}>
        <div>
          <label htmlFor="board-image">Image</label>
          <input
            id="board-image"
            name="image"
            type="text"
            defaultValue={appearance.image}
            onBlur={(event) => edit({ kind: "board", image: event.currentTarget.value })}
          />
        </div>
        {errorMessage}
      </form>
    );
  }

  if (appearance.kind !== "token") {
    return <p role="alert">Component "{componentId}" must have a board or token appearance.</p>;
  }
  const changeShape = (shape: TokenShape): void => edit({
    ...appearance,
    shape,
    customShape: shape === "custom" ? appearance.customShape ?? [] : null,
  });
  const changePoints = (text: string): void => {
    let customShape: Point[];
    try {
      customShape = parseCustomPoints(text);
    } catch (cause) {
      fail(cause);
      return;
    }
    edit({ ...appearance, customShape });
  };

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <div>
        <label htmlFor="token-shape">Shape</label>
        <select
          id="token-shape"
          name="shape"
          value={appearance.shape}
          onChange={(event) => changeShape(event.currentTarget.value as TokenShape)}
        >
          <option value="pawn">pawn</option>
          <option value="meeple">meeple</option>
          <option value="custom">custom</option>
        </select>
      </div>
      <div>
        <label htmlFor="token-colour">Colour</label>
        <input
          id="token-colour"
          name="color"
          type="text"
          defaultValue={appearance.color}
          onBlur={(event) => edit({ ...appearance, color: event.currentTarget.value })}
        />
      </div>
      {appearance.shape === "custom" ? (
        <div>
          <label htmlFor="token-custom-points">Custom points (mm)</label>
          <textarea
            id="token-custom-points"
            name="customShape"
            defaultValue={JSON.stringify(appearance.customShape ?? [], null, 2)}
            onBlur={(event) => changePoints(event.currentTarget.value)}
          />
          <p>Custom points are JSON coordinates in millimetres (mm).</p>
        </div>
      ) : null}
      {errorMessage}
    </form>
  );
}
