import { useEffect, useState } from "react";
import type { CardFaceLayoutDefinition, CardRegionDefinition, EntityId, Project } from "@web-bg/engine";

import { nextCardRegionId, updateCardLayout } from "./cardEdits.js";

export interface CardLayoutEditorProps {
  project: Project;
  layoutId: EntityId;
  onChange: (project: Project) => void;
}

type RegionKind = CardRegionDefinition["kind"];
type GeometryKey = "x" | "y" | "width" | "height";

const regionKinds: RegionKind[] = ["title", "text", "icon", "image", "field"];
const geometryKeys: GeometryKey[] = ["x", "y", "width", "height"];

/** Add a deterministic, non-field region without changing the layout. */
export function newCardRegion(layout: CardFaceLayoutDefinition): CardRegionDefinition {
  return {
    id: nextCardRegionId(layout),
    kind: "icon",
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    fieldAttributeId: null,
  };
}

export function numberInputValue(text: string): number {
  return text.trim() === "" ? Number.NaN : Number(text);
}

export function CardLayoutEditor({ project, layoutId, onChange }: CardLayoutEditorProps) {
  const matches = (project.cardLayouts ?? []).filter((layout) => layout.id === layoutId);
  const target = matches.length === 1 ? matches[0] : undefined;
  const [draft, setDraft] = useState<CardFaceLayoutDefinition | null>(() =>
    target === undefined ? null : structuredClone(target));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(target === undefined ? null : structuredClone(target));
    setError(null);
  }, [target]);

  if (target === undefined) {
    return <p role="alert">Card layout "{layoutId}" must match exactly one definition.</p>;
  }
  if (draft === null) return null;

  const editRegion = (index: number, patch: Partial<CardRegionDefinition>): void => {
    setDraft((current) => current === null ? null : {
      ...current,
      regions: current.regions.map((region, itemIndex) =>
        itemIndex === index ? { ...region, ...patch } : region),
    });
  };
  const changeNumber = (index: number, key: GeometryKey, text: string): void => {
    editRegion(index, { [key]: numberInputValue(text) });
  };
  const changeKind = (index: number, kind: RegionKind): void => {
    setDraft((current) => current === null ? null : {
      ...current,
      regions: current.regions.map((region, itemIndex) => itemIndex === index ? {
        ...region,
        kind,
        fieldAttributeId: kind === "field" ? region.fieldAttributeId ?? "" : null,
      } : region),
    });
  };
  const apply = (): void => {
    let updated: Project;
    try {
      updated = updateCardLayout(project, layoutId, draft);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invalid card layout.");
      return;
    }
    setError(null);
    onChange(updated);
  };
  const reset = (): void => {
    setDraft(structuredClone(target));
    setError(null);
  };

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <h2>{target.name}</h2>
      {draft.regions.map((region, index) => (
        <div key={region.id}>
          <label htmlFor={`card-region-${index}-id`}>Region ID {region.id}</label>
          <input id={`card-region-${index}-id`} name={`regions.${index}.id`}
            value={region.id} readOnly />
          <label htmlFor={`card-region-${index}-kind`}>Kind {region.id}</label>
          <select id={`card-region-${index}-kind`} name={`regions.${index}.kind`}
            value={region.kind} onChange={(event) => changeKind(index, event.currentTarget.value as RegionKind)}>
            {regionKinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
          </select>
          {geometryKeys.map((key) => (
            <div key={key}>
              <label htmlFor={`card-region-${index}-${key}`}>{key} (mm) {region.id}</label>
              <input key={`${region.id}-${key}-${String(region[key])}`}
                id={`card-region-${index}-${key}`} name={`regions.${index}.${key}`}
                type="number" step="any" data-geometry-draft="blur"
                defaultValue={Number.isFinite(region[key]) ? region[key] : ""}
                onBlur={(event) => changeNumber(index, key, event.currentTarget.value)} />
            </div>
          ))}
          <label htmlFor={`card-region-${index}-field`}>Field attribute {region.id}</label>
          <input id={`card-region-${index}-field`} name={`regions.${index}.fieldAttributeId`}
            type="text" value={region.fieldAttributeId ?? ""} disabled={region.kind !== "field"}
            onChange={(event) => editRegion(index, { fieldAttributeId: event.currentTarget.value })} />
          <button type="button" onClick={() => setDraft((current) => current === null ? null : {
            ...current,
            regions: current.regions.filter((_, itemIndex) => itemIndex !== index),
          })}>Remove</button>
        </div>
      ))}
      <button type="button" onClick={() => setDraft((current) => current === null ? null : {
        ...current,
        regions: [...current.regions, newCardRegion(current)],
      })}>Add region</button>
      <button type="button" onClick={apply}>Apply</button>
      <button type="button" onClick={reset}>Reset</button>
      {error === null ? null : <p role="alert">{error}</p>}
    </form>
  );
}
