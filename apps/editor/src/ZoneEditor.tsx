import { useEffect, useState } from "react";
import type { EntityId, Project, Seat, Visibility, ZoneAdjacency, ZoneDefinition, ZoneShape, ZoneType } from "@web-bg/engine";
import { parseCustomPoints } from "./AppearanceEditor.js";
import { numberInputValue } from "./CardLayoutEditor.js";
import { nextAdjacencyId, updateZoneDefinition } from "./zoneEdits.js";
export interface ZoneEditorProps {
  project: Project;
  zoneId: EntityId;
  seats: readonly Seat[];
  onChange: (project: Project) => void;
}
const zoneTypes: readonly ZoneType[] = ["stack", "pool", "grid", "row", "track", "hand"];
const visibilities: readonly Visibility[] = ["public", "owner-only", "hidden-from-all"];
const hostKinds: readonly ZoneDefinition["host"]["kind"][] = ["table", "board", "component"];
const geometryKeys = ["x", "y", "width", "height"] as const;
type GeometryKey = (typeof geometryKeys)[number];
/** Return a fresh default geometry for either supported zone shape. */
export function shapeForKind(kind: ZoneShape["kind"]): ZoneShape {
  return kind === "rectangle" ? { kind: "rectangle", x: 0, y: 0, width: 10, height: 10 } : { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }] };
}
export function validatePolygonText(text: string): string | null {
  try {
    const points = parseCustomPoints(text);
    return points.length < 3 ? "Polygon must have at least three points." : null;
  } catch (cause) {
    return cause instanceof Error ? cause.message : "Invalid polygon points.";
  }
}
export function ZoneEditor({ project, zoneId, seats, onChange }: ZoneEditorProps) {
  const matches = project.zoneDefinitions.filter((zone) => zone.id === zoneId);
  const target = matches.length === 1 ? matches[0] : undefined;
  const [draft, setDraft] = useState<ZoneDefinition | null>(() =>
    target === undefined ? null : structuredClone(target));
  const [error, setError] = useState<string | null>(null);
  const [polygonText, setPolygonText] = useState<string | null>(null);
  useEffect(() => {
    setDraft(target === undefined ? null : structuredClone(target));
    setPolygonText(null);
    setError(null);
  }, [target]);
  if (target === undefined) {
    return <p role="alert">Zone "{zoneId}" must match exactly one definition.</p>;
  }
  if (draft === null) return null;
  const shape = draft.shape;
  const polygonError = shape.kind === "polygon" && polygonText !== null ? validatePolygonText(polygonText) : null;
  const edit = (patch: Partial<ZoneDefinition>): void => {
    setDraft((current) => current === null ? null : { ...current, ...patch });
  };
  const fail = (cause: unknown): void => {
    setError(cause instanceof Error ? cause.message : "Invalid zone definition.");
  };
  const changeHostKind = (kind: ZoneDefinition["host"]["kind"]): void => {
    setDraft((current) => {
      if (current === null) return null;
      const componentId = current.host.kind === "table" ? "" : current.host.componentId;
      return { ...current, host: kind === "table" ? { kind } : { kind, componentId } };
    });
  };
  const changeShapeKind = (kind: ZoneShape["kind"]): void => {
    setPolygonText(null);
    setError(null);
    edit({ shape: shapeForKind(kind) });
  };
  const changeRectangle = (key: GeometryKey, text: string): void => {
    setDraft((current) => current === null || current.shape.kind !== "rectangle" ? current : {
      ...current,
      shape: { ...current.shape, [key]: numberInputValue(text) },
    });
  };
  const changePolygon = (text: string): void => {
    const validationError = validatePolygonText(text);
    if (validationError !== null) {
      setPolygonText(text);
      setError(validationError);
      return;
    }
    try {
      edit({ shape: { kind: "polygon", points: parseCustomPoints(text) } });
      setPolygonText(null);
      setError(null);
    } catch (cause) {
      fail(cause);
    }
  };
  const changeAdjacency = (index: number, patch: Partial<ZoneAdjacency>): void => {
    setDraft((current) => current === null ? null : {
      ...current,
      adjacency: current.adjacency.map((row, itemIndex) =>
        itemIndex === index ? { ...row, ...patch } : row),
    });
  };
  const changeAdjacencyKind = (index: number, kind: ZoneAdjacency["kind"]): void => {
    setDraft((current) => current === null ? null : {
      ...current,
      adjacency: current.adjacency.map((row, itemIndex) => itemIndex === index ? {
        ...row, kind, derivedValueId: kind === "derived" ? row.derivedValueId : null,
      } : row),
    });
  };
  const apply = (): void => {
    if (polygonError !== null) {
      setError(polygonError);
      return;
    }
    let updated: Project;
    try {
      updated = updateZoneDefinition(project, zoneId, draft, seats);
    } catch (cause) {
      fail(cause);
      return;
    }
    setError(null);
    onChange(updated);
  };
  const reset = (): void => {
    setDraft(structuredClone(target));
    setPolygonText(null);
    setError(null);
  };
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <h2>{target.name}</h2>
      <div><label htmlFor="zone-name">Name</label><input id="zone-name" name="name" value={draft.name} onChange={(event) => edit({ name: event.currentTarget.value })} /></div>
      <div><label htmlFor="zone-type">Type</label><select id="zone-type" name="type" value={draft.type} onChange={(event) => edit({ type: event.currentTarget.value as ZoneType })}>{zoneTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select></div>
      <div><label htmlFor="zone-visibility">Visibility</label><select id="zone-visibility" name="visibility" value={draft.visibility} onChange={(event) => edit({ visibility: event.currentTarget.value as Visibility })}>{visibilities.map((visibility) => <option key={visibility} value={visibility}>{visibility}</option>)}</select></div>
      <div><label htmlFor="zone-per-seat">Per seat</label><input id="zone-per-seat" name="perSeat" type="checkbox" checked={draft.perSeat} onChange={(event) => edit({ perSeat: event.currentTarget.checked })} /></div>
      <div><label htmlFor="zone-role-granted">Role granted</label><input id="zone-role-granted" name="roleGranted" value={draft.roleGranted ?? ""} onChange={(event) => edit({ roleGranted: event.currentTarget.value === "" ? null : event.currentTarget.value })} /></div>
      <div><label htmlFor="zone-owner">Owner</label><input id="zone-owner" name="owner" value={draft.owner ?? ""} onChange={(event) => edit({ owner: event.currentTarget.value === "" ? null : event.currentTarget.value })} /><p>Seats are validated on Apply.</p></div>
      <div><label htmlFor="zone-host-kind">Host kind</label><select id="zone-host-kind" name="host.kind" value={draft.host.kind} onChange={(event) => changeHostKind(event.currentTarget.value as ZoneDefinition["host"]["kind"])}>{hostKinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}</select></div>
      <div><label htmlFor="zone-host-component">Host component ID</label><input id="zone-host-component" name="host.componentId" value={draft.host.kind === "table" ? "" : draft.host.componentId} disabled={draft.host.kind === "table"} onChange={(event) => { if (draft.host.kind !== "table") edit({ host: { ...draft.host, componentId: event.currentTarget.value } }); }} /></div>
      <div>
        <label htmlFor="zone-shape">Shape</label>
        <select id="zone-shape" name="shape.kind" value={shape.kind}
          onChange={(event) => changeShapeKind(event.currentTarget.value as ZoneShape["kind"])}>
          <option value="rectangle">rectangle</option><option value="polygon">polygon</option>
        </select>
        <p>Changing shape replaces geometry with a 10×10 rectangle or three-point triangle.</p>
      </div>
      {shape.kind === "rectangle" ? geometryKeys.map((key) => (
        <div key={key}>
          <label htmlFor={`zone-shape-${key}`}>{key} (mm)</label>
          <input key={`${draft.id}-${key}-${String(shape[key])}`} id={`zone-shape-${key}`} name={`shape.${key}`}
            type="number" step="any" data-geometry-draft="blur"
            defaultValue={Number.isFinite(shape[key]) ? shape[key] : ""}
            onBlur={(event) => changeRectangle(key, event.currentTarget.value)} />
        </div>
      )) : (
        <div>
          <label htmlFor="zone-shape-points">Polygon points (mm)</label>
          <textarea key={`${draft.id}-${JSON.stringify(shape.points)}`} id="zone-shape-points" name="shape.points"
            data-geometry-draft="blur" value={polygonText ?? JSON.stringify(shape.points, null, 2)}
            onChange={(event) => setPolygonText(event.currentTarget.value)}
            onBlur={(event) => changePolygon(event.currentTarget.value)} />
          <p>Polygon points are a JSON array; at least three points are validated on Apply.</p>
        </div>
      )}
      {draft.adjacency.map((adjacency, index) => (
        <div key={`${adjacency.id}-${index}`}>
          <label htmlFor={`zone-adjacency-${index}-id`}>Adjacency ID {adjacency.id}</label>
          <input id={`zone-adjacency-${index}-id`} name={`adjacency.${index}.id`} value={adjacency.id} readOnly />
          <label htmlFor={`zone-adjacency-${index}-source`}>Source zone ID {adjacency.id}</label>
          <input id={`zone-adjacency-${index}-source`} name={`adjacency.${index}.zoneId`} value={adjacency.zoneId} readOnly />
          <label htmlFor={`zone-adjacency-${index}-target`}>Target zone ID {adjacency.id}</label>
          <input id={`zone-adjacency-${index}-target`} name={`adjacency.${index}.targetZoneId`} value={adjacency.targetZoneId}
            onChange={(event) => changeAdjacency(index, { targetZoneId: event.currentTarget.value })} />
          <label htmlFor={`zone-adjacency-${index}-kind`}>Adjacency kind {adjacency.id}</label>
          <select id={`zone-adjacency-${index}-kind`} name={`adjacency.${index}.kind`} value={adjacency.kind}
            onChange={(event) => changeAdjacencyKind(index, event.currentTarget.value as ZoneAdjacency["kind"])}>
            <option value="zone">zone</option><option value="derived">derived</option>
          </select>
          <label htmlFor={`zone-adjacency-${index}-derived`}>Derived value ID {adjacency.id}</label>
          <input id={`zone-adjacency-${index}-derived`} name={`adjacency.${index}.derivedValueId`}
            value={adjacency.derivedValueId ?? ""} disabled={adjacency.kind !== "derived"}
            onChange={(event) => changeAdjacency(index, { derivedValueId: event.currentTarget.value === "" ? null : event.currentTarget.value })} />
          <button type="button" onClick={() => setDraft((current) => current === null ? null : {
            ...current, adjacency: current.adjacency.filter((_, itemIndex) => itemIndex !== index),
          })}>Remove</button>
        </div>
      ))}
      <button type="button" onClick={() => setDraft((current) => current === null ? null : {
        ...current,
        adjacency: [...current.adjacency, {
          id: nextAdjacencyId(current), zoneId: current.id, targetZoneId: "", kind: "zone", derivedValueId: null,
        }],
      })}>Add adjacency</button>
      <button type="button" onClick={apply}>Apply</button>
      <button type="button" onClick={reset}>Reset</button>
      {(polygonError ?? error) === null ? null : <p role="alert">{polygonError ?? error}</p>}
    </form>
  );
}
