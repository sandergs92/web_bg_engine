import { useEffect, useState } from "react";
import type { Attribute, ComponentInstance, EntityId, LayoutDefinition, Project, Seat } from "@web-bg/engine";
import { parseIconIds } from "./CardFaceEditor.js";
import { numberInputValue } from "./CardLayoutEditor.js";
import { addComponentToLayout, moveComponentInLayout, removeComponentFromLayout, updateLayoutComponent } from "./layoutDraft.js";
import { nextComponentInstanceId, updateLayout } from "./layoutEdits.js";

export interface LayoutEditorProps {
  project: Project;
  layoutId: EntityId;
  seats: readonly Seat[];
  onLayoutChange: (layoutId: EntityId) => void;
  onChange: (project: Project) => void;
}
type ComponentPatch = Parameters<typeof updateLayoutComponent>[2];
type CellKey = "row" | "column";

/** Parse only the JSON shape here; engine Apply validates every attribute record. */
export function parseAttributeOverrides(text: string): Attribute[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new Error(`Attribute overrides must be valid JSON: ${cause instanceof Error ? cause.message : "invalid JSON"}.`);
  }
  if (!Array.isArray(value)) throw new Error("Attribute overrides must be a JSON array.");
  return value as Attribute[];
}

export function componentJsonError(errors: Record<string, string>, id: EntityId): string | null {
  return Object.hasOwn(errors, id) ? errors[id]! : null;
}

