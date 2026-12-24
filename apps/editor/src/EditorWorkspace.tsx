import { useMemo, useState } from "react";
import { initializeGame } from "@web-bg/engine";
import type { EntityId, Point, Project, Seat } from "@web-bg/engine";
import { AppearanceEditor } from "./AppearanceEditor.js";
import { CardFaceEditor } from "./CardFaceEditor.js";
import { CardLayoutEditor } from "./CardLayoutEditor.js";
import { ComponentAttributesEditor } from "./ComponentAttributesEditor.js";
import { ComponentEditor } from "./ComponentEditor.js";
import { ComponentStatesEditor } from "./ComponentStatesEditor.js";
import { DieAppearanceEditor } from "./DieAppearanceEditor.js";
import { LayoutEditor } from "./LayoutEditor.js";
import PlayMode from "./PlayMode.js";
import { createDefaultProject, createDefaultSeats } from "./project.js";
import { createDroppedInstance, moveDroppedComponent } from "./designDnd.js";
import { writeComponentDrag } from "./dragTypes.js";
import { updateLayout } from "./layoutEdits.js";
import { undoPlayMove } from "./playSession.js";
import type { PlaySession } from "./playSession.js";
import { ProjectEditor } from "./ProjectEditor.js";
import TableCanvas from "./TableCanvas.js";
import { ZoneEditor } from "./ZoneEditor.js";

export type EditorMode = "design" | "play";
export type PanelSelection = "project" | "component" | "zone" | "gameLayout" | "cardLayout";

export function nextMode(mode: EditorMode): EditorMode {
  return mode === "design" ? "play" : "design";
}

export interface EditorSnapshot {
  project: Project;
  layoutId: string;
}

export function commitDefinitionDrop(
  project: Project,
  layoutId: EntityId,
  definitionId: EntityId,
  zoneId: EntityId,
  seats: readonly Seat[],
  targetSeatId?: EntityId,
): Project {
  const dropped = createDroppedInstance(project, layoutId, definitionId, zoneId, seats, targetSeatId);
  return updateLayout(project, layoutId, dropped.layout, seats);
}

export function commitComponentMove(
  project: Project,
  layoutId: EntityId,
  componentId: EntityId,
  toZoneId: EntityId,
  seats: readonly Seat[],
  targetSeatId?: EntityId,
): Project {
  const moved = moveDroppedComponent(project, layoutId, componentId, toZoneId, seats, targetSeatId);
  return updateLayout(project, layoutId, moved, seats);
}