export function LayoutEditor({ project, layoutId, seats, onLayoutChange, onChange }: LayoutEditorProps) {
  const matches = project.layouts.filter((layout) => layout.id === layoutId);
  const target = matches.length === 1 ? matches[0] : undefined;
  const [draft, setDraft] = useState<LayoutDefinition | null>(() => target === undefined ? null : structuredClone(target));
  const [error, setError] = useState<string | null>(null);
  const [jsonErrors, setJsonErrors] = useState<Record<string, string>>({});
  const jsonError = Object.values(jsonErrors)[0] ?? null;
  const [resetVersion, setResetVersion] = useState(0);
  const [addDefinition, setAddDefinition] = useState(() => project.componentDefinitions[0]?.id ?? "");
  const [addZone, setAddZone] = useState(() => target?.zones[0]?.id ?? "");

  useEffect(() => {
    setDraft(target === undefined ? null : structuredClone(target));
    setError(null);
    setJsonErrors({});
    setResetVersion((version) => version + 1);
    setAddDefinition(project.componentDefinitions[0]?.id ?? "");
    setAddZone(target?.zones[0]?.id ?? "");
  }, [target, layoutId, project.componentDefinitions]);

  if (target === undefined) return <p role="alert">Layout "{layoutId}" must match exactly one layout.</p>;
  if (draft === null) return null;
  const fail = (cause: unknown): void => setError(cause instanceof Error ? cause.message : "Invalid layout.");
  const edit = (update: (current: LayoutDefinition) => LayoutDefinition): boolean => {
    try {
      setDraft(update(draft));
      setError(null);
      return true;
    } catch (cause) {
      fail(cause);
      return false;
    }
  };
  const patch = (id: EntityId, value: ComponentPatch): boolean =>
    edit((current) => updateLayoutComponent(current, id, value));
  const clearJsonError = (id: EntityId): void => setJsonErrors((current) => {
    const next = { ...current };
    delete next[id];
    return next;
  });
  const remove = (id: EntityId): void => {
    if (edit((current) => removeComponentFromLayout(current, id))) clearJsonError(id);
  };
  const changeAttributes = (id: EntityId, text: string): void => {
    let attributes: Attribute[];
    try {
      attributes = parseAttributeOverrides(text);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Invalid attribute overrides.";
      setJsonErrors((current) => ({ ...current, [id]: message }));
      return;
    }
    if (patch(id, { attributes })) {
      clearJsonError(id);
      setError(null);
    }
  };
  const changeCell = (id: EntityId, key: CellKey, text: string): void => {
    const component = draft.components.find((item) => item.id === id);
    if (component === undefined) return fail(new Error(`Component "${id}" must match exactly one record.`));
    patch(id, { cell: {
      row: component.cell?.row ?? 0,
      column: component.cell?.column ?? 0,
      [key]: numberInputValue(text),
    } });
  };
  const add = (): void => {
    try {
      if (addDefinition === "" || addZone === "") throw new Error("Choose a definition and zone before adding.");
      const draftProject: Project = { ...project, layouts: project.layouts.map((layout) => layout.id === layoutId ? draft : layout) };
      const instance: ComponentInstance = {
        id: nextComponentInstanceId(draftProject, addDefinition), definitionId: addDefinition, zoneId: addZone,
        position: 0, cell: null, state: null, owner: null, attributes: [], childZoneIds: [],
      };
      edit((current) => addComponentToLayout(current, instance));
    } catch (cause) {
      fail(cause);
    }
  };
  const apply = (): void => {
    if (draft.name.trim() === "") return setError("Layout name must not be empty.");
    if (jsonError !== null) return setError("Fix attribute override JSON errors before applying.");
    try {
      const updated = updateLayout(project, layoutId, draft, seats);
      setError(null);
      onChange(updated);
    } catch (cause) {
      fail(cause);
    }
  };
  const reset = (): void => {
    setDraft(structuredClone(target));
    setError(null);
    setJsonErrors({});
    setResetVersion((version) => version + 1);
    setAddDefinition(project.componentDefinitions[0]?.id ?? "");
    setAddZone(target.zones[0]?.id ?? "");
  };
  const zoneOptions = draft.zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.id}{zone.seatId === null ? "" : ` (${zone.seatId})`}</option>);

  return <form onSubmit={(event) => event.preventDefault()}>
    <label htmlFor="layout-selector">Layout</label>
    <select id="layout-selector" name="layoutId" value={layoutId} onChange={(event) => onLayoutChange(event.currentTarget.value)}>
      {project.layouts.map((layout) => <option key={layout.id} value={layout.id}>{layout.name}</option>)}
    </select>
    <label htmlFor="layout-name">Name</label>
    <input id="layout-name" name="name" value={draft.name} onChange={(event) => edit((current) => ({ ...current, name: event.currentTarget.value }))} />
    <p>Per-seat owners must be edited before Apply.</p>
    {draft.components.map((component, index) => <section key={component.id} data-component-id={component.id}>
      <label htmlFor={`component-${index}-id`}>ID {component.id}</label>
      <input id={`component-${index}-id`} name={`components.${index}.id`} value={component.id} readOnly />
      <label htmlFor={`component-${index}-definition`}>Definition ID {component.id}</label>
      <input id={`component-${index}-definition`} name={`components.${index}.definitionId`} value={component.definitionId} readOnly />
      <label htmlFor={`component-${index}-zone`}>Zone {component.id}</label>
      <select id={`component-${index}-zone`} name={`components.${index}.zoneId`} value={component.zoneId}
        onChange={(event) => edit((current) => moveComponentInLayout(current, component.id, event.currentTarget.value))}>{zoneOptions}</select>
      <label htmlFor={`component-${index}-position`}>Position {component.id}</label>
      <input key={`${resetVersion}-${component.id}-position-${component.position}`} id={`component-${index}-position`} name={`components.${index}.position`}
        type="number" step="any" defaultValue={Number.isFinite(component.position) ? component.position : ""}
        onBlur={(event) => patch(component.id, { position: numberInputValue(event.currentTarget.value) })} />
      {(["row", "column"] as const).map((key) => <div key={key}>
        <label htmlFor={`component-${index}-cell-${key}`}>Cell {key} {component.id}</label>
        <input key={`${resetVersion}-${component.id}-cell-${key}-${component.cell?.[key] ?? "null"}`} id={`component-${index}-cell-${key}`}
          name={`components.${index}.cell.${key}`} type="number" step="1" defaultValue={component.cell?.[key] ?? ""}
          onBlur={(event) => changeCell(component.id, key, event.currentTarget.value)} />
      </div>)}
      <button type="button" onClick={() => patch(component.id, { cell: null })}>Clear cell</button>
      <label htmlFor={`component-${index}-owner`}>Owner {component.id}</label>
      <input id={`component-${index}-owner`} name={`components.${index}.owner`} value={component.owner ?? ""}
        onChange={(event) => patch(component.id, { owner: event.currentTarget.value === "" ? null : event.currentTarget.value })} />
      <label htmlFor={`component-${index}-state`}>State {component.id}</label>
      <input id={`component-${index}-state`} name={`components.${index}.state`} value={component.state ?? ""}
        onChange={(event) => patch(component.id, { state: event.currentTarget.value === "" ? null : event.currentTarget.value })} />
      <label htmlFor={`component-${index}-attributes`}>Attribute overrides {component.id}</label>
      <textarea key={`${resetVersion}-${component.id}-attributes`} id={`component-${index}-attributes`} name={`components.${index}.attributes`}
        defaultValue={JSON.stringify(component.attributes, null, 2)} onBlur={(event) => changeAttributes(component.id, event.currentTarget.value)} />
      {componentJsonError(jsonErrors, component.id) === null ? null : <p role="alert">{componentJsonError(jsonErrors, component.id)}</p>}
      <label htmlFor={`component-${index}-children`}>Child zone IDs {component.id}</label>
      <input key={`${resetVersion}-${component.id}-children-${component.childZoneIds.join(",")}`} id={`component-${index}-children`} name={`components.${index}.childZoneIds`}
        defaultValue={component.childZoneIds.join(", ")} onBlur={(event) => patch(component.id, { childZoneIds: parseIconIds(event.currentTarget.value) })} />
      <button type="button" onClick={() => remove(component.id)}>Remove</button>
    </section>)}
    <label htmlFor="add-definition">New definition</label>
    <select id="add-definition" name="addDefinition" value={addDefinition} onChange={(event) => setAddDefinition(event.currentTarget.value)}>
      {project.componentDefinitions.map((definition) => <option key={definition.id} value={definition.id}>{definition.id}</option>)}
    </select>
    <label htmlFor="add-zone">New zone</label>
    <select id="add-zone" name="addZone" value={addZone} onChange={(event) => setAddZone(event.currentTarget.value)}>{zoneOptions}</select>
    <button type="button" onClick={add}>Add</button>
    <button type="button" onClick={apply}>Apply</button>
    <button type="button" onClick={reset}>Reset</button>
    {error === null ? null : <p role="alert">{error}</p>}
  </form>;
}