export function CanvasError({ message }: { message: string | null }) {
  if (message === null) return null;
  return <p className="canvas-error" role="alert">{message}</p>;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function snapshotEditor(project: Project, layoutId: string): EditorSnapshot {
  return structuredClone({ project, layoutId });
}

export function undoEditorSnapshot(
  history: readonly EditorSnapshot[],
): { snapshot: EditorSnapshot; history: EditorSnapshot[] } | null {
  const snapshot = history[history.length - 1];
  if (snapshot === undefined) return null;
  return { snapshot: structuredClone(snapshot), history: structuredClone(history.slice(0, -1)) };
}

export function canUndoWorkspace(mode: EditorMode, historyLength: number, moveCount: number): boolean {
  return mode === "play" ? moveCount > 0 : historyLength > 0;
}

export default function EditorWorkspace({
  initialMode = "design",
  initialSelection = "component",
}: {
  initialMode?: EditorMode;
  initialSelection?: PanelSelection;
}) {
  const [project, setProject] = useState(createDefaultProject);
  const [seats] = useState(createDefaultSeats);
  const [layoutId, setLayoutId] = useState(() => project.layouts[0]?.id ?? "");
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const [selection, setSelection] = useState<PanelSelection>(initialSelection);
  const [componentId, setComponentId] = useState(() => project.componentDefinitions[0]?.id ?? "");
  const [zoneId, setZoneId] = useState(() => project.zoneDefinitions[0]?.id ?? "");
  const [cardLayoutId, setCardLayoutId] = useState(() => project.cardLayouts?.[0]?.id ?? "");
  const [latestSession, setLatestSession] = useState<PlaySession>();
  const [history, setHistory] = useState<EditorSnapshot[]>([]);
  const [resetVersion, setResetVersion] = useState(0);
  const [canvasError, setCanvasError] = useState<string | null>(null);
  const component = project.componentDefinitions.find((item) => item.id === componentId);
  const canvasState = useMemo(
    () => initializeGame(project, layoutId, seats, 42).state,
    [project, layoutId, seats, resetVersion],
  );

  function selectPanel(next: PanelSelection): void {
    setSelection(next);
    setCanvasError(null);
  }
  function changeProject(next: Project): void {
    setHistory((current) => [...current, snapshotEditor(project, layoutId)]);
    setProject(next);
    setLatestSession(undefined);
  }
  function changeLayout(next: string): void {
    if (next === layoutId) {
      setCanvasError(null);
      return;
    }
    setHistory((current) => [...current, snapshotEditor(project, layoutId)]);
    setLayoutId(next);
    setLatestSession(undefined);
    setCanvasError(null);
  }
  function selectGameLayout(next: string): void {
    changeLayout(next);
    selectPanel("gameLayout");
  }
  function layoutZoneId(zoneId: EntityId): EntityId {
    const concrete = canvasState.zones.find((zone) => zone.id === zoneId);
    if (concrete === undefined || concrete.seatId === null) return zoneId;
    // Canvas per-seat copies resolve to their layout's zone template.
    const template = project.layouts
      .find((layout) => layout.id === layoutId)
      ?.zones.find((zone) => zone.definitionId === concrete.definitionId && zone.seatId === null);
    return template?.id ?? zoneId;
  }
  function layoutSeatId(zoneId: EntityId): EntityId | undefined {
    return canvasState.zones.find((zone) => zone.id === zoneId)?.seatId ?? undefined;
  }
  function selectCanvasComponent(instanceId: EntityId): void {
    const selected = canvasState.components.find((item) => item.id === instanceId);
    if (selected === undefined) return;
    setComponentId(selected.definitionId);
    selectPanel("component");
  }
  function selectCanvasZone(instanceId: EntityId): void {
    const selected = canvasState.zones.find((item) => item.id === instanceId);
    if (selected === undefined) return;
    setZoneId(selected.definitionId);
    selectPanel("zone");
  }
  function handleComponentDrop(definitionId: EntityId, zoneId: EntityId, point: Point): void {
    void point;
    setCanvasError(null);
    try {
      const next = commitDefinitionDrop(project, layoutId, definitionId, layoutZoneId(zoneId), seats, layoutSeatId(zoneId));
      changeProject(next);
    } catch (cause) {
      setCanvasError(`Could not place component "${definitionId}": ${errorMessage(cause)}`);
    }
  }
  function handleComponentMove(componentId: EntityId, toZoneId: EntityId, point: Point): void {
    void point;
    setCanvasError(null);
    try {
      const next = commitComponentMove(project, layoutId, componentId, layoutZoneId(toZoneId), seats, layoutSeatId(toZoneId));
      changeProject(next);
    } catch (cause) {
      setCanvasError(`Could not move component "${componentId}": ${errorMessage(cause)}`);
    }
  }
  function undo(): void {
    if (mode === "play") {
      if (latestSession === undefined || latestSession.moves.length === 0) return;
      setLatestSession(undoPlayMove(latestSession));
      setResetVersion((version) => version + 1);
      setCanvasError(null);
      return;
    }
    const undone = undoEditorSnapshot(history);
    if (undone === null) return;
    setProject(undone.snapshot.project);
    setLayoutId(undone.snapshot.layoutId);
    setHistory(undone.history);
    setLatestSession(undefined);
    setResetVersion((version) => version + 1);
    setCanvasError(null);
  }
  function reset(): void {
    setHistory([]);
    setLatestSession(undefined);
    setResetVersion((version) => version + 1);
    setCanvasError(null);
  }

  const otherMode = nextMode(mode);
  const canUndo = canUndoWorkspace(mode, history.length, latestSession?.moves.length ?? 0);
  return (
    <div className="editor-shell">
      <header className="editor-topbar" aria-label="Editor top bar">
        <h1>{project.name}</h1>
        <p>Current mode: {mode}</p>
        <button type="button" onClick={() => setMode(nextMode(mode))}>Switch to {otherMode}</button>
        <label htmlFor="game-layout-selector">Game layout</label>
        <select id="game-layout-selector" value={layoutId} onChange={(event) => selectGameLayout(event.currentTarget.value)}>
          {project.layouts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <button type="button" disabled={!canUndo} onClick={undo}>Undo</button>
        <button type="button" onClick={reset}>Reset</button>
      </header>
      {mode === "play" ? (
        <PlayMode
          key={resetVersion}
          project={project}
          layoutId={layoutId}
          seats={seats}
          seed={42}
          {...(latestSession === undefined ? {} : { initialSession: latestSession })}
          onSessionChange={setLatestSession}
        />
      ) : (
        <div className="design-workspace">
          <nav className="design-list" aria-label="Design items">
            <h2>Project items</h2>
            <p className="canvas-hint">Drag components onto a zone, or select one for properties.</p>
            <button type="button" aria-pressed={selection === "project"} onClick={() => selectPanel("project")}>Project</button>
            <h3>Components</h3>
            {project.componentDefinitions.map((item) => <button
              key={item.id}
              type="button"
              draggable
              onDragStart={(event) => writeComponentDrag(event.dataTransfer, item.id)}
              aria-pressed={selection === "component" && componentId === item.id}
              onClick={() => { setComponentId(item.id); selectPanel("component"); }}
            >{item.id} ({item.type})</button>)}
            <h3>Zones</h3>
            {project.zoneDefinitions.map((item) => <button key={item.id} type="button" aria-pressed={selection === "zone" && zoneId === item.id} onClick={() => { setZoneId(item.id); selectPanel("zone"); }}>{item.name}</button>)}
            <h3>Game layouts</h3>
            {project.layouts.map((item) => <button key={item.id} type="button" aria-pressed={selection === "gameLayout" && layoutId === item.id} onClick={() => selectGameLayout(item.id)}>{item.name}</button>)}
            <h3>Card layouts</h3>
            {project.cardLayouts?.map((item) => <button key={item.id} type="button" aria-pressed={selection === "cardLayout" && cardLayoutId === item.id} onClick={() => { setCardLayoutId(item.id); selectPanel("cardLayout"); }}>{item.name}</button>)}
          </nav>
          <section className="design-canvas" aria-label="Design canvas">
            <CanvasError message={canvasError} />
            <TableCanvas
              state={canvasState}
              onSelectComponent={selectCanvasComponent}
              onSelectZone={selectCanvasZone}
              onComponentDrop={handleComponentDrop}
              onComponentMove={handleComponentMove}
              onDropError={setCanvasError}
            />
          </section>
          <aside className="design-properties" aria-label="Properties">
          {selection === "project" && <section>
            <h2>Project</h2>
            <ProjectEditor project={project} onChange={changeProject} />
          </section>}
          {selection === "component" && <section>
            <h2>Component</h2>
            <label htmlFor="component-selector">Component</label>
            <select id="component-selector" value={componentId} onChange={(event) => { setComponentId(event.currentTarget.value); selectPanel("component"); }}>
              {project.componentDefinitions.map((item) => <option key={item.id} value={item.id}>{item.id} ({item.type})</option>)}
            </select>
            <ComponentEditor project={project} componentId={componentId} onChange={changeProject} />
            <ComponentStatesEditor project={project} componentId={componentId} onChange={changeProject} />
            <ComponentAttributesEditor project={project} componentId={componentId} onChange={changeProject} />
            {component?.type === "board" || component?.type === "token" ? (
              <AppearanceEditor project={project} componentId={componentId} onChange={changeProject} />
            ) : component?.type === "die" ? (
              <DieAppearanceEditor project={project} componentId={componentId} onChange={changeProject} />
            ) : component?.type === "card" ? (
              <>
                <CardFaceEditor project={project} componentId={componentId} side="front" onChange={changeProject} />
                <CardFaceEditor project={project} componentId={componentId} side="back" onChange={changeProject} />
              </>
            ) : null}
          </section>}
          {selection === "cardLayout" && <section>
            <h2>Card layout</h2>
            <label htmlFor="card-layout-selector">Card layout</label>
            <select id="card-layout-selector" value={cardLayoutId} onChange={(event) => { setCardLayoutId(event.currentTarget.value); selectPanel("cardLayout"); }}>
              {project.cardLayouts?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <CardLayoutEditor project={project} layoutId={cardLayoutId} onChange={changeProject} />
          </section>}
          {selection === "zone" && <section>
            <h2>Zone</h2>
            <label htmlFor="zone-selector">Zone</label>
            <select id="zone-selector" value={zoneId} onChange={(event) => { setZoneId(event.currentTarget.value); selectPanel("zone"); }}>
              {project.zoneDefinitions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <ZoneEditor project={project} zoneId={zoneId} seats={seats} onChange={changeProject} />
          </section>}
          {selection === "gameLayout" && <section>
            <h2>Game layout</h2>
            <LayoutEditor
              project={project}
              layoutId={layoutId}
              seats={seats}
              onLayoutChange={changeLayout}
              onChange={changeProject}
            />
          </section>}
          </aside>
        </div>
      )}
    </div>
  );
}
